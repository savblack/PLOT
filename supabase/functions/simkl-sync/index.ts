import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { SCREEN_READ_ONLY_CODE, SCREEN_READ_ONLY_MESSAGE, screenReadOnly } from '../_shared/freeTypeGuard.ts'
import type { Database } from '../_shared/database.types.ts'
import {
  parseSimklHistory, parseSimklNeverWatched, parseSimklWatchlist, simklAutoSyncDue, simklHistoryRowWasMisimported, SIMKL_STATUS_FIX_AT,
  SIMKL_AUTO_SYNC_MIN_MS,
} from '../_shared/simklSync.js'
import { tmdbTitleFacts } from '../_shared/tmdbTitleFacts.ts'
import { insertMissingHistory, type ImportedHistoryRow } from '../_shared/importHistory.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { workerActingUser } from '../_shared/workerActingUser.ts'
import { reportError } from '../_shared/posthogLog.ts'
import { clientSafeError } from '../_shared/safeError.ts'

type Db = SupabaseClient<Database>
type Integration = Database['public']['Tables']['media_integrations']['Row']

const SIMKL_API = 'https://api.simkl.com'
const APP_PARAMS = 'app-name=plot&app-version=1.0'
const encoder = new TextEncoder()
const decoder = new TextDecoder()
/** Simkl no longer accepts this connection: the person has to connect again. */
class SimklAuthError extends Error {}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

async function authUser(req: Request) {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return { error: json({ error: 'Unauthorized' }, 401) }
  const client = createClient<Database>(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } },
  )
  const { data: { user }, error } = await client.auth.getUser()
  if (error || !user) return { error: json({ error: 'Unauthorized' }, 401) }
  return { user }
}

async function tokenKey() {
  const secret = Deno.env.get('SIMKL_TOKEN_SECRET')
  if (!secret) throw new Error('SIMKL_TOKEN_SECRET is not configured')
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(secret))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0))
}

async function encryptToken(token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await tokenKey(),
    encoder.encode(token),
  )
  return { ciphertext: toBase64(new Uint8Array(encrypted)), iv: toBase64(iv) }
}

async function decryptToken(integration: Integration) {
  if (!integration.simkl_token_ciphertext || !integration.simkl_token_iv) {
    throw new SimklAuthError('Simkl token not found. Reconnect your account.')
  }
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(integration.simkl_token_iv) },
    await tokenKey(),
    fromBase64(integration.simkl_token_ciphertext),
  )
  return decoder.decode(decrypted)
}

async function decryptValue(ciphertext: string | null, iv: string | null) {
  if (!ciphertext || !iv) throw new Error('Encrypted Simkl credential is missing.')
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) }, await tokenKey(), fromBase64(ciphertext),
  )
  return decoder.decode(decrypted)
}

function base64Url(bytes: Uint8Array) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function simklUrl(path: string) {
  const separator = path.includes('?') ? '&' : '?'
  return `${SIMKL_API}${path}${separator}client_id=${encodeURIComponent(Deno.env.get('SIMKL_CLIENT_ID') ?? '')}&${APP_PARAMS}`
}

async function simklRequest(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(simklUrl(path), {
    ...init,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Plot/1.0',
      ...(init.headers || {}),
    },
  })
  if (res.status === 401) throw new SimklAuthError('Simkl authorization was revoked. Reconnect your account.')
  if (!res.ok) throw new Error(`Simkl API error ${res.status} at ${path}`)
  return res.status === 204 ? {} : res.json()
}

