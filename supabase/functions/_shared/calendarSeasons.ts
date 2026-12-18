// Season lookups for calendar-feed, and the decision about when a feed is too
// incomplete to serve. Kept apart from the handler so both can be tested.
//
// Why this is careful: a calendar app replaces its whole copy of a subscribed
// feed with whatever the URL returns. An episode missing from one response is
// an event deleted from someone's calendar. So a season we could not read is
// never recorded as "no episodes", and a feed with too many unread seasons is
// answered 503, which makes the calendar app keep its last good copy.
// 2026-12-14 audit finding: a TMDB 429 used to be cached as "no episodes" for
// six hours.

export type SeasonEpisode = { episode_number: number; air_date?: string; name?: string };
export type SeasonResult =
  | { ok: true; episodes: SeasonEpisode[] }
  // TMDB could not be read (rate limited twice, 5xx, bad key, timeout, network).
  | { ok: false };

const TMDB_BASE = 'https://api.themoviedb.org/3';

type CacheEntry = { at: number; value: Promise<SeasonResult>; settled?: SeasonResult };

export type SeasonFetcherOptions = {
  fetchImpl?: typeof fetch;
  ttlMs?: number;
  maxEntries?: number;
  timeoutMs?: number;
  /** Longest wait before the single retry of a 429. */
  maxRetryWaitMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

/** How long to wait before retrying a 429: its Retry-After in seconds, bounded. */
export function retryWaitMs(retryAfter: string | null, maxMs: number): number {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds < 0) return Math.min(1000, maxMs);
  return Math.min(seconds * 1000, maxMs);
}

/**
 * Per-isolate cache of TMDB season payloads keyed by (show, season). Calendar
 * clients poll a feed about hourly and a feed is up to 500 shows; episode air
 * dates change rarely, so six hours is plenty. In-flight fetches are shared,
 * so overlapping feeds (or one feed listing a show twice) make one request.
 *
 * Only an answer is cached: a 200, or a 4xx that says the season does not
 * exist. A failure is never cached. If an older answer for the same season is
 * still held, the failure returns that instead (stale beats missing) and the
 * next request tries TMDB again.
 */
export function createSeasonFetcher(options: SeasonFetcherOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const ttlMs = options.ttlMs ?? 6 * 60 * 60 * 1000;
  const maxEntries = options.maxEntries ?? 2000;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetryWaitMs = options.maxRetryWaitMs ?? 3000;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const cache = new Map<string, CacheEntry>();

  async function load(tmdbKey: string, tmdbId: number, season: number): Promise<SeasonResult> {
    const url = `${TMDB_BASE}/tv/${tmdbId}/season/${season}?api_key=${tmdbKey}&language=en-US`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) {
        const data = await res.json() as { episodes?: SeasonEpisode[] };
        return { ok: true, episodes: Array.isArray(data?.episodes) ? data.episodes : [] };
      }
      await res.body?.cancel();
      if (res.status === 429 && attempt === 0) {
        await sleep(retryWaitMs(res.headers.get('retry-after'), maxRetryWaitMs));
        continue;
      }
      // TMDB removed the show, or the stored season number never existed.
      // That is an answer ("no episodes"), and it will not change in an hour.
      if (res.status === 404 || res.status === 400 || res.status === 422) return { ok: true, episodes: [] };
      return { ok: false };
    }
    return { ok: false };
  }

  return function fetchSeason(tmdbKey: string, tmdbId: number, season: number): Promise<SeasonResult> {
    const key = `${tmdbId}:${season}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const stale = hit?.settled;
    const entry: CacheEntry = { at: now(), value: Promise.resolve({ ok: false } as SeasonResult) };
    entry.value = load(tmdbKey, tmdbId, season)
      .catch((): SeasonResult => ({ ok: false })) // network failure or timeout
      .then((result) => {
        if (result.ok) {
          entry.settled = result;
          return result;
        }
        // Never cache a failure. Put the older answer back, already expired,
        // so it is served now and the next request tries TMDB again.
        if (cache.get(key) === entry) {
          if (stale) cache.set(key, { at: 0, value: Promise.resolve(stale), settled: stale });
          else cache.delete(key);
        }
        return stale ?? result;
      });
    if (!hit && cache.size >= maxEntries) cache.delete(cache.keys().next().value!);
    cache.set(key, entry);
    return entry.value;
  };
}

/** Run `mapper` over `items` with at most `limit` running at once. Results keep their order. */
export async function mapLimit<T, R>(items: T[], limit: number, mapper: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Whether to answer 503 instead of a feed, given how many of the shows'
 * seasons could not be read.
 *
 * One in ten or more. Up to ten shows, that is any failure: each show is a
 * large part of a small calendar and a retry in a few minutes costs nothing.
 * Above that, a single show TMDB keeps failing on must not freeze a 300-show
 * calendar for good, so a few misses are served (those shows' episodes come
 * back on the next successful poll), while an outage or a rate-limit storm,
 * which fails many at once, keeps the subscriber's last good copy.
 */
export function feedTooIncomplete(total: number, failed: number): boolean {
  return failed > 0 && failed * 10 >= total;
}
