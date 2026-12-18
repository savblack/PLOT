import { outgoingTrackingAllowed, trackingRequest, trackingUserAllowed } from '../_shared/trackingApi.ts'
import { encryptToken, decryptToken, refreshAccessToken } from '../_shared/traktAuth.ts'
import { SCREEN_READ_ONLY_CODE, SCREEN_READ_ONLY_MESSAGE, screenReadOnly } from '../_shared/freeTypeGuard.ts'
import { readTraktPages } from '../_shared/traktPagination.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from '../_shared/database.types.ts'

// Db is the *default* instantiation
// (SupabaseClient<unknown, …, never, never>), so every row came back
// `never` and the real client was not even assignable to it. Bind it to
// the schema instead.
type Db = SupabaseClient<Database>
// The media_integrations columns these helpers read. Every token column is
// nullable in the schema, so they have to be treated as absent-able.
type IntegrationRef = {
  id: string
  user_id: string
  trakt_redirect_uri?: string | null
  trakt_token_ciphertext?: string | null
  trakt_token_iv?: string | null
  trakt_token_expires_at?: string | null
  trakt_refresh_ciphertext?: string | null
  trakt_refresh_iv?: string | null
}
import { HISTORY_CONFLICT_TARGET, dedupeHistoryRows } from '../_shared/historyConflict.ts'
import { insertMissingHistory, type ImportedHistoryRow } from '../_shared/importHistory.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { workerActingUser } from '../_shared/workerActingUser.ts'
import { reportError } from '../_shared/posthogLog.ts'
import {
  OutboxPayloadError, TraktAuthError, TraktHttpError, historySectionsToPull, outboxFailure, safeTraktError, splitByPoster, watchlistStamps,
} from '../_shared/traktSyncPolicy.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const TRAKT_API = 'https://api.trakt.tv'
// No single Trakt or TMDB request may hold the function open for longer.
const TRAKT_TIMEOUT_MS = 15_000
const TMDB_TIMEOUT_MS = 10_000
// After this long a sync stops starting two kinds of optional work, and only
// these two, because both are resumed first by the next sync: poster lookups
// (stored posters are skipped next time, so the ones not reached are the ones
// asked) and the outbox (rows are read oldest first and finished rows leave the
// queue). The history download is never cut short: it has no saved position, so
// stopping it early would drop the same oldest pages on every run.
const SYNC_DEADLINE_MS = 100_000
const PAGE_SIZE = 1000
// PostgREST puts .in() lists in the URL, so keep each one short.
const STAMP_CHUNK = 200

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function cleanDate(value: unknown) {
  if (!value || typeof value !== 'string') return null
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null
}

// ── Encryption (same AES-GCM approach as media-sync) ─────────────────────────

// ── Auth ──────────────────────────────────────────────────────────────────────

async function authUser(req: Request) {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return { error: json({ error: 'Unauthorized' }, 401) }
  const supabaseUser = createClient<Database>(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } },
  )
  const { data: { user }, error } = await supabaseUser.auth.getUser()
  if (error || !user) return { error: json({ error: 'Unauthorized' }, 401) }
  return { user }
}

// ── Trakt API helpers ─────────────────────────────────────────────────────────

function traktHeaders(accessToken: string) {
  return {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    'trakt-api-key': Deno.env.get('TRAKT_CLIENT_ID') ?? '',
    'trakt-api-version': '2',
  }
}

function traktGet(path: string, accessToken: string) {
  return readTraktPages(path, async pagePath => {
    const res = await fetch(`${TRAKT_API}${pagePath}`, {
      headers: traktHeaders(accessToken), signal: AbortSignal.timeout(15000),
    })
    if (res.status === 401) throw new TraktAuthError('Trakt session expired')
    return res
  })
}

async function traktGetAll(path: string, accessToken: string) {
  const items: Record<string, unknown>[] = []
  const separator = path.includes('?') ? '&' : '?'

  for (let page = 1; ; page++) {
    const res = await fetch(
      `${TRAKT_API}${path}${separator}page=${page}&limit=250`,
      { headers: traktHeaders(accessToken), signal: AbortSignal.timeout(TRAKT_TIMEOUT_MS) },
    )
    if (res.status === 401) throw new TraktAuthError('Trakt session expired')
    if (!res.ok) throw new TraktHttpError(res.status, path.split('?')[0])
    const pageItems = await res.json() as Record<string, unknown>[]
    items.push(...pageItems)

    const pageCount = Number(res.headers.get('x-pagination-page-count') || 0)
    if (pageItems.length === 0 || (pageCount > 0 && page >= pageCount)) break
  }

  return items
}