async function accessToken(admin: Db, integration: Integration) {
  const expiresAt = integration.simkl_token_expires_at
    ? new Date(integration.simkl_token_expires_at).getTime() : 0
  if (expiresAt > Date.now() + 60_000) return decryptToken(integration)
  const refreshToken = await decryptValue(
    integration.simkl_refresh_token_ciphertext, integration.simkl_refresh_token_iv,
  )
  const res = await fetch(`${SIMKL_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Plot/1.0' },
    body: JSON.stringify({
      grant_type: 'refresh_token', refresh_token: refreshToken,
      client_id: Deno.env.get('SIMKL_CLIENT_ID'),
      client_secret: Deno.env.get('SIMKL_CLIENT_SECRET'),
    }),
  })
  if (!res.ok) throw new SimklAuthError('Simkl authorization expired. Reconnect your account.')
  const token = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number }
  const encrypted = await encryptToken(token.access_token)
  const update: Database['public']['Tables']['media_integrations']['Update'] = {
    simkl_token_ciphertext: encrypted.ciphertext, simkl_token_iv: encrypted.iv,
    simkl_token_expires_at: new Date(Date.now() + Number(token.expires_in || 604800) * 1000).toISOString(),
  }
  if (token.refresh_token && token.refresh_token !== refreshToken) {
    const nextRefresh = await encryptToken(token.refresh_token)
    update.simkl_refresh_token_ciphertext = nextRefresh.ciphertext
    update.simkl_refresh_token_iv = nextRefresh.iv
  }
  const { error } = await admin.from('media_integrations').update(update).eq('id', integration.id)
  if (error) throw error
  return token.access_token
}

async function findIntegration(admin: Db, userId: string) {
  const { data, error } = await admin
    .from('media_integrations')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', 'simkl')
    .neq('status', 'disabled')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data
}

function historyRows(userId: string, items: ReturnType<typeof parseSimklHistory>): ImportedHistoryRow[] {
  return items.map(item => ({
    user_id: userId,
    tmdb_id: item.tmdb_id,
    media_type: item.media_type,
    title: item.title,
    poster_path: null,
    watched_at: item.watched_at || new Date().toISOString().slice(0, 10),
    ...(item.rating ? { rating: item.rating } : {}),
  }))
}

// The watchlist the apps show is the list named "My List" (getOrCreateMyListId
// in packages/core/userMedia.js). Read before insert, as there: lists is unique
// on (user_id, name), so losing a race is a 23505 and the winner is re-read.
async function myListId(admin: Db, userId: string): Promise<string> {
  const read = async () => {
    const { data, error } = await admin.from('lists').select('id')
      .eq('user_id', userId).eq('name', 'My List').maybeSingle()
    if (error) throw error
    return data?.id ?? null
  }
  const existing = await read()
  if (existing) return existing
  const { data, error } = await admin.from('lists')
    .insert({ user_id: userId, name: 'My List', is_public: false }).select('id').single()
  if (!error && data?.id) return data.id
  const winner = await read()
  if (winner) return winner
  throw error ?? new Error('Could not open the watchlist')
}

const WATCHLIST_CHUNK = 200
// How long one sync may spend asking TMDB about new watchlist titles. A long
// plan-to-watch list is finished over the next syncs (see `complete` below).
const WATCHLIST_FACTS_MS = 25_000

// Simkl's "plan to watch" titles go on the Plot watchlist. Add only: a title
// already there keeps its row, and one already in the person's history is left
// off, because they have watched it as far as Plot knows.
//
// A row is saved only once TMDB has answered for it, so it has its poster,
// release date and genres like a title saved in the app. `complete` is false
// when some titles were not reached or a lookup failed: the caller then keeps
// the old Simkl stamp, so the next sync reads the same changes and carries on
// with the rest. A title TMDB does not have is dropped, and counts as done.
async function addToWatchlist(admin: Db, userId: string, items: ReturnType<typeof parseSimklWatchlist>) {
  if (items.length === 0) return { added: 0, complete: true }
  const listId = await myListId(admin, userId)
  const taken = new Set<string>()
  const ids = [...new Set(items.map(item => item.tmdb_id))]
  for (let i = 0; i < ids.length; i += WATCHLIST_CHUNK) {
    const chunk = ids.slice(i, i + WATCHLIST_CHUNK)
    const [onList, watched] = await Promise.all([
      admin.from('list_items').select('tmdb_id').eq('list_id', listId).in('tmdb_id', chunk),
      admin.from('history').select('tmdb_id, media_type').eq('user_id', userId).in('tmdb_id', chunk),
    ])
    if (onList.error) throw onList.error
    if (watched.error) throw watched.error
    // list_items is unique on (list_id, tmdb_id): a number on the list under
    // either type is taken.
    for (const row of onList.data || []) { taken.add(`movie:${row.tmdb_id}`); taken.add(`tv:${row.tmdb_id}`) }
    for (const row of watched.data || []) taken.add(`${row.media_type}:${row.tmdb_id}`)
  }
  const missing = items.filter(item => !taken.has(`${item.media_type}:${item.tmdb_id}`))
  if (missing.length === 0) return { added: 0, complete: true }
  const facts = await tmdbTitleFacts(missing, Date.now() + WATCHLIST_FACTS_MS)
  const rows = missing.flatMap(item => {
    const fact = facts.get(`${item.media_type}:${item.tmdb_id}`)
    return fact?.known ? [{
      list_id: listId, user_id: userId, tmdb_id: item.tmdb_id, media_type: item.media_type, title: item.title,
      poster_path: fact.poster_path, release_date: fact.release_date, genre_ids: fact.genre_ids,
    }] : []
  })
  let added = 0
  for (let i = 0; i < rows.length; i += WATCHLIST_CHUNK) {
    const { count, error } = await admin.from('list_items')
      .upsert(rows.slice(i, i + WATCHLIST_CHUNK), { onConflict: 'list_id,tmdb_id', ignoreDuplicates: true, count: 'exact' })
    if (error) throw error
    added += count ?? 0
  }
  return { added, complete: missing.every(item => facts.has(`${item.media_type}:${item.tmdb_id}`)) }
}

// Undo what the import did before 26 Dec 2026: it saved Simkl titles the
// person had only planned to watch, or dropped unwatched, as watched. Runs on a
// full read only, where Simkl's whole list is in hand. A row goes only when
// Simkl says the title was never watched AND the row has every mark of that
// old import (simklHistoryRowWasMisimported). Planned titles then reach the
// watchlist in the step after.
async function removeMisimportedHistory(
  admin: Db,
  integration: Integration,
  neverWatched: ReturnType<typeof parseSimklNeverWatched>,
  watched: ReturnType<typeof parseSimklHistory>,
) {
  const userId = integration.user_id
  // Simkl can list one title twice. If either entry says watched, keep the row.
  const seenWatched = new Set(watched.map(item => `${item.media_type}:${item.tmdb_id}`))
  const wanted = new Set(neverWatched.map(item => `${item.media_type}:${item.tmdb_id}`).filter(key => !seenWatched.has(key)))
  if (wanted.size === 0) return 0
  const ids = [...new Set(neverWatched.map(item => item.tmdb_id))]
  const remove: Array<{ id: number, tmdb_id: number, media_type: string, created_at: string | null }> = []
  for (let i = 0; i < ids.length; i += WATCHLIST_CHUNK) {
    const { data, error } = await admin.from('history')
      .select('id, tmdb_id, media_type, created_at, watched_at, rating, note, mood, dnf')
      .eq('user_id', userId).in('tmdb_id', ids.slice(i, i + WATCHLIST_CHUNK))
    if (error) throw error
    for (const row of data || []) {
      if (wanted.has(`${row.media_type}:${row.tmdb_id}`) && simklHistoryRowWasMisimported(row, integration.created_at)) {
        remove.push({ id: row.id, tmdb_id: row.tmdb_id, media_type: row.media_type, created_at: row.created_at })
      }
    }
  }
  let removed = 0
  for (let i = 0; i < remove.length; i += WATCHLIST_CHUNK) {
    const chunk = remove.slice(i, i + WATCHLIST_CHUNK)
    // The only record of what went: enough to put a row back by hand.
    console.log('[simkl-sync] history repair removing', JSON.stringify({
      integration: integration.id,
      rows: chunk.map(row => [row.media_type, row.tmdb_id, row.created_at]),
    }))
    // The rating and date filters repeat the test above, so a row the person
    // rated in the moment since the read is left alone.
    const { count, error } = await admin.from('history')
      .delete({ count: 'exact' }).eq('user_id', userId).in('id', chunk.map(row => row.id))
      .is('rating', null).lt('created_at', SIMKL_STATUS_FIX_AT)
    if (error) throw error
    removed += count ?? 0
  }
  return removed
}

// `full` reads everything again instead of only what changed since the last
// sync. Only the background "Import history and watchlist" may ask for it
// (the import-worker, see the request handler); Sync now and automatic sync
// read changes. A full read also puts back a plan-to-watch title the person
// had removed from their Plot watchlist, which is what importing it again means.
async function pullFromSimkl(admin: Db, integration: Integration, token: string, full = false) {
  const activities = await simklRequest('/sync/activities', token) as { all?: string }
  const unchanged = !full && integration.simkl_last_activity && activities.all === integration.simkl_last_activity
  if (unchanged) return { sourceCount: 0, importedCount: 0, alreadyCount: 0, unmatchedCount: 0, watchlistCount: 0, removedCount: 0 }

  let movies: unknown
  let shows: unknown
  if (integration.simkl_last_activity && !full) {
    // Simkl answers null when nothing in a bucket changed.
    const changes = await simklRequest(`/sync/all-items?date_from=${encodeURIComponent(integration.simkl_last_activity)}`, token) ?? {}
    movies = changes
    shows = changes
  } else {
    // Simkl asks multi-type initial pulls to run sequentially.
    movies = await simklRequest('/sync/all-items/movies', token) ?? {}
    shows = await simklRequest('/sync/all-items/shows', token) ?? {}
  }
  const rawMovieCount = Array.isArray((movies as { movies?: unknown[] }).movies)
    ? (movies as { movies: unknown[] }).movies.length : 0
  const rawShowCount = Array.isArray((shows as { shows?: unknown[] }).shows)
    ? (shows as { shows: unknown[] }).shows.length : 0
  const parsed = parseSimklHistory(movies, shows)
  // Like the watchlist, the repair never fails the sync: it is tried again on
  // the next full read.
  let removedCount = 0
  if (full) {
    try {
      removedCount = await removeMisimportedHistory(admin, integration, parseSimklNeverWatched(movies, shows), parsed)
    } catch (error) {
      reportError('simkl-sync', '[simkl-sync] history repair failed', error)
    }
  }
  const counts = await insertMissingHistory(admin, integration.user_id, historyRows(integration.user_id, parsed))
  // After history, so a title this same sync recorded as watched is not also
  // listed. The watchlist is the lesser half: if it fails, the history this
  // sync brought in still counts and the sync still succeeds.
  let watchlist = { added: 0, complete: false }
  try {
    watchlist = await addToWatchlist(admin, integration.user_id, parseSimklWatchlist(movies, shows))
  } catch (error) {
    reportError('simkl-sync', '[simkl-sync] watchlist step failed', error)
  }
  const watchlistCount = watchlist.added
  // The stamp moves only when the watchlist is done too. Until then the next
  // sync reads these same changes again (history is add-only, so that is
  // harmless) and the watchlist carries on from where it stopped.
  if (watchlist.complete) {
    await admin.from('media_integrations').update({
      simkl_last_activity: activities.all || new Date().toISOString(),
    }).eq('id', integration.id)
  } else if (full && integration.simkl_last_activity) {
    // A full read that could not finish the watchlist: with the old stamp
    // kept, later syncs would read only changes and never reach the rest.
    // Clearing it makes each sync a full read until one finishes.
    await admin.from('media_integrations').update({ simkl_last_activity: null }).eq('id', integration.id)
  }
  return {
    sourceCount: parsed.length,
    unmatchedCount: rawMovieCount + rawShowCount - parsed.length,
    watchlistCount,
    removedCount,
    ...counts,
  }
}

async function handlePrepare(body: Record<string, unknown>, admin: Db, userId: string) {
  const redirectUri = String(body.redirect_uri || '')
  const state = String(body.state || '')
  if (!redirectUri || !state) return json({ error: 'Missing redirect_uri or state' }, 400)
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))))
  const encrypted = await encryptToken(verifier)
  const row = {
    user_id: userId, provider: 'simkl', display_name: 'Simkl', status: 'pending',
    simkl_redirect_uri: redirectUri,
    simkl_pkce_ciphertext: encrypted.ciphertext, simkl_pkce_iv: encrypted.iv,
    last_error: null,
  }
  const { data: existing } = await admin.from('media_integrations')
    .select('id').eq('user_id', userId).eq('provider', 'simkl').maybeSingle()
  const { error } = existing?.id
    ? await admin.from('media_integrations').update(row).eq('id', existing.id)
    : await admin.from('media_integrations').insert(row)
  if (error) throw error
  const params = new URLSearchParams({
    response_type: 'code', client_id: Deno.env.get('SIMKL_CLIENT_ID') ?? '',
    redirect_uri: redirectUri, state, scope: 'media:write',
    code_challenge: challenge, code_challenge_method: 'S256',
  })
  return json({ authorizeUrl: `https://simkl.com/oauth2/authorize?${params}` })
}

async function handleExchange(body: Record<string, unknown>, admin: Db, userId: string) {
  const code = String(body.code || '')
  const redirectUri = String(body.redirect_uri || '')
  if (!code || !redirectUri) return json({ error: 'Missing code or redirect_uri' }, 400)
  const pending = await findIntegration(admin, userId)
  if (!pending || pending.simkl_redirect_uri !== redirectUri) return json({ error: 'Simkl connection was not prepared' }, 400)
  const verifier = await decryptValue(pending.simkl_pkce_ciphertext, pending.simkl_pkce_iv)

  const res = await fetch(`${SIMKL_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Plot/1.0' },
    body: JSON.stringify({
      code,
      client_id: Deno.env.get('SIMKL_CLIENT_ID'),
      client_secret: Deno.env.get('SIMKL_CLIENT_SECRET'),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  })
  if (!res.ok) return json({ error: `Simkl token exchange failed (${res.status})` }, 400)
  const token = await res.json() as { access_token: string; refresh_token: string; expires_in?: number }
  const encrypted = await encryptToken(token.access_token)
  const encryptedRefresh = await encryptToken(token.refresh_token)

  const { data: existing } = await admin.from('media_integrations')
    .select('id').eq('user_id', userId).eq('provider', 'simkl').maybeSingle()
  const row = {
    user_id: userId,
    provider: 'simkl',
    display_name: 'Simkl',
    status: 'active',
    simkl_token_ciphertext: encrypted.ciphertext,
    simkl_token_iv: encrypted.iv,
    simkl_refresh_token_ciphertext: encryptedRefresh.ciphertext,
    simkl_refresh_token_iv: encryptedRefresh.iv,
    simkl_token_expires_at: new Date(Date.now() + Number(token.expires_in || 604800) * 1000).toISOString(),
    simkl_pkce_ciphertext: null,
    simkl_pkce_iv: null,
    simkl_redirect_uri: redirectUri,
    simkl_last_activity: null,
    last_error: null,
  }
  const query = existing?.id
    ? admin.from('media_integrations').update(row).eq('id', existing.id)
    : admin.from('media_integrations').insert(row)
  const { data: integration, error } = await query
    .select('id, provider, display_name, status, last_sync_at, last_error').single()
  if (error) throw error
  return json({ ok: true, integration })
}

// Plot follows Simkl: a sync only brings Simkl's watches into Plot. Until
// 26 Dec 2026 it also copied the person's whole Plot history into their Simkl
// account on every run (owner decision to stop: it wrote to an account on
// another service and was the slow half of the sync).
async function handleSync(admin: Db, userId: string, full = false) {
  const integration = await findIntegration(admin, userId)
  if (!integration) return json({ error: 'Simkl is not connected' }, 404)
  const token = await accessToken(admin, integration)
  try {
    const pulled = await pullFromSimkl(admin, integration, token, full)
    const now = new Date().toISOString()
    const { error } = await admin.from('media_integrations').update({
      status: 'active', last_sync_at: now, last_error: null,
    }).eq('id', integration.id)
    if (error) throw error
    return json({ ok: true, ...pulled, lastSyncAt: now })
  } catch (error) {
    // The app shows last_error. Store only a message written in this file: a
    // failed fetch or a database error quotes URLs and internals.
    await admin.from('media_integrations').update({
      status: 'error', last_error: clientSafeError(error, 'Simkl sync did not finish. Try again.'),
    }).eq('id', integration.id)
    throw error
  }
}

// Automatic sync (Premium, owner decision 26 Dec 2026): the apps ask for this
// when Plot opens or comes back on screen. Simkl's guidance is to sync on
// those moments and not on a timer, and the first request is the cheap
// "anything new?" check in pullFromSimkl.
//
// Nobody is watching this run, so an ordinary failure (Simkl down, a timeout)
// leaves what Settings shows alone and the next open tries again. The one
// exception is Simkl refusing the connection itself: that will never recover,
// so the row is marked the way Sync now marks it. Settings then says to
// reconnect, and the apps stop asking (they only ask for an active connection).
async function handleAutoSync(admin: Db, userId: string) {
  const integration = await findIntegration(admin, userId)
  if (!integration || integration.status !== 'active') return json({ ok: true, skipped: 'not_connected' })
  const startedMs = Date.now()
  if (!simklAutoSyncDue(integration.last_sync_at, startedMs)) return json({ ok: true, skipped: 'recent' })
  // Claim the run. Two tabs or two devices can ask in the same second; only
  // the request whose update lands gets a row back, and the rest stop here.
  // sync_started_at is otherwise unused on a Simkl row.
  const cutoff = new Date(startedMs - SIMKL_AUTO_SYNC_MIN_MS).toISOString()
  const { data: claimed, error: claimError } = await admin.from('media_integrations')
    .update({ sync_started_at: new Date(startedMs).toISOString() })
    .eq('id', integration.id).eq('status', 'active')
    .or(`sync_started_at.is.null,sync_started_at.lt.${cutoff}`)
    .select('id')
  if (claimError) throw claimError
  if (!claimed?.length) return json({ ok: true, skipped: 'recent' })
  try {
    const token = await accessToken(admin, integration)
    const pulled = await pullFromSimkl(admin, integration, token)
    const now = new Date().toISOString()
    const { error } = await admin.from('media_integrations').update({ last_sync_at: now })
      .eq('id', integration.id).eq('status', 'active')
    if (error) throw error
    return json({ ok: true, ...pulled, lastSyncAt: now })
  } catch (error) {
    if (!(error instanceof SimklAuthError)) throw error
    await admin.from('media_integrations').update({ status: 'error', last_error: error.message })
      .eq('id', integration.id).eq('status', 'active')
    return json({ ok: true, skipped: 'reconnect_needed' })
  }
}

async function handleDisconnect(admin: Db, userId: string) {
  const { error } = await admin.from('media_integrations').update({
    status: 'disabled',
    simkl_token_ciphertext: null,
    simkl_token_iv: null,
    simkl_refresh_token_ciphertext: null,
    simkl_refresh_token_iv: null,
    simkl_pkce_ciphertext: null,
    simkl_pkce_iv: null,
    simkl_token_expires_at: null,
    simkl_last_activity: null,
  }).eq('user_id', userId).eq('provider', 'simkl')
  if (error) throw error
  return json({ ok: true })
}

serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', serviceKey())
  try {
    // The import-worker runs a user's background account import with the
    // service key and an explicit user_id (see _shared/workerActingUser.ts).
    const acting = await workerActingUser(req)
    const { user, error } = acting ? { user: acting, error: undefined } : await authUser(req)
    if (error) return error
    const body = await req.clone().json().catch(() => ({})) as Record<string, unknown>
    const action = String(body.action || '')

    // "One type is free": an account that keeps Books, Games or Anime cannot bring
    // movies and TV in. Say so now, before any provider request.
    if (['sync', 'auto-sync'].includes(action) && await screenReadOnly(admin, user.id, 'simkl-sync')) {
      return json({ error: SCREEN_READ_ONLY_MESSAGE, code: SCREEN_READ_ONLY_CODE }, 403)
    }
    // Sync now stays free. Syncing without being asked is Premium, and is
    // refused here whatever the app believes about the account.
    if (action === 'auto-sync') {
      const { data: premium } = await admin.rpc('is_premium', { p_user: user.id })
      if (!premium) return json({ error: 'premium_required' }, 403)
      return await handleAutoSync(admin, user.id)
    }
    if (action === 'prepare') return await handlePrepare(body, admin, user.id)
    if (action === 'exchange') return await handleExchange(body, admin, user.id)
    // Reading everything again is for the import-worker's full import only: a
    // signed-in caller cannot ask for it, so nobody can loop full downloads.
    if (action === 'sync') return await handleSync(admin, user.id, !!acting && body.full === true)
    if (action === 'disconnect') return await handleDisconnect(admin, user.id)
    return json({ error: 'Unknown action' }, 404)
  } catch (error) {
    reportError('simkl-sync', '[simkl-sync]', error)
    return json({ error: 'Internal error' }, 500)
  }
})
