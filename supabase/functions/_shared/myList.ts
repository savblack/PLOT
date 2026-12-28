import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'
import { tmdbTitleFacts } from './tmdbTitleFacts.ts'

// The one way an account sync (Simkl, Trakt, Plex) puts a title on the Plot
// watchlist.
//
// The watchlist the apps show is the list named "Watchlist" ("My List" until
// migration 20261228100000; getOrCreateMyListId
// in packages/core/userMedia.js). Until 26 Dec 2026 Trakt and Plex wrote to a
// list named "__watchlist__" instead, which no screen reads, so an imported
// watchlist never appeared. They also upserted over the row, which on the watchlist
// would have replaced a title the person saved by hand.

type Db = SupabaseClient<Database>

/** `anime`: the source's title is romanised Japanese, so TMDB's is saved instead. */
export type MyListItem = { tmdb_id: number; media_type: string; title: string | null; anime?: boolean }

/**
 * The watchlist's name in `lists`, the one to prefer first. It was 'My List'
 * until migration 20261228100000: see WATCHLIST_NAMES in
 * packages/core/userMedia.js, which this mirrors. Reads accept both; a new
 * list is created as 'Watchlist'.
 */
export const WATCHLIST_NAMES = ['Watchlist', 'My List']

/**
 * Read before insert, as the apps do: lists is unique on (user_id, name), so
 * losing a race is a 23505 and the winner is re-read.
 */
export async function myListId(admin: Db, userId: string): Promise<string> {
  const read = async () => {
    const { data, error } = await admin.from('lists').select('id, name')
      .eq('user_id', userId).in('name', WATCHLIST_NAMES)
    if (error) throw error
    return WATCHLIST_NAMES.map(name => (data || []).find(row => row.name === name)).find(Boolean)?.id ?? null
  }
  const existing = await read()
  if (existing) return existing
  const { data, error } = await admin.from('lists')
    .insert({ user_id: userId, name: WATCHLIST_NAMES[0], is_public: false }).select('id').single()
  if (!error && data?.id) return data.id
  const winner = await read()
  if (winner) return winner
  throw error ?? new Error('Could not open the watchlist')
}

const CHUNK = 200
// How long one sync may spend asking TMDB about new watchlist titles. A long
// list is finished over the next syncs (see `complete` below).
export const MY_LIST_FACTS_MS = 25_000

const itemKey = (item: { tmdb_id: number; media_type: string }) => `${item.media_type}:${item.tmdb_id}`

/**
 * Each title is brought in once per source. Trakt and Plex send the whole
 * watchlist on every sync, so without a memory a title the person removed in
 * Plot would come straight back. The memory is tracking_import_items, the same
 * table finish_tracking_page uses for the same reason; a row there means "this
 * source's title has been dealt with", whether it was added, was already on
 * the list, was already watched, or is not on TMDB.
 */
const ledgerKey = (source: string, item: { tmdb_id: number; media_type: string }) => `sync:${source}:${itemKey(item)}`

/**
 * Add only: a title already on the list keeps its row untouched, and one
 * already in the person's history is left off, because they have watched it as
 * far as Plot knows.
 *
 * A row is saved only once TMDB has answered for it, so it has its poster,
 * release date and genres like a title saved in the app. `complete` is false
 * when some titles were not reached or a lookup failed; they are picked up by
 * a later call with the same titles. A title TMDB does not have is dropped,
 * and counts as done.
 *
 * @param options.source   'simkl' | 'trakt' | 'plex': whose watchlist this is
 * @param options.deadline stop asking TMDB at this time (ms since epoch)
 * @param options.lookup   the TMDB lookup; only tests replace it
 * @param options.again    add titles this source brought in before too. Only
 *   for an import the person asked for by hand, where putting a removed title
 *   back is what importing again means.
 */
export async function addToMyList(
  admin: Db,
  userId: string,
  items: MyListItem[],
  options: { source: string; deadline?: number; again?: boolean; lookup?: typeof tmdbTitleFacts },
): Promise<{ added: number; complete: boolean }> {
  const { source, deadline = Date.now() + MY_LIST_FACTS_MS, again = false, lookup = tmdbTitleFacts } = options
  if (items.length === 0) return { added: 0, complete: true }

  let fresh = items
  if (!again) {
    const done = new Set<string>()
    const keys = [...new Set(items.map(item => ledgerKey(source, item)))]
    for (let i = 0; i < keys.length; i += CHUNK) {
      const { data, error } = await admin.from('tracking_import_items').select('source_key')
        .eq('user_id', userId).in('source_key', keys.slice(i, i + CHUNK))
      if (error) throw error
      for (const row of data || []) done.add(row.source_key)
    }
    fresh = items.filter(item => !done.has(ledgerKey(source, item)))
    if (fresh.length === 0) return { added: 0, complete: true }
  }

  const listId = await myListId(admin, userId)
  const taken = new Set<string>()
  const ids = [...new Set(fresh.map(item => item.tmdb_id))]
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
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
  const missing = fresh.filter(item => !taken.has(itemKey(item)))
  const facts: Awaited<ReturnType<typeof tmdbTitleFacts>> = missing.length > 0 ? await lookup(missing, deadline) : new Map()
  const rows = missing.flatMap(item => {
    const fact = facts.get(itemKey(item))
    return fact?.known ? [{
      list_id: listId, user_id: userId, tmdb_id: item.tmdb_id, media_type: item.media_type,
      title: (item.anime && fact.title) || item.title,
      poster_path: fact.poster_path, release_date: fact.release_date, genre_ids: fact.genre_ids,
    }] : []
  })
  let added = 0
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { count, error } = await admin.from('list_items')
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'list_id,tmdb_id', ignoreDuplicates: true, count: 'exact' })
    if (error) throw error
    added += count ?? 0
  }

  // Remember every title that is settled, after the list write so a failure
  // above leaves them to be tried again. One TMDB was not reached for is not
  // settled yet.
  const settled = fresh.filter(item => taken.has(itemKey(item)) || facts.has(itemKey(item)))
  const marks = [...new Map(settled.map(item => [ledgerKey(source, item), {
    user_id: userId, source_key: ledgerKey(source, item), kind: 'watchlist',
    payload: { source, tmdb_id: item.tmdb_id, media_type: item.media_type },
  }])).values()]
  for (let i = 0; i < marks.length; i += CHUNK) {
    const { error } = await admin.from('tracking_import_items')
      .upsert(marks.slice(i, i + CHUNK), { onConflict: 'user_id,source_key', ignoreDuplicates: true })
    if (error) throw error
  }
  return { added, complete: settled.length === fresh.length }
}
