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

export type SeasonEpisode = { episode_number: number; season_number?: number; air_date?: string; name?: string };
export type SeasonResult =
  | { ok: true; episodes: SeasonEpisode[] }
  // TMDB could not be read (rate limited twice, 5xx, bad key, timeout, network).
  | { ok: false };

/**
 * The few fields of a show's TMDB details the calendar rules read: which
 * season airs next, how long the seasons in between are, and the network.
 * The rest of the payload is dropped so a cached show stays small.
 */
export type ShowDetails = {
  next_episode_to_air: { season_number?: number } | null;
  last_episode_to_air: { season_number?: number } | null;
  number_of_seasons?: number;
  seasons: Array<{ season_number?: number; episode_count?: number }>;
  networks: Array<{ name?: string }>;
};
export type ShowResult =
  // `show` is null when TMDB no longer has the show.
  | { ok: true; show: ShowDetails | null }
  | { ok: false };

const TMDB_BASE = 'https://api.themoviedb.org/3';

type Answer<T> = { ok: true; value: T } | { ok: false };
type CacheEntry<T> = { at: number; value: Promise<Answer<T>>; settled?: Answer<T> };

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
 * Per-isolate cache of TMDB payloads keyed by path. Calendar clients poll a
 * feed about hourly and a feed is up to 500 shows; episode air dates change
 * rarely, so six hours is plenty. In-flight fetches are shared, so overlapping
 * feeds (or one feed listing a show twice) make one request.
 *
 * Only an answer is cached: a 200, or a 4xx that says the thing does not
 * exist (`missing`). A failure is never cached. If an older answer for the
 * same path is still held, the failure returns that instead (stale beats
 * missing) and the next request tries TMDB again.
 */
function createTmdbCache<T>(options: SeasonFetcherOptions, parse: (data: unknown) => T, missing: T) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const ttlMs = options.ttlMs ?? 6 * 60 * 60 * 1000;
  const maxEntries = options.maxEntries ?? 2000;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRetryWaitMs = options.maxRetryWaitMs ?? 3000;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const cache = new Map<string, CacheEntry<T>>();

  async function load(tmdbKey: string, path: string): Promise<Answer<T>> {
    const url = `${TMDB_BASE}${path}?api_key=${tmdbKey}&language=en-US`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return { ok: true, value: parse(await res.json()) };
      await res.body?.cancel();
      if (res.status === 429 && attempt === 0) {
        await sleep(retryWaitMs(res.headers.get('retry-after'), maxRetryWaitMs));
        continue;
      }
      // TMDB removed the show, or the stored season number never existed.
      // That is an answer, and it will not change in an hour.
      if (res.status === 404 || res.status === 400 || res.status === 422) return { ok: true, value: missing };
      return { ok: false };
    }
    return { ok: false };
  }

  return function read(tmdbKey: string, path: string): Promise<Answer<T>> {
    const hit = cache.get(path);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const stale = hit?.settled;
    const entry: CacheEntry<T> = { at: now(), value: Promise.resolve({ ok: false } as Answer<T>) };
    entry.value = load(tmdbKey, path)
      .catch((): Answer<T> => ({ ok: false })) // network failure or timeout
      .then((result) => {
        if (result.ok) {
          entry.settled = result;
          return result;
        }
        // Never cache a failure. Put the older answer back, already expired,
        // so it is served now and the next request tries TMDB again.
        if (cache.get(path) === entry) {
          if (stale) cache.set(path, { at: 0, value: Promise.resolve(stale), settled: stale });
          else cache.delete(path);
        }
        return stale ?? result;
      });
    if (!hit && cache.size >= maxEntries) cache.delete(cache.keys().next().value!);
    cache.set(path, entry);
    return entry.value;
  };
}

/** Cached season lookups: (show, season) to its episodes. See createTmdbCache. */
export function createSeasonFetcher(options: SeasonFetcherOptions = {}) {
  const read = createTmdbCache<SeasonEpisode[]>(
    options,
    (data) => {
      const episodes = (data as { episodes?: SeasonEpisode[] } | null)?.episodes;
      return Array.isArray(episodes) ? episodes : [];
    },
    [],
  );
  return async function fetchSeason(tmdbKey: string, tmdbId: number, season: number): Promise<SeasonResult> {
    const answer = await read(tmdbKey, `/tv/${tmdbId}/season/${season}`);
    return answer.ok ? { ok: true, episodes: answer.value } : { ok: false };
  };
}

/** Keep only what the calendar rules read from a show's details. */
export function slimShow(data: unknown): ShowDetails {
  const raw = (data ?? {}) as Record<string, unknown>;
  const season = (value: unknown) => {
    const number = (value as { season_number?: unknown } | null)?.season_number;
    return value && typeof number === 'number' ? { season_number: number } : null;
  };
  const list = (value: unknown) => (Array.isArray(value) ? value as Array<Record<string, unknown>> : []);
  return {
    next_episode_to_air: season(raw.next_episode_to_air),
    last_episode_to_air: season(raw.last_episode_to_air),
    number_of_seasons: typeof raw.number_of_seasons === 'number' ? raw.number_of_seasons : undefined,
    seasons: list(raw.seasons).map((s) => ({
      season_number: typeof s.season_number === 'number' ? s.season_number : undefined,
      episode_count: typeof s.episode_count === 'number' ? s.episode_count : undefined,
    })),
    networks: list(raw.networks).slice(0, 1).map((n) => ({ name: typeof n.name === 'string' ? n.name : undefined })),
  };
}

/** Cached show lookups, for which season airs next. See createTmdbCache. */
export function createShowFetcher(options: SeasonFetcherOptions = {}) {
  const read = createTmdbCache<ShowDetails | null>(options, slimShow, null);
  return async function fetchShow(tmdbKey: string, tmdbId: number): Promise<ShowResult> {
    const answer = await read(tmdbKey, `/tv/${tmdbId}`);
    return answer.ok ? { ok: true, show: answer.value } : { ok: false };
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
