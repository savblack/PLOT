// After an ordinary Simkl sync: how many watched titles are really missing
// from Plot?
//
// Simkl lists each anime season, OVA and special as a title of its own with no
// TMDB id, so "Simkl sent no id" is not the same as "missing": a later season
// belongs to a series that is usually in the person's history already, and
// telling them it "couldn't be matched" every time they watch an episode
// would be wrong. This asks TMDB which title each outside id belongs to and
// leaves out the ones whose title is already in history.
//
// When TMDB cannot be reached for a title, it is not counted: saying nothing
// is better than a wrong "couldn't be matched".
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'

type Db = SupabaseClient<Database>
export type Unplaced = { title: string; hint: 'movie' | 'tv'; externalIds: { imdb?: string; tvdb?: string } }
type Found = { media_type: string; id: number }
/** The TMDB titles an outside id names, or null when TMDB could not be asked. */
export type FindTitles = (source: 'imdb_id' | 'tvdb_id', id: string) => Promise<Found[] | null>

/** Time one sync may spend on this. */
export const UNPLACED_MS = 6_000
/** Titles looked up per sync. A sync of changes rarely has more than a few. */
const MAX_LOOKUPS = 20
const TMDB_TIMEOUT_MS = 4000

// Nothing is thrown or logged: a fetch error can quote the URL, and the URL
// carries the API key.
const tmdbFind: FindTitles = async (source, id) => {
  const key = Deno.env.get('TMDB_API_KEY')
  if (!key) return null
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/find/${encodeURIComponent(id)}?external_source=${source}&api_key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) },
    )
    if (!res.ok) return null
    const data = await res.json() as { movie_results?: Array<{ id?: unknown }>; tv_results?: Array<{ id?: unknown }> }
    return [
      ...(data.movie_results || []).map(item => ({ media_type: 'movie', id: Number(item?.id) })),
      ...(data.tv_results || []).map(item => ({ media_type: 'tv', id: Number(item?.id) })),
    ].filter(item => Number.isSafeInteger(item.id) && item.id > 0)
  } catch {
    return null
  }
}

/**
 * @returns how many of these titles Plot should tell the person about
 * @param options.find the TMDB lookup; only tests replace it
 */
export async function countStillUnplaced(
  admin: Db,
  userId: string,
  unplaced: Unplaced[],
  options: { deadline?: number; find?: FindTitles } = {},
): Promise<number> {
  const { deadline = Date.now() + UNPLACED_MS, find = tmdbFind } = options
  if (unplaced.length === 0) return 0
  // Past the cap nothing is looked up, so nothing can be ruled out.
  let count = Math.max(0, unplaced.length - MAX_LOOKUPS)
  const pending: Found[][] = []
  for (const item of unplaced.slice(0, MAX_LOOKUPS)) {
    // TMDB finds anything by IMDb id, and series by TVDB id.
    const lookup = item.externalIds.imdb ? ['imdb_id', item.externalIds.imdb] as const
      : item.externalIds.tvdb && item.hint === 'tv' ? ['tvdb_id', item.externalIds.tvdb] as const : null
    if (!lookup) { count += 1; continue }
    if (Date.now() > deadline) continue
    const found = await find(lookup[0], lookup[1])
    if (found === null) continue
    const fits = found.filter(title => title.media_type === item.hint)
    if (fits.length === 0) { count += 1; continue }
    pending.push(fits)
  }
  if (pending.length === 0) return count
  const { data, error } = await admin.from('history').select('tmdb_id, media_type')
    .eq('user_id', userId).in('tmdb_id', [...new Set(pending.flat().map(title => title.id))])
  if (error) throw error
  const have = new Set((data || []).map(row => `${row.media_type}:${row.tmdb_id}`))
  for (const fits of pending) if (!fits.some(title => have.has(`${title.media_type}:${title.id}`))) count += 1
  return count
}
