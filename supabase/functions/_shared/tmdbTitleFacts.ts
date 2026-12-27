// What a watchlist row needs from TMDB (poster, release date, genres) for a
// title an account sync adds by number.
//
// The map this returns holds only titles TMDB answered for. A title missing
// from it was not reached before the deadline, or the lookup failed: the
// caller leaves that title for a later sync instead of saving a row with no
// release date, which the daily release-alert job would then ask TMDB about
// every day (movieReleaseAlerts.js treats a missing date as "check it").
// A title TMDB does not have (404) is present with `known: false`.
//
// Nothing is thrown or logged: a fetch error can quote the request URL, and
// the URL carries the API key.
//
// trakt-sync has its own copy of the poster half (fetchTmdbPoster,
// buildPosterMap). Kept separate here so adding Simkl's watchlist did not
// redeploy Trakt's sync; fold them together the next time trakt-sync changes.

const TMDB_TIMEOUT_MS = 4000
const BATCH = 5
const DELAY_MS = 250 // about 20 requests a second at most

export type TitleRef = { tmdb_id: number; media_type: string }
export type TitleFacts = { known: boolean; title: string | null; poster_path: string | null; release_date: string | null; genre_ids: number[] }

const cleanDate = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null

async function fetchFacts(ref: TitleRef, key: string): Promise<TitleFacts | null> {
  const path = ref.media_type === 'tv' ? `/tv/${ref.tmdb_id}` : `/movie/${ref.tmdb_id}`
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3${path}?api_key=${encodeURIComponent(key)}&language=en-US`,
      { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) },
    )
    if (res.status === 404) return { known: false, title: null, poster_path: null, release_date: null, genre_ids: [] }
    if (!res.ok) return null
    const data = await res.json() as Record<string, unknown>
    const genres = Array.isArray(data.genres) ? data.genres as Array<{ id?: unknown }> : []
    return {
      known: true,
      // English (the request asks for en-US): `title` on a film, `name` on a series.
      title: [data.title, data.name].find(value => typeof value === 'string' && value.trim()) as string | undefined ?? null,
      poster_path: typeof data.poster_path === 'string' && data.poster_path ? data.poster_path : null,
      release_date: cleanDate(ref.media_type === 'tv' ? data.first_air_date : data.release_date),
      genre_ids: genres.map(genre => Number(genre?.id)).filter(id => Number.isInteger(id) && id > 0),
    }
  } catch {
    return null
  }
}

/** Facts by `${media_type}:${tmdb_id}`, for the titles TMDB answered for. Stops asking at the deadline. */
export async function tmdbTitleFacts(refs: TitleRef[], deadline = Infinity): Promise<Map<string, TitleFacts>> {
  const map = new Map<string, TitleFacts>()
  const key = Deno.env.get('TMDB_API_KEY')
  if (!key) return map
  for (let i = 0; i < refs.length; i += BATCH) {
    if (Date.now() > deadline) break
    const batch = refs.slice(i, i + BATCH)
    const facts = await Promise.all(batch.map(ref => fetchFacts(ref, key)))
    batch.forEach((ref, idx) => { const fact = facts[idx]; if (fact) map.set(`${ref.media_type}:${ref.tmdb_id}`, fact) })
    if (i + BATCH < refs.length) await new Promise(resolve => setTimeout(resolve, DELAY_MS))
  }
  return map
}
