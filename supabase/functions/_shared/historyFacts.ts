// Posters for history rows an account sync saved without one.
//
// Simkl's sync answers carry a title and its TMDB id and nothing else, so a
// row it adds has no poster, release date or genres, and the app shows the
// bare title where the cover should be. This asks TMDB for the person's
// poster-less rows and fills in what is missing.
//
// It only ever fills an empty field: a row that has a poster is never read,
// and a release date or genre list already on a row is left as it is. Rows
// without a poster are not marked by where they came from, so this covers
// every such row in the account, whichever import made it.
//
// Bounded by time, newest rows first. What is not reached is picked up by the
// next sync. A title TMDB has no poster for stays in the queue and is asked
// about again each time; MAX_ROWS is well above what one run can ask, so a
// handful of those cannot keep the rest from being reached.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'
import { tmdbTitleFacts } from './tmdbTitleFacts.ts'

type Db = SupabaseClient<Database>

/** Time one sync may spend on this. About 150 titles. */
export const HISTORY_FACTS_MS = 12_000
const MAX_ROWS = 400
const WRITE_BATCH = 10

/**
 * @returns how many rows got a poster
 * @param options.lookup the TMDB lookup; only tests replace it
 */
export async function fillMissingHistoryFacts(
  admin: Db,
  userId: string,
  options: { deadline?: number; lookup?: typeof tmdbTitleFacts } = {},
): Promise<number> {
  const { deadline = Date.now() + HISTORY_FACTS_MS, lookup = tmdbTitleFacts } = options
  const { data, error } = await admin.from('history')
    .select('id, tmdb_id, media_type, release_date, genre_ids')
    .eq('user_id', userId).is('poster_path', null)
    .order('created_at', { ascending: false }).limit(MAX_ROWS)
  if (error) throw error
  const rows = data || []
  if (rows.length === 0) return 0

  const refs = [...new Map(rows.map(row => [`${row.media_type}:${row.tmdb_id}`, { tmdb_id: row.tmdb_id, media_type: row.media_type }])).values()]
  const facts = await lookup(refs, deadline)

  let filled = 0
  const ready = rows.filter(row => facts.get(`${row.media_type}:${row.tmdb_id}`)?.poster_path)
  for (let i = 0; i < ready.length; i += WRITE_BATCH) {
    const results = await Promise.all(ready.slice(i, i + WRITE_BATCH).map(row => {
      const fact = facts.get(`${row.media_type}:${row.tmdb_id}`)!
      return admin.from('history').update({
        poster_path: fact.poster_path,
        ...(!row.release_date && fact.release_date ? { release_date: fact.release_date } : {}),
        ...(!row.genre_ids?.length && fact.genre_ids.length ? { genre_ids: fact.genre_ids } : {}),
      }, { count: 'exact' }).eq('id', row.id).eq('user_id', userId).is('poster_path', null)
    }))
    for (const result of results) {
      if (result.error) throw result.error
      filled += result.count ?? 0
    }
  }
  return filled
}
