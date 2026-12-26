// A watchlist row's poster and release date, from TMDB, for titles an account
// sync adds by number. Both are decoration: a slow or failed lookup is "none",
// the row is still saved, and nothing is thrown, because a fetch error can
// quote the request URL and the URL carries the API key.
//
// trakt-sync has its own copy of the poster half (fetchTmdbPoster,
// buildPosterMap). Kept separate here so adding Simkl's watchlist did not
// redeploy Trakt's sync; fold them together the next time trakt-sync changes.

const TMDB_TIMEOUT_MS = 4000
const BATCH = 5
const DELAY_MS = 250 // stays within TMDB's 40 requests per 10 seconds

export type TitleRef = { tmdb_id: number; media_type: string }
export type TitleFacts = { poster_path: string | null; release_date: string | null }

const cleanDate = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null

async function fetchFacts(ref: TitleRef, key: string): Promise<TitleFacts> {
  const none = { poster_path: null, release_date: null }
  const path = ref.media_type === 'tv' ? `/tv/${ref.tmdb_id}` : `/movie/${ref.tmdb_id}`
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3${path}?api_key=${encodeURIComponent(key)}&language=en-US`,
      { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) },
    )
    if (!res.ok) return none
    const data = await res.json() as Record<string, unknown>
    return {
      poster_path: typeof data.poster_path === 'string' && data.poster_path ? data.poster_path : null,
      release_date: cleanDate(ref.media_type === 'tv' ? data.first_air_date : data.release_date),
    }
  } catch {
    return none
  }
}

/** Facts by `${media_type}:${tmdb_id}`. Stops asking at the deadline; the rest have none. */
export async function tmdbTitleFacts(refs: TitleRef[], deadline = Infinity): Promise<Map<string, TitleFacts>> {
  const map = new Map<string, TitleFacts>()
  const key = Deno.env.get('TMDB_API_KEY')
  if (!key) return map
  for (let i = 0; i < refs.length; i += BATCH) {
    if (Date.now() > deadline) break
    const batch = refs.slice(i, i + BATCH)
    const facts = await Promise.all(batch.map(ref => fetchFacts(ref, key)))
    batch.forEach((ref, idx) => map.set(`${ref.media_type}:${ref.tmdb_id}`, facts[idx]))
    if (i + BATCH < refs.length) await new Promise(resolve => setTimeout(resolve, DELAY_MS))
  }
  return map
}
