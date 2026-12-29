// Titles Simkl sends with no TMDB id, placed by what it does say: for a season
// of an anime series, the TMDB series Simkl's own page files it under
// (`parent`); otherwise an outside id (IMDb, TVDB). Two uses: after an ordinary sync, how many watched titles are
// really missing from Plot (countStillUnplaced); and in a full import, which
// planned titles can go on the watchlist without asking (exactTitles).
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
export type Unplaced = { title: string; hint: 'movie' | 'tv'; externalIds: { imdb?: string; tvdb?: string }; simkl?: number }
/**
 * The TMDB series Simkl files an anime season under: its id, `undefined` when
 * Simkl names none, `null` when Simkl could not be asked.
 */
export type FindParent = (simklId: number) => Promise<number | null | undefined>
type Found = { media_type: string; id: number; title?: string }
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
    const data = await res.json() as { movie_results?: Array<{ id?: unknown; title?: unknown }>; tv_results?: Array<{ id?: unknown; name?: unknown }> }
    return [
      ...(data.movie_results || []).map(item => ({ media_type: 'movie', id: Number(item?.id), title: typeof item?.title === 'string' ? item.title : '' })),
      ...(data.tv_results || []).map(item => ({ media_type: 'tv', id: Number(item?.id), title: typeof item?.name === 'string' ? item.name : '' })),
    ].filter(item => Number.isSafeInteger(item.id) && item.id > 0)
  } catch {
    return null
  }
}

// TMDB finds anything by IMDb id, and series by TVDB id.
function outsideId(item: Unplaced) {
  return item.externalIds?.imdb ? ['imdb_id', item.externalIds.imdb] as const
    : item.externalIds?.tvdb && item.hint === 'tv' ? ['tvdb_id', item.externalIds.tvdb] as const : null
}

/** Time one sync may spend asking Simkl which series planned seasons belong to. */
export const PARENTS_MS = 8_000
const MAX_PARENTS = 40

/**
 * Planned anime seasons, as the series to put on the watchlist. `rest` is what
 * this could not place (no Simkl id, Simkl names no series or was not reached,
 * out of time), for the outside-id lookup to try.
 */
export async function plannedSeries<T extends Unplaced>(
  planned: T[],
  parent: FindParent,
  deadline = Date.now() + PARENTS_MS,
): Promise<{ titles: Array<{ tmdb_id: number; media_type: 'tv'; title: string; anime: true }>; rest: T[] }> {
  const titles = new Map<number, { tmdb_id: number; media_type: 'tv'; title: string; anime: true }>()
  const rest: T[] = []
  let asked = 0
  for (const item of planned) {
    const series = item.simkl && asked < MAX_PARENTS && Date.now() <= deadline ? (asked += 1, await parent(item.simkl)) : null
    if (!series) { rest.push(item); continue }
    // Simkl's name for the season; the watchlist step swaps in TMDB's name for the series.
    if (!titles.has(series)) titles.set(series, { tmdb_id: series, media_type: 'tv', title: item.title, anime: true })
  }
  return { titles: [...titles.values()], rest }
}

/** Time a full import may spend placing planned titles. */
export const EXACT_MS = 10_000

/**
 * The planned titles an outside id names exactly: one TMDB title of the right
 * kind. That is as sure as an id Simkl sends itself, so these can go on the
 * watchlist without asking. Anything else (no outside id, none or several
 * titles found, TMDB not reached, out of time) is left out and counted.
 *
 * Two planned seasons can name one series: `titles` has it once, `placed`
 * counts both entries.
 *
 * @param options.find the TMDB lookup; only tests replace it
 */
export async function exactTitles(
  unplaced: Unplaced[],
  options: { deadline?: number; find?: FindTitles } = {},
): Promise<{ titles: Array<{ tmdb_id: number; media_type: 'movie' | 'tv'; title: string }>; placed: number }> {
  const { deadline = Date.now() + EXACT_MS, find = tmdbFind } = options
  const titles = new Map<string, { tmdb_id: number; media_type: 'movie' | 'tv'; title: string }>()
  let placed = 0
  for (const item of unplaced) {
    const lookup = outsideId(item)
    if (!lookup) continue
    if (Date.now() > deadline) break
    const fits = (await find(lookup[0], lookup[1]) || []).filter(title => title.media_type === item.hint)
    const title = fits.length === 1 ? (fits[0].title || '').trim() : ''
    if (!title) continue
    placed += 1
    titles.set(`${item.hint}:${fits[0].id}`, { tmdb_id: fits[0].id, media_type: item.hint, title })
  }
  return { titles: [...titles.values()], placed }
}

/**
 * @returns how many of these titles Plot should tell the person about
 * @param options.find the TMDB lookup; only tests replace it
 */
export async function countStillUnplaced(
  admin: Db,
  userId: string,
  unplaced: Unplaced[],
  options: { deadline?: number; find?: FindTitles; parent?: FindParent } = {},
): Promise<number> {
  const { deadline = Date.now() + UNPLACED_MS, find = tmdbFind, parent } = options
  if (unplaced.length === 0) return 0
  // Past the cap nothing is looked up, so nothing can be ruled out.
  let count = Math.max(0, unplaced.length - MAX_LOOKUPS)
  const pending: Found[][] = []
  for (const item of unplaced.slice(0, MAX_LOOKUPS)) {
    if (item.simkl && parent) {
      if (Date.now() > deadline) continue
      const series = await parent(item.simkl)
      if (series === null) continue
      if (series) { pending.push([{ media_type: 'tv', id: series }]); continue }
    }
    const lookup = outsideId(item)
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