/**
 * Trakt's record of when this person last changed each kind of thing, or null
 * if it could not be read. null always means "download everything".
 */
async function traktLastActivities(accessToken: string): Promise<unknown> {
  try {
    const res = await fetch(`${TRAKT_API}/sync/last_activities`, {
      headers: traktHeaders(accessToken), signal: AbortSignal.timeout(TRAKT_TIMEOUT_MS),
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

async function traktPost(path: string, body: unknown, accessToken: string) {
  const res = await fetch(`${TRAKT_API}${path}`, {
    method: 'POST',
    headers: traktHeaders(accessToken),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TRAKT_TIMEOUT_MS),
  })
  if (res.status === 401) throw new TraktAuthError('Trakt session expired')
  if (!res.ok) throw new TraktHttpError(res.status, path)
  return res.status === 204 ? {} : res.json()
}

// ── TMDB poster enrichment ────────────────────────────────────────────────────

async function fetchTmdbPoster(tmdbId: number, mediaType: string): Promise<string | null> {
  const key = Deno.env.get('TMDB_API_KEY')
  if (!key) return null
  const path = mediaType === 'tv' ? `/tv/${tmdbId}` : `/movie/${tmdbId}`
  // A poster is decoration: a slow or failed lookup is "none yet", tried again
  // on a later sync. Nothing is thrown, because a fetch error can quote this
  // URL, and the URL carries the API key.
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3${path}?api_key=${encodeURIComponent(key)}&language=en-US`,
      { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) },
    )
    if (!res.ok) return null
    const data = await res.json()
    return (data.poster_path as string) || null
  } catch {
    return null
  }
}

/** Posters for these titles. Stops looking at the deadline; the rest have none until a later sync. */
async function buildPosterMap(
  items: Array<{ tmdb_id: number; media_type: string }>,
  deadline = Infinity,
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>()
  const BATCH = 5
  const DELAY = 250 // ms — stays within TMDB's 40 req/10s free-tier limit

  for (let i = 0; i < items.length; i += BATCH) {
    if (Date.now() > deadline) break
    const batch = items.slice(i, i + BATCH)
    const posters = await Promise.all(batch.map(it => fetchTmdbPoster(it.tmdb_id, it.media_type)))
    batch.forEach((it, idx) => map.set(`${it.media_type}:${it.tmdb_id}`, posters[idx]))
    if (i + BATCH < items.length) await new Promise(r => setTimeout(r, DELAY))
  }
  return map
}

/**
 * Posters already stored for this connection's watchlist, by `${media_type}:${tmdb_id}`.
 * A sync used to ask TMDB about every title every time (about 80 seconds per
 * thousand); with these, only titles new to the watchlist cost a call.
 */
async function storedPosters(supabaseAdmin: Db, integrationId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin
      .from('integration_items')
      .select('tmdb_id, media_type, poster_path')
      .eq('integration_id', integrationId)
      .eq('source', 'trakt_watchlist')
      .not('poster_path', 'is', null)
      .order('id')
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    for (const row of data ?? []) {
      if (row.tmdb_id != null && row.media_type && row.poster_path) map.set(`${row.media_type}:${row.tmdb_id}`, row.poster_path)
    }
    if (!data || data.length < PAGE_SIZE) break
  }
  return map
}

// ── Integration lookup ────────────────────────────────────────────────────────

async function findTraktIntegration(
  supabaseAdmin: Db,
  userId: string,
) {
  const { data, error } = await supabaseAdmin
    .from('media_integrations')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', 'trakt')
    .neq('status', 'disabled')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data
}

async function ensureWatchlist(
  supabaseAdmin: Db,
  userId: string,
): Promise<string> {
  const { data: existing } = await supabaseAdmin
    .from('lists')
    .select('id')
    .eq('user_id', userId)
    .eq('name', '__watchlist__')
    .maybeSingle()

  if (existing?.id) return existing.id as string

  const { data, error } = await supabaseAdmin
    .from('lists')
    .insert({ user_id: userId, name: '__watchlist__' })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

// ── Fetch from Trakt ──────────────────────────────────────────────────────────

interface TraktItem {
  source: string
  external_id: string
  tmdb_id: number | null
  media_type: 'movie' | 'tv'
  title: string | null
  release_date: string | null
}

interface HistoryItem {
  tmdb_id: number
  media_type: string
  title: string | null
  watched_at: string | null
}

async function fetchTraktWatchlist(accessToken: string): Promise<TraktItem[]> {
  const [movies, shows] = await Promise.all([
    traktGet('/users/me/watchlist/movies?extended=full', accessToken),
    traktGet('/users/me/watchlist/shows?extended=full', accessToken),
  ])

  const movieItems: TraktItem[] = (movies || []).map((entry: Record<string, unknown>) => {
    const m = (entry.movie ?? {}) as Record<string, unknown>
    const ids = (m.ids ?? {}) as Record<string, number>
    return {
      source: 'trakt_watchlist',
      external_id: String(ids.trakt ?? crypto.randomUUID()),
      tmdb_id: ids.tmdb || null,
      media_type: 'movie',
      title: (m.title as string) || null,
      release_date: m.year ? `${m.year}-01-01` : null,
    }
  })

  const showItems: TraktItem[] = (shows || []).map((entry: Record<string, unknown>) => {
    const s = (entry.show ?? {}) as Record<string, unknown>
    const ids = (s.ids ?? {}) as Record<string, number>
    return {
      source: 'trakt_watchlist',
      external_id: String(ids.trakt ?? crypto.randomUUID()),
      tmdb_id: ids.tmdb || null,
      media_type: 'tv',
      title: (s.title as string) || null,
      release_date: s.year ? `${s.year}-01-01` : null,
    }
  })

  return [...movieItems, ...showItems]
}

/**
 * Watched titles from Trakt. Each half is always read whole or not at all:
 * `pull` says which halves changed since the last good sync
 * (historySectionsToPull). The default is both.
 */
async function fetchTraktHistory(
  accessToken: string,
  pull: { movies: boolean; shows: boolean } = { movies: true, shows: true },
): Promise<HistoryItem[]> {
  const [movies, shows] = await Promise.all([
    pull.movies ? traktGetAll('/users/me/history/movies?extended=full', accessToken) : [],
    pull.shows ? traktGetAll('/users/me/history/shows?extended=full', accessToken) : [],
  ])

  const seen = new Set<string>()

  const movieItems = ((movies || []) as Record<string, unknown>[])
    .map(entry => {
      const m = (entry.movie ?? {}) as Record<string, unknown>
      const ids = (m.ids ?? {}) as Record<string, number>
      const key = `movie:${ids.tmdb}`
      if (!ids.tmdb || seen.has(key)) return null
      seen.add(key)
      return {
        tmdb_id: ids.tmdb,
        media_type: 'movie',
        title: (m.title as string) || null,
        watched_at: cleanDate(entry.watched_at as string),
      }
    })
    .filter(Boolean) as HistoryItem[]

  const showItems = ((shows || []) as Record<string, unknown>[])
    .map(entry => {
      const s = (entry.show ?? {}) as Record<string, unknown>
      const ids = (s.ids ?? {}) as Record<string, number>
      const key = `tv:${ids.tmdb}`
      if (!ids.tmdb || seen.has(key)) return null
      seen.add(key)
      return {
        tmdb_id: ids.tmdb,
        media_type: 'tv',
        title: (s.title as string) || null,
        watched_at: cleanDate(entry.watched_at as string),
      }
    })
    .filter(Boolean) as HistoryItem[]

  return [...movieItems, ...showItems]
}

function historyRowsFor(
  userId: string,
  historyItems: HistoryItem[],
  posterMap: Map<string, string | null>,
): ImportedHistoryRow[] {
  return dedupeHistoryRows(historyItems.flatMap(item =>
    item.tmdb_id && item.media_type && item.title
      ? [{
        user_id: userId,
        tmdb_id: item.tmdb_id,
        media_type: item.media_type,
        title: item.title,
        poster_path: posterMap.get(`${item.media_type}:${item.tmdb_id}`) ?? null,
        watched_at: item.watched_at || new Date().toISOString().slice(0, 10),
      }]
      : []))
}

// ── Upsert to DB ──────────────────────────────────────────────────────────────

async function upsertTraktData(
  supabaseAdmin: Db,
  integration: IntegrationRef,
  watchlistItems: TraktItem[],
  historyItems: HistoryItem[],
  deadline = Infinity,
  // When the read of the Trakt watchlist began. Defaults to "now", which only
  // makes this run judge less stale, never more.
  fetchStartedAt = Date.now(),
) {
  const userId = integration.user_id
  const integrationId = integration.id

  // Posters: reuse what an earlier sync stored, and ask TMDB only for the rest.
  const stored = await storedPosters(supabaseAdmin, integrationId)
  const needsPosters = watchlistItems.filter(
    i => i.tmdb_id != null && !stored.has(`${i.media_type}:${i.tmdb_id}`),
  ) as Array<{ tmdb_id: number; media_type: string }>
  const posterMap: Map<string, string | null> = new Map(stored)
  for (const [key, value] of await buildPosterMap(needsPosters, deadline)) posterMap.set(key, value)

  const poster = (mediaType: string, tmdbId: number | null) =>
    tmdbId != null ? (posterMap.get(`${mediaType}:${tmdbId}`) ?? null) : null

  // seenAt stamps what this run saw; staleBefore is the line for what it may
  // call gone. See "Watchlist: seen stamps and going stale" in traktSyncPolicy.ts.
  const { seenAt, staleBefore } = watchlistStamps(fetchStartedAt, Date.now())

  // Upsert integration_items
  const integrationRows = watchlistItems.map(item => ({
    user_id: userId,
    integration_id: integrationId,
    source: item.source,
    external_id: item.external_id,
    external_guid: null,
    tmdb_id: item.tmdb_id,
    media_type: item.media_type,
    title: item.title,
    poster_path: poster(item.media_type, item.tmdb_id),
    release_date: cleanDate(item.release_date),
    match_state: item.tmdb_id ? 'matched' : 'unmatched',
    sync_state: 'active',
    availability: {},
    raw: {},
    // last_seen_at is deliberately not written here. An upsert would overwrite
    // it whatever was there, and an overlapping sync that read Trakt earlier
    // would pull a newer stamp back. It is stamped forward-only just below; a
    // new row has none until then, and a row with none is never marked stale.
    watched_at: null,
  }))

  if (integrationRows.length > 0) {
    const { error } = await supabaseAdmin
      .from('integration_items')
      .upsert(integrationRows, { onConflict: 'integration_id,source,external_id' })
    if (error) throw error
  }

  // Stamp what this run saw, forward only: a row keeps a later stamp another
  // sync gave it. The ids go in the URL, so a couple of hundred at a time.
  const seenIds = [...new Set(integrationRows.map(r => r.external_id))]
  for (let i = 0; i < seenIds.length; i += STAMP_CHUNK) {
    const { error } = await supabaseAdmin
      .from('integration_items')
      .update({ last_seen_at: seenAt })
      .eq('integration_id', integrationId)
      .eq('source', 'trakt_watchlist')
      .in('external_id', seenIds.slice(i, i + STAMP_CHUNK))
      .or(`last_seen_at.is.null,last_seen_at.lt.${seenAt}`)
    if (error) throw error
  }

  // Mark previously active items that are no longer in the watchlist as stale:
  // anything last seen before this run began reading Trakt. No id list in the
  // URL (the old filter listed every id still on the watchlist; a large one
  // overflowed it, the request was refused, nobody checked, and removed titles
  // stayed active for good). A row with no stamp is one another sync has just
  // inserted and not yet stamped, so `lt` leaving it out is intended.
  // Only reached when the whole watchlist was read and the writes above worked.
  const { error: staleError } = await supabaseAdmin
    .from('integration_items')
    .update({ sync_state: 'stale' })
    .eq('integration_id', integrationId)
    .eq('source', 'trakt_watchlist')
    .eq('sync_state', 'active')
    .lt('last_seen_at', staleBefore)
  if (staleError) throw staleError

  // Upsert matched items into the user's Plot watchlist
  const watchlistId = await ensureWatchlist(supabaseAdmin, userId)
  const listRows = integrationRows.flatMap(r =>
    r.tmdb_id && r.media_type && r.sync_state === 'active'
      ? [{
        list_id: watchlistId,
        user_id: userId,
        tmdb_id: r.tmdb_id,
        media_type: r.media_type,
        title: r.title,
        poster_path: r.poster_path,
        release_date: r.release_date,
      }]
      : [])

  // Rows whose poster is not known are written without the column, in a call
  // of their own, so a lookup that failed or was not reached never blanks a
  // poster the list already has (see splitByPoster).
  const { withPoster, withoutPoster } = splitByPoster(listRows)
  for (const rows of [withPoster, withoutPoster]) {
    if (rows.length === 0) continue
    const { error } = await supabaseAdmin
      .from('list_items')
      .upsert(rows, { onConflict: 'list_id,tmdb_id' })
    if (error) throw error
  }

  const uniqueHistoryRows = historyRowsFor(userId, historyItems, posterMap)

  let watchedCount = 0
  if (uniqueHistoryRows.length > 0) {
    const { count: insertedCount, error } = await supabaseAdmin
      .from('history')
      .upsert(uniqueHistoryRows, { onConflict: HISTORY_CONFLICT_TARGET, ignoreDuplicates: true, count: 'exact' })
    if (error) throw error
    watchedCount = insertedCount ?? 0
  }

  return { watchlistCount: listRows.length, watchedCount }
}

// ── Outbox processing ─────────────────────────────────────────────────────────

async function processOutbox(
  supabaseAdmin: Db,
  integration: IntegrationRef,
  accessToken: string,
  deadline = Infinity,
) {
  if (!await outgoingTrackingAllowed(integration.id, integration.user_id)) return 0
  const { data: actions, error } = await supabaseAdmin
    .from('integration_outbox')
    .select('*')
    .eq('user_id', integration.user_id)
    .eq('integration_id', integration.id)
    .eq('status', 'pending')
    .in('action', ['trakt_watchlist_add', 'trakt_watchlist_remove'])
    .order('created_at', { ascending: true })
    .limit(25)

  if (error) throw error
  let processed = 0

  // Rows are read as 'pending' only. A send that failed for a passing reason
  // (Trakt busy, down or slow) stays 'pending' and is tried again on the next
  // sync, up to OUTBOX_MAX_ATTEMPTS; one Trakt refused outright becomes 'error'
  // straight away. See outboxFailure in _shared/traktSyncPolicy.ts.
  for (const action of actions || []) {
    if (Date.now() > deadline) break
    if (!await outgoingTrackingAllowed(integration.id, integration.user_id)) break
    const attempts = Number(action.attempts || 0) + 1
    try {
      const payload = (action.payload ?? {}) as Record<string, unknown>
      const tmdbId = Number(payload.tmdb_id)
      const mediaType = String(payload.media_type || '')

      if (!tmdbId || !mediaType) throw new OutboxPayloadError('Missing tmdb_id or media_type in outbox row')

      const traktItem = { ids: { tmdb: tmdbId } }
      const body = mediaType === 'tv' ? { shows: [traktItem] } : { movies: [traktItem] }
      const path = action.action === 'trakt_watchlist_remove'
        ? '/users/me/watchlist/remove'
        : '/users/me/watchlist'

      await traktPost(path, body, accessToken)
    } catch (err) {
      const next = outboxFailure(attempts, err)
      const { error: writeError } = await supabaseAdmin
        .from('integration_outbox')
        .update({ status: next.status, attempts, last_error: next.lastError })
        .eq('id', action.id)
      // The row is still 'pending' with its old count, so it is simply tried again.
      if (writeError) reportError('trakt-sync', '[trakt-sync] outbox failure not recorded:', writeError.message)
      if (next.stop) break
      continue
    }

    // Trakt has the change. If this write fails the row stays 'pending' and is
    // sent again next sync, which is harmless: adding a title already on the
    // watchlist, or removing one already gone, changes nothing on Trakt.
    const { error: doneError } = await supabaseAdmin
      .from('integration_outbox')
      .update({ status: 'done', attempts, last_error: null })
      .eq('id', action.id)
    if (doneError) reportError('trakt-sync', '[trakt-sync] outbox done not recorded:', doneError.message)
    processed += 1
  }

  return processed
}

// ── Action handlers ───────────────────────────────────────────────────────────

async function handleExchange(
  body: Record<string, unknown>,
  supabaseAdmin: Db,
  userId: string,
) {
  const code = body.code as string | undefined
  const redirectUri = body.redirect_uri as string | undefined
  if (!code || !redirectUri) return json({ error: 'Missing code or redirect_uri' }, 400)

  const res = await fetch(`${TRAKT_API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      client_id: Deno.env.get('TRAKT_CLIENT_ID'),
      client_secret: Deno.env.get('TRAKT_CLIENT_SECRET'),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => 'unknown error')
    return json({ error: `Trakt token exchange failed (${res.status}): ${text}` }, 400)
  }

  const tokens = await res.json() as {
    access_token: string
    refresh_token: string
    expires_in: number
  }

  const [encAccess, encRefresh] = await Promise.all([
    encryptToken(tokens.access_token),
    encryptToken(tokens.refresh_token),
  ])

  const { data: existing } = await supabaseAdmin
    .from('media_integrations')
    .select('id')
    .eq('user_id', userId)
    .eq('provider', 'trakt')
    .maybeSingle()

  const row = {
    user_id: userId,
    provider: 'trakt',
    display_name: 'Trakt',
    status: 'active',
    trakt_token_ciphertext:   encAccess.ciphertext,
    trakt_token_iv:           encAccess.iv,
    trakt_refresh_ciphertext: encRefresh.ciphertext,
    trakt_refresh_iv:         encRefresh.iv,
    trakt_token_expires_at:   new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    trakt_redirect_uri:       redirectUri,
    last_error: null,
    // A repeat sync skips the history download when Trakt reports no change
    // since the last one. A fresh authorisation may be a different Trakt
    // account, so the next sync downloads everything.
    last_sync_at: null,
  }

  // Reauthorising may select a different Trakt account. Cancel old leases and
  // cursors before making the new credentials available.
  if (existing?.id) {
    const { error } = await supabaseAdmin.from('media_integrations').update({ status: 'disabled' }).eq('id', existing.id)
    if (error) throw error
  }

  const upsertQuery = existing?.id
    ? supabaseAdmin.from('media_integrations').update(row).eq('id', existing.id)
    : supabaseAdmin.from('media_integrations').insert(row)

  const { data: integration, error } = await upsertQuery
    .select('id, provider, display_name, status, last_sync_at, last_error')
    .single()
  if (error) throw error

  return json({ ok: true, integration })
}

async function handleSync(
  supabaseAdmin: Db,
  userId: string,
  full = false,
) {
  // Taken before anything is asked of Trakt: it becomes the next sync's starting
  // point, so a play logged while this run is working is not skipped.
  const startedAt = Date.now()
  const deadline = startedAt + SYNC_DEADLINE_MS
  const integration = await findTraktIntegration(supabaseAdmin, userId)
  if (!integration) return json({ error: 'Trakt is not connected' }, 404)

  const accessToken = await accessTokenFor(integration, supabaseAdmin)

  await supabaseAdmin
    .from('media_integrations')
    .update({ last_error: null })
    .eq('id', integration.id)

  try {
    // The watchlist is always read whole (it decides what goes stale). History
    // is read whole too, unless Trakt says nothing was watched or logged since
    // the last good sync, in which case that half is not downloaded at all. A
    // first sync, {"full": true}, or any doubt about Trakt's answer downloads
    // everything, as every sync used to.
    const pull = historySectionsToPull(
      full || !integration.last_sync_at ? null : await traktLastActivities(accessToken),
      integration.last_sync_at, full)
    const [watchlistItems, historyItems] = await Promise.all([
      fetchTraktWatchlist(accessToken),
      fetchTraktHistory(accessToken, pull),
    ])

    const counts = await upsertTraktData(supabaseAdmin, integration, watchlistItems, historyItems, deadline, startedAt)
    const outboxProcessed = await processOutbox(supabaseAdmin, integration, accessToken, deadline)

    // Reached only when every read and write above succeeded (each throws
    // otherwise), so last_sync_at always marks a complete sync. It is the time
    // this run began, so anything logged while it was working is seen as new.
    const { data, error } = await supabaseAdmin
      .from('media_integrations')
      .update({ status: 'active', last_error: null, last_sync_at: new Date(startedAt).toISOString() })
      .eq('id', integration.id)
      .select('id, provider, display_name, status, last_sync_at, last_error')
      .single()
    if (error) throw error

    return json({ ok: true, integration: data, ...counts, outboxProcessed })
  } catch (err) {
    // A fixed sentence, never the raw message: see safeTraktError.
    const { error: writeError } = await supabaseAdmin
      .from('media_integrations')
      .update({ status: 'error', last_error: safeTraktError(err) })
      .eq('id', integration.id)
    if (writeError) reportError('trakt-sync', '[trakt-sync] sync error not recorded:', writeError.message)
    throw err
  }
}

async function accessTokenFor(integration: IntegrationRef, supabaseAdmin: Db) {

  let accessToken = await decryptToken(
    integration.trakt_token_ciphertext,
    integration.trakt_token_iv,
  )

  // Proactively refresh if token expires within 60 seconds
  const expiresAt = integration.trakt_token_expires_at
    ? new Date(integration.trakt_token_expires_at).getTime()
    : 0

  if (Date.now() + 60_000 > expiresAt) {
    const refreshToken = await decryptToken(
      integration.trakt_refresh_ciphertext,
      integration.trakt_refresh_iv,
    )
    const newTokens = await refreshAccessToken(
      refreshToken,
      integration.trakt_redirect_uri || '',
    )
    const [encAccess, encRefresh] = await Promise.all([
      encryptToken(newTokens.access_token),
      encryptToken(newTokens.refresh_token),
    ])
    await supabaseAdmin.from('media_integrations').update({
      trakt_token_ciphertext:   encAccess.ciphertext,
      trakt_token_iv:           encAccess.iv,
      trakt_refresh_ciphertext: encRefresh.ciphertext,
      trakt_refresh_iv:         encRefresh.iv,
      trakt_token_expires_at:   new Date(Date.now() + newTokens.expires_in * 1000).toISOString(),
    }).eq('id', integration.id)
    accessToken = newTokens.access_token
  }

  return accessToken
}

async function handleImportHistory(supabaseAdmin: Db, userId: string) {
  const integration = await findTraktIntegration(supabaseAdmin, userId)
  if (!integration) return json({ error: 'Trakt is not connected' }, 404)

  const startedAt = Date.now()
  const accessToken = await accessTokenFor(integration, supabaseAdmin)
  // Always everything: this is the explicit full import.
  const historyItems = await fetchTraktHistory(accessToken)
  // A full history can contain thousands of titles. Poster hydration would
  // turn a one-off import into thousands of extra TMDB requests and can exceed
  // an edge-function runtime. History renders safely without a poster.
  const rows = historyRowsFor(userId, historyItems, new Map())
  const counts = await insertMissingHistory(supabaseAdmin, userId, rows)

  // As in handleSync: the time this run began, written only after the whole
  // history was read and stored.
  const { error } = await supabaseAdmin
    .from('media_integrations')
    .update({ status: 'active', last_sync_at: new Date(startedAt).toISOString(), last_error: null })
    .eq('id', integration.id)
  if (error) throw error

  return json({ ok: true, sourceCount: rows.length, ...counts })
}

async function handleDisconnect(
  supabaseAdmin: Db,
  userId: string,
) {
  const { data: connection, error: readError } = await supabaseAdmin.from('media_integrations')
    .select('*').eq('user_id', userId).eq('provider','trakt').maybeSingle()
  if (readError) throw readError
  if (!connection) return json({ ok: true })
  // Stop jobs before the external revocation request. Keep encrypted material
  // only if revocation needs retry; a disabled connection cannot be claimed.
  const { error: stopError } = await supabaseAdmin.from('media_integrations')
    .update({ status: 'disabled' }).eq('id',connection.id)
  if (stopError) throw stopError
  if (connection.trakt_token_ciphertext) {
    try {
      const token = await decryptToken(connection.trakt_token_ciphertext,connection.trakt_token_iv)
      const response = await fetch(`${TRAKT_API}/oauth/revoke`, { method:'POST',
        headers:{ 'Content-Type':'application/json' }, signal:AbortSignal.timeout(15000),
        body:JSON.stringify({ token,client_id:Deno.env.get('TRAKT_CLIENT_ID'),client_secret:Deno.env.get('TRAKT_CLIENT_SECRET') }) })
      if (!response.ok) throw new Error('revocation_failed')
    } catch {
      await supabaseAdmin.from('media_integrations').update({ last_error:'Updates stopped. Trakt access revocation failed. Retry disconnect or revoke Plot in Trakt settings.' }).eq('id',connection.id).eq('status','disabled')
      return json({ error:'Updates stopped. Retry disconnect to revoke Trakt access.' },502)
    }
  }
  const { error: clearError } = await supabaseAdmin.from('media_integrations').update({
    trakt_token_ciphertext:null,trakt_token_iv:null,trakt_refresh_ciphertext:null,trakt_refresh_iv:null,last_error:null,
  }).eq('id',connection.id).eq('status','disabled')
  if (clearError) throw clearError
  return json({ ok: true })
}

// ── Entry point ───────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseAdmin = createClient<Database>(
    Deno.env.get('SUPABASE_URL') ?? '',
    serviceKey(),
  )

  try {
    // The import-worker runs a user's background account import with the
    // service key and an explicit user_id (see _shared/workerActingUser.ts).
    const acting = await workerActingUser(req)
    const { user, error } = acting ? { user: acting, error: undefined } : await authUser(req)
    if (error) return error

    const body: Record<string, unknown> =
      req.method === 'POST' ? await req.clone().json().catch(() => ({})) : {}
    const url = new URL(req.url)
    const action = String(body.action || url.searchParams.get('action') || '')
    if (action !== 'disconnect' && Deno.env.get('TRACKING_JOBS_ENABLED') === 'true' && !trackingUserAllowed(user.id)) return json({ error: 'Tracking is not enabled for this account yet.' }, 503)

    // Ongoing two-way sync is Premium. OAuth exchange and one-off history
    // imports stay Free so switching to Plot is not paywalled.
    if (action === 'sync') {
      const { data: premium } = await supabaseAdmin.rpc('is_premium', { p_user: user.id })
      if (!premium) return json({ error: 'premium_required' }, 403)
    }

    // "One type is free": an account that keeps Books, Games or Anime cannot bring
    // movies and TV in. Say so now, before any provider request.
    if (['sync', 'import', 'import-history'].includes(action) && await screenReadOnly(supabaseAdmin, user.id, 'trakt-sync')) {
      return json({ error: SCREEN_READ_ONLY_MESSAGE, code: SCREEN_READ_ONLY_CODE }, 403)
    }

    if (req.method === 'POST' && ['sync', 'import'].includes(action) && Deno.env.get('TRACKING_JOBS_ENABLED') === 'true') {
      if (Deno.env.get('TRAKT_TRACKING_ENABLED') !== 'true') return json({ error: 'Trakt tracking is not available yet' }, 503)
      const connection = await findTraktIntegration(supabaseAdmin, user.id)
      if (!connection) return json({ error: 'Connect Trakt first' }, 404)
      const result = await trackingRequest('rpc/control_tracking', 'POST', { p_integration: connection.id, p_action: action }, req.headers.get('Authorization')!)
      return json({ queued: true, ...result }, 202)
    }

    if (req.method === 'POST' && action === 'exchange')   return await handleExchange(body, supabaseAdmin, user.id)
    if (req.method === 'POST' && action === 'import-history') return await handleImportHistory(supabaseAdmin, user.id)
    if (req.method === 'POST' && action === 'sync')       return await handleSync(supabaseAdmin, user.id, body.full === true)
    if (req.method === 'POST' && action === 'disconnect') return await handleDisconnect(supabaseAdmin, user.id)

    return json({ error: 'Unknown action' }, 404)
  } catch (err) {
    reportError('trakt-sync', '[trakt-sync]', err)
    return json({ error: 'Internal error' }, 500)
  }
})
