import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'
import { tmdbTitleFacts } from './tmdbTitleFacts.ts'

// The one way an account sync (Simkl, Trakt, Plex) puts a title on the Plot
// watchlist.
//
// The watchlist the apps show is the list named "My List" (getOrCreateMyListId
// in packages/core/userMedia.js). Until 26 Dec 2026 Trakt and Plex wrote to a
// list named "__watchlist__" instead, which no screen reads, so an imported
// watchlist never appeared. They also upserted over the row, which on My List
// would have replaced a title the person saved by hand.

type Db = SupabaseClient<Database>

export type MyListItem = { tmdb_id: number; media_type: string; title: string | null }

/**
 * Read before insert, as the apps do: lists is unique on (user_id, name), so
 * losing a race is a 23505 and the winner is re-read.
 */
export async function myListId(admin: Db, userId: string): Promise<string> {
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

const CHUNK = 200
// How long one sync may spend asking TMDB about new watchlist titles. A long
// list is finished over the next syncs (see `complete` below).
export const MY_LIST_FACTS_MS = 25_000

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
 * @param deadline stop asking TMDB at this time (ms since epoch)
 */
export async function addToMyList(
  admin: Db,
  userId: string,
  items: MyListItem[],
  deadline = Date.now() + MY_LIST_FACTS_MS,
): Promise<{ added: number; complete: boolean }> {
  if (items.length === 0) return { added: 0, complete: true }
  const listId = await myListId(admin, userId)
  const taken = new Set<string>()
  const ids = [...new Set(items.map(item => item.tmdb_id))]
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
  const missing = items.filter(item => !taken.has(`${item.media_type}:${item.tmdb_id}`))
  if (missing.length === 0) return { added: 0, complete: true }
  const facts = await tmdbTitleFacts(missing, deadline)
  const rows = missing.flatMap(item => {
    const fact = facts.get(`${item.media_type}:${item.tmdb_id}`)
    return fact?.known ? [{
      list_id: listId, user_id: userId, tmdb_id: item.tmdb_id, media_type: item.media_type, title: item.title,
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
  return { added, complete: missing.every(item => facts.has(`${item.media_type}:${item.tmdb_id}`)) }
}
