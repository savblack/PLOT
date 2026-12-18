import { localDateStr, dateToLocalStr } from './date.js';
import { getConfig } from './config.js';
import { parseSearchQuery, rankSearchResults, hasStrongTitleMatch, hasTitleMatch, titleNameSplits, personNameMatches, creditsMatchingTitle } from './search.js';

let userRegion = 'US';
export const setTmdbRegion = (region) => { userRegion = region; };
export const getTmdbRegion = () => userRegion;

const ENGLISH_SPEAKING_REGIONS = new Set(['AU', 'CA', 'GB', 'IE', 'NZ', 'US']);

export const KIDS_GENRE_IDS = new Set([10751, 10762]); // Family (movie+tv), Kids (tv)

/**
 * @param {Array<{genre_ids?: number[]}>} items
 * @param {boolean} hideKids
 * @returns {Array<any>}
 */
export function excludeKidsContent(items = [], hideKids) {
  if (!hideKids) return items;
  return items.filter(item => !(item.genre_ids || []).some(id => KIDS_GENRE_IDS.has(id)));
}

/**
 * @param {{original_language?: string, origin_country?: string[]}} item
 * @returns {boolean}
 */
export function isEnglishOriginTitle(item) {
  const isEnglishLanguage = item?.original_language === 'en';
  const isFromEnglishSpeakingMarket = item?.origin_country?.some(country => ENGLISH_SPEAKING_REGIONS.has(country));
  return Boolean(isEnglishLanguage || isFromEnglishSpeakingMarket);
}

/**
 * Gently bias a ranked TMDB result set toward titles made in English-speaking
 * markets, without filtering out international titles or losing TMDB's order
 * within either group. Two preferred titles are surfaced for every one other
 * title while both groups have results.
 *
 * TMDB list responses expose original_language for all media, and origin_country
 * for TV. Movies do not include production countries in these lightweight
 * responses, so original language is the reliable shared signal.
 *
 * @param {Array<{original_language?: string, origin_country?: string[]}>} items
 * @returns {Array<any>}
 */
export function prioritiseEnglishSpeakingTitles(items = []) {
  const preferred = [];
  const other = [];

  for (const item of items) {
    const isEnglishLanguage = item?.original_language === 'en';
    const isFromEnglishSpeakingMarket = item?.origin_country?.some(country => ENGLISH_SPEAKING_REGIONS.has(country));
    (isEnglishLanguage || isFromEnglishSpeakingMarket ? preferred : other).push(item);
  }

  const ranked = [];
  while (preferred.length || other.length) {
    ranked.push(...preferred.splice(0, 2));
    if (other.length) ranked.push(other.shift());
  }
  return ranked;
}

const REGIONAL_RELEASE_TYPE_ORDER = [3, 2, 4, 1, 5, 6];

/**
 * Returns the most relevant recorded release date for the active region.
 * TMDB's top-level movie release_date is the primary date, which can be from
 * another country even when a user has chosen a different region.
 *
 * @param {{results?: Array<{iso_3166_1?: string, release_dates?: Array<{type?: number, release_date?: string}>}>}|undefined|null} releaseDates
 * @param {string} [region]
 * @returns {string|null}
 */
export function regionalMovieReleaseDate(releaseDates, region = userRegion) {
  const dates = releaseDates?.results
    ?.find(entry => entry.iso_3166_1 === region)
    ?.release_dates
    ?.filter(entry => entry.release_date) || [];

  for (const type of REGIONAL_RELEASE_TYPE_ORDER) {
    const match = dates.find(entry => entry.type === type);
    if (match) return match.release_date.slice(0, 10);
  }
  return dates[0]?.release_date?.slice(0, 10) || null;
}

const withRegionalMovieReleaseDate = (movie) => {
  const releaseDate = regionalMovieReleaseDate(movie?.release_dates);
  return releaseDate ? { ...movie, release_date: releaseDate } : movie;
};

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAYS   = [400, 1200]; // ms — 2 retries with backoff
const TMDB_MAX_CONCURRENT_REQUESTS = 8;
// A 403 from the proxy is usually configuration, not transient, but one
// courtesy retry avoids a false alarm on a momentary issue.
const RETRY_403_MAX = 1;
// Even with Retry-After headers asking for more, don't stall the UI.
const MAX_TOTAL_RETRY_MS = 5000;

const sleep = (ms) => new Promise(res => setTimeout(res, ms));

/** ±25 % jitter so retries from multiple clients spread out. */
const jitter = (ms) => Math.round(ms * (0.75 + Math.random() * 0.5));

/** A repeatable 0..1 generator for a string seed (FNV-1a into mulberry32). */
const dayRandom = (seed) => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

let activeTmdbRequests = 0;
const tmdbRequestQueue = [];

const runWithTmdbSlot = (task) => new Promise((resolve, reject) => {
  const run = () => {
    activeTmdbRequests += 1;
    Promise.resolve()
      .then(task)
      .then(resolve, reject)
      .finally(() => {
        activeTmdbRequests -= 1;
        tmdbRequestQueue.shift()?.();
      });
  };
  if (activeTmdbRequests < TMDB_MAX_CONCURRENT_REQUESTS) run();
  else tmdbRequestQueue.push(run);
});

/** Respect a proxy-supplied rate-limit window instead of retrying inside it. */
export function retryDelayFor(response, fallbackMs) {
  if (response?.status !== 429) return fallbackMs;
  const value = response.headers?.get?.('Retry-After');
  if (!value) return fallbackMs;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(fallbackMs, seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(fallbackMs, at - Date.now()) : fallbackMs;
}

/**
 * Low-level proxy fetch that surfaces *why* it failed instead of collapsing
 * everything to null. Callers that need to tell "rate-limited / transient"
 * apart from "this id doesn't exist" use this; the convenience wrappers below
 * keep the historic null-on-anything behaviour.
 *
 * @param {string} endpoint
 * @param {object} [params]
 * @param {object} [opts]
 * @param {number[]} [opts.retryDelays] Backoff schedule in ms (length = retry count).
 * @param {(ms:number)=>Promise<void>} [opts.sleepFn] Test seam for the retry wait.
 * @returns {Promise<{ ok: boolean, data: any, status: number|null, retryable: boolean }>}
 *   ok=true → data is the parsed JSON.
 *   ok=false + retryable=true  → transient (429 / 5xx / network) after exhausting retries.
 *   ok=false + retryable=false → terminal (e.g. 404 not found, bad id, misconfig).
 */
let warnedMisconfiguredProxy = false;
let warnedProxyAuth = false;

const fetchFromTMDBNetwork = async (endpoint, params = {}, { retryDelays = RETRY_DELAYS, sleepFn = sleep, jitterFn = jitter } = {}) => {
  const { tmdbProxyUrl: PROXY_URL } = getConfig();
  const queryParams = new URLSearchParams({
    path: endpoint.replace(/^\//, ''),
    language: 'en-US',
    region: userRegion,
    ...params,
  });

  if (!PROXY_URL) {
    console.error('TMDB Fetch Error: tmdbProxyUrl is not configured');
    return { ok: false, data: null, status: null, retryable: false };
  }

  // tmdbProxyUrl must be the tmdb-proxy Cloudflare Worker, not the Supabase
  // Edge Function it fronts — the Edge Function rejects every request with
  // 403 "Proxy access required" unless it carries a shared-secret header that
  // only the Worker adds. Pointing this straight at the Edge Function breaks
  // every TMDB-backed feature app-wide while looking like empty data, not an
  // error (incident 2026-07-28). Warn loudly, once, instead of failing silently.
  if (!warnedMisconfiguredProxy && /\.supabase\.co\//.test(PROXY_URL)) {
    warnedMisconfiguredProxy = true;
    console.error(
      `TMDB Proxy Misconfigured: tmdbProxyUrl ("${PROXY_URL}") points directly at the ` +
      'Supabase Edge Function. It must be the tmdb-proxy Cloudflare Worker URL instead ' +
      '(see apps/web/workers/tmdb-proxy) — every TMDB request will 403 until this is fixed.'
    );
  }

  const url = `${PROXY_URL}?${queryParams}`;

  // No request headers, on purpose. A cross-origin GET with no custom headers
  // is a CORS "simple request": the browser sends it straight away. Adding
  // Authorization/apikey (as this did until 2026-11-13) made every lookup send
  // an OPTIONS preflight first, and the preflight cache is per URL, so nearly
  // every lookup cost two Worker requests against the Cloudflare account's
  // 100,000-a-day allowance. It also meant even a lookup the browser's HTTP
  // cache could answer still sent the preflight. The Worker calls TMDB with
  // its own key and never read these; its Supabase fallback attaches its own
  // (UPSTREAM_ANON_KEY in apps/web/workers/tmdb-proxy).
  let totalDelayed = 0;

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      const response = await runWithTmdbSlot(() => fetch(url));
      if (!response.ok) {
        const retryable = RETRY_STATUSES.has(response.status);
        const is403 = response.status === 403;
        // 429/5xx: full retry schedule.  403: one courtesy retry, then give up.
        const canRetry = (retryable || (is403 && attempt < RETRY_403_MAX))
          && attempt < retryDelays.length;

        if (canRetry) {
          const baseDelay = retryDelayFor(response, retryDelays[attempt]);
          const delay = jitterFn(baseDelay);
          if (totalDelayed + delay <= MAX_TOTAL_RETRY_MS) {
            totalDelayed += delay;
            await sleepFn(delay);
            continue;
          }
          // Would exceed the delay cap; treat as exhausted.
        }
        // A 401 here is always configuration, never data. The app sends no
        // credentials, so it can only come from the Worker's Supabase fallback
        // (used when the Worker has no TMDB_API_KEY), whose gateway wants a
        // signed key the Worker must attach itself.
        if (response.status === 401 && !warnedProxyAuth) {
          warnedProxyAuth = true;
          console.error(
            `TMDB Proxy Unauthorized: the proxy at ${PROXY_URL} is using its Supabase fallback ` +
            'without a key. Set TMDB_API_KEY on that Worker, or UPSTREAM_ANON_KEY to the ' +
            'publishable key of the project UPSTREAM points at. See ' +
            'apps/web/workers/tmdb-proxy/wrangler.toml.'
          );
        }
        console.error(`TMDB Proxy Error: ${response.status} ${endpoint}`);
        return { ok: false, data: null, status: response.status, retryable };
      }
      return { ok: true, data: await response.json(), status: response.status, retryable: false };
    } catch (error) {
      // Network/abort errors are transient — retry, then report as retryable.
      if (attempt < retryDelays.length) {
        const delay = jitterFn(retryDelays[attempt]);
        if (totalDelayed + delay <= MAX_TOTAL_RETRY_MS) {
          totalDelayed += delay;
          await sleepFn(delay);
          continue;
        }
      }
      console.error('TMDB Fetch Error:', error);
      return { ok: false, data: null, status: null, retryable: true };
    }
  }
  return { ok: false, data: null, status: null, retryable: true };
};

/* ── Coalescing + short-lived cache ────────────────────────────────────────
   One /home load issues ~30 proxy requests inside about a second and a half.
   The Worker allows 100 per 10s per IP (apps/web/workers/tmdb-proxy), so a
   single page view spends a third of the budget and three in quick succession
   exhaust it — and users behind one NAT egress share that bucket. Leaving
   Home and coming back re-issued all thirty, because the view remounts.

   Two layers, both keyed on the resolved URL (which already carries path,
   language, region and params, so regions and pages never collide):

     inFlight — concurrent callers asking for the same URL share one request.
     cache    — successful responses are reused for TTL_MS.

   Only successful responses are cached: a rate-limited or failed read must be
   retryable immediately, not remembered. TMDB is catalogue data and the app's
   own state lives in Supabase, so a few minutes of staleness changes nothing a
   user can act on. Entries are capped and evicted least-recently-used so a
   long session cannot grow this without bound.

   No DOM APIs here — Map and Date.now() only, so mobile gets the same benefit. */
const TMDB_CACHE_TTL_MS = 5 * 60 * 1000;
const TMDB_CACHE_MAX = 200;
const tmdbCache = new Map();
const tmdbInFlight = new Map();

const cacheKey = (endpoint, params) => `${endpoint}|${JSON.stringify(params)}|${userRegion}`;

const cacheRead = (key) => {
  const hit = tmdbCache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > TMDB_CACHE_TTL_MS) {
    tmdbCache.delete(key);
    return undefined;
  }
  // Re-insert so the eviction order below is least-recently-USED, not inserted.
  tmdbCache.delete(key);
  tmdbCache.set(key, hit);
  return hit.value;
};

const cacheWrite = (key, value) => {
  tmdbCache.set(key, { at: Date.now(), value });
  while (tmdbCache.size > TMDB_CACHE_MAX) {
    tmdbCache.delete(tmdbCache.keys().next().value);
  }
};

const fetchFromTMDBResolved = (endpoint, params = {}, options = {}) => {
  const key = cacheKey(endpoint, params);
  const cached = cacheRead(key);
  if (cached) return Promise.resolve(cached);

  const pending = tmdbInFlight.get(key);
  if (pending) return pending;

  const request = fetchFromTMDBNetwork(endpoint, params, options)
    .then((result) => {
      if (result?.ok) cacheWrite(key, result);
      return result;
    })
    .finally(() => { tmdbInFlight.delete(key); });

  tmdbInFlight.set(key, request);
  return request;
};

/** Test hook: drop everything remembered. Not used by app code. */
export const _resetTmdbCache = () => {
  tmdbCache.clear();
  tmdbInFlight.clear();
};

const fetchFromTMDB = async (endpoint, params = {}) => {
  const { data } = await fetchFromTMDBResolved(endpoint, params);
  return data;
};

// Exported so other proxy reads can opt into retryable/terminal disambiguation.
export { fetchFromTMDBResolved };

/**
 * /search/movie and /search/tv omit media_type (the endpoint already implies
 * it), but every consumer downstream branches on it. Put it back.
 */
const withMediaType = (results, mediaType) =>
  (Array.isArray(results) ? results : [])
    .map(result => (mediaType && !result?.media_type ? { ...result, media_type: mediaType } : result));

const dedupeResults = (results) => {
  const seen = new Set();
  return results.filter(result => {
    const key = `${result?.media_type ?? ''}:${result?.id ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Credits requests per search, at most. Each person costs one. */
const MAX_NAME_PEOPLE = 3;

/**
 * "falling kj apa" or "kj apa falling": the titles called something like
 * "falling" that someone called "kj apa" worked on, best match first. Empty
 * when neither end of the query is a person, or that person has no such
 * title, so a query that is simply a title nobody has heard of comes back
 * unchanged.
 *
 * Only runs once the ordinary search has failed to answer the query, so a
 * plain title search still costs one request. When it does run it costs one
 * person search per split (six at most), then one credits request per
 * person (three at most). Failures read as "no person": this is an extra,
 * and must never take the ordinary results down with it.
 *
 * @param {string} title parseSearchQuery().title
 * @param {{ mediaType?: 'movie'|'tv'|null, year?: number|null }} intent
 * @returns {Promise<Record<string, any>[]>}
 */
const searchTitlesByPerson = async (title, intent) => {
  const splits = titleNameSplits(title);
  if (!splits.length) return [];

  const quiet = (promise) => promise.catch(() => null);
  const found = await Promise.all(
    splits.map(split => quiet(fetchFromTMDB('/search/person', { query: split.name }))),
  );

  // Longest name first, so "kj apa" is tried before everyone called "Apa".
  const people = [];
  const seen = new Set();
  splits.forEach((split, index) => {
    for (const person of found[index]?.results ?? []) {
      if (!person?.id || person.adult || seen.has(person.id)) continue;
      if (!personNameMatches(person.name, split.name)) continue;
      seen.add(person.id);
      people.push({ id: person.id, title: split.title });
    }
  });
  const picked = people.slice(0, MAX_NAME_PEOPLE);
  if (!picked.length) return [];

  const credits = await Promise.all(
    picked.map(person => quiet(fetchFromTMDB(`/person/${person.id}/combined_credits`))),
  );
  // Each person's titles are ranked against their own half of the split, and
  // the people stay in the order above.
  return dedupeResults(picked.flatMap((person, index) => rankSearchResults(
    creditsMatchingTitle(credits[index], person.title, { mediaType: intent.mediaType }),
    { ...intent, title: person.title, rawQuery: person.title },
  )));
};

/** titleMatchScore's rungs, best first: exact, exact bar "the", prefix, whole words. */
const TITLE_MATCH_RUNGS = [100, 90, 70, 45];

/**
 * Last resort for a query with no results: drop the words at one end and
 * search for what is left. "falling aj kapa" and "aj kapa falling", with no
 * such person on TMDB, both become "falling". Whichever shortened title TMDB
 * answers best wins (an exact title beats a title that merely contains the
 * words), then the one that keeps the most words. One request per split (six
 * at most), and only ever for a query that would otherwise show an empty list.
 *
 * @param {string} title parseSearchQuery().title
 * @param {{ mediaType?: 'movie'|'tv'|null, year?: number|null }} intent
 * @returns {Promise<Record<string, any>[]>}
 */
const searchTitleWithoutTail = async (title, intent) => {
  // titleNameSplits lists the longest name first; here the longest title goes
  // first. The sort is stable, so dropping the tail still precedes dropping the head.
  const wordCount = (text) => text.split(' ').length;
  const splits = titleNameSplits(title).sort((a, b) => wordCount(b.title) - wordCount(a.title));
  if (!splits.length) return [];

  const endpoint = intent.mediaType ? `/search/${intent.mediaType}` : '/search/multi';
  const found = await Promise.all(splits.map(split =>
    fetchFromTMDB(endpoint, { query: split.title }).catch(() => null)));
  // Titles only: /search/multi also returns people, and a person called "AJ"
  // is not an answer to the title "aj".
  const answers = splits.map((split, index) => ({
    title: split.title,
    results: withMediaType(found[index]?.results, intent.mediaType)
      .filter(result => result?.media_type === 'movie' || result?.media_type === 'tv'),
  }));

  for (const rung of TITLE_MATCH_RUNGS) {
    const best = answers.find(answer => hasTitleMatch(answer.results, answer.title, rung));
    if (best) return rankSearchResults(best.results, { ...intent, title: best.title, rawQuery: best.title });
  }
  return [];
};

export const tmdb = {
  findByTvdbId: (id) => {
    if (!/^[1-9]\d*$/.test(String(id))) throw new Error('Invalid TVDB identifier');
    return fetchFromTMDB(`/find/${id}`, { external_source: 'tvdb_id' });
  },
  findByImdbId: (id) => {
    if (!/^tt\d+$/.test(id)) throw new Error('Invalid IMDb identifier');
    return fetchFromTMDB(`/find/${id}`, { external_source: 'imdb_id' });
  },
  /* ── Search ── */
  search: (query) => fetchFromTMDB('/search/multi', { query }),
  findByExternalId: (externalId) => fetchFromTMDB(`/find/${encodeURIComponent(externalId)}`, {
    external_source: 'imdb_id',
  }),
  searchPeople: (query) => fetchFromTMDB('/search/person', { query }),

  /**
   * Title search for anything a person types into a search box.
   *
   * TMDB matches the query literally, so "7 up tv series" and "dune movie"
   * return nothing or junk. This reads the intent out of the query first
   * (`parseSearchQuery`), sends only the title — to the type-specific endpoint
   * when a type was implied — and re-ranks the response so the title someone
   * actually typed outranks whatever is merely popular.
   *
   * Costs one request in the common case. A second only happens when the first
   * came back with nothing that looks like the query, which is the signal that
   * a stripped qualifier was part of the title all along ("The Truman Show").
   *
   * A query that still has no answer is read once more as a title with a
   * person before or after it ("falling kj apa"): see searchTitlesByPerson. If that finds
   * nobody and the list is empty, searchTitleWithoutTail tries the title alone.
   *
   * Import matching stays on `search` — its queries are already exact titles,
   * and `matchTmdbResult` does its own scoring.
   *
   * @param {string} query Raw, as typed.
   * @param {{ mediaType?: 'movie'|'tv'|null }} [options] An explicit UI filter,
   *   which wins over anything implied by the query text.
   * @returns {Promise<{ results: Record<string, any>[] }>}
   */
  searchTitles: async (query, options = {}) => {
    const parsed = parseSearchQuery(query);
    if (!parsed.rawQuery) return { results: [] };

    const mediaType = options.mediaType || parsed.mediaType;
    const intent = { ...parsed, mediaType };

    let results;
    if (mediaType) {
      const yearParam = mediaType === 'tv' ? 'first_air_date_year' : 'primary_release_year';
      const data = await fetchFromTMDB(`/search/${mediaType}`, {
        query: parsed.title,
        ...(parsed.year ? { [yearParam]: parsed.year } : {}),
      });
      results = withMediaType(data?.results, mediaType);

      // A year that matches nothing is worse than no year at all — the user
      // may simply be a year out. Rank still rewards the year they gave.
      if (parsed.year && results.length === 0) {
        const retry = await fetchFromTMDB(`/search/${mediaType}`, { query: parsed.title });
        results = withMediaType(retry?.results, mediaType);
      }
    } else {
      // /search/multi has no year filter, so the year only informs ranking.
      const data = await fetchFromTMDB('/search/multi', { query: parsed.title });
      results = Array.isArray(data?.results) ? data.results : [];
    }

    // Two ways the first search can come up short, each wanting a different
    // second query. At most one of them runs.
    const rewritten = parsed.title !== parsed.rawQuery;
    const primaryWasRawMulti = !mediaType && !rewritten;
    const fallbackQuery = results.length === 0
      // Nothing at all — widen to /search/multi on our best guess at the title.
      // Also the graceful path when the proxy has yet to allow /search/{movie,tv}.
      ? (primaryWasRawMulti ? null : parsed.title)
      // Hits, but none that look like what was typed: the qualifier we stripped
      // was probably part of the title after all ("The Truman Show").
      : (rewritten && !hasStrongTitleMatch(results, parsed.title) ? parsed.rawQuery : null);

    if (fallbackQuery) {
      const fallback = await fetchFromTMDB('/search/multi', { query: fallbackQuery });
      results = dedupeResults([...results, ...(fallback?.results ?? [])]);
    }

    const ranked = rankSearchResults(results, intent);

    // Still nothing that looks like what was typed: one end may be a person
    // ("falling kj apa"). Their matching titles lead; the rest stay below.
    // "Contains" is enough to count as answered, so a half-typed title
    // ("game of thr") does not set off person searches on every keystroke.
    const answered = hasTitleMatch(results, parsed.title)
      || hasTitleMatch(results, parsed.rawQuery);
    if (answered) return { results: ranked };

    const credited = await searchTitlesByPerson(parsed.title, intent);
    const combined = dedupeResults([...credited, ...ranked]);
    if (combined.length) return { results: combined };

    // Nothing at all, so the name is one TMDB does not have. The title on
    // its own is a better answer than an empty list.
    return { results: await searchTitleWithoutTail(parsed.title, intent) };
  },
  resolveTitle: async (query, mediaType) => {
    const data = await fetchFromTMDB('/search/multi', { query });
    const results = data?.results || [];
    return results.find(result => result.media_type === mediaType) || null;
  },

  /* ── Trending ── */
  // `pageNumbers` is for a caller that keeps going past the first three pages
  // (onboarding's Pick 5 grid, which scrolls on).
  getTrending: async (type = 'all', time = 'day', pageNumbers = [1, 2, 3]) => {
    const pages = await Promise.all(
      pageNumbers.map(page => fetchFromTMDB(`/trending/${type}/${time}`, { page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Details ── */
  getMovieDetails: async (id) => {
    const movie = await fetchFromTMDB(`/movie/${id}`, { append_to_response: 'watch/providers,recommendations,videos,credits,release_dates,external_ids,keywords' });
    return withRegionalMovieReleaseDate(movie);
  },
  getTVDetails: (id) =>
    fetchFromTMDB(`/tv/${id}`, { append_to_response: 'watch/providers,recommendations,videos,aggregate_credits,external_ids,keywords' }),

  /**
   * A TMDB collection (franchise set): `{ id, name, poster_path, parts[] }`.
   * Movie details carry the stub as `belongs_to_collection`; this fetches the
   * full membership. TV has no equivalent endpoint.
   * @param {number|string} id
   */
  getCollection: (id) => fetchFromTMDB(`/collection/${id}`),
  /** Collection (franchise) name search. @param {string} query */
  searchCollections: (query) => fetchFromTMDB('/search/collection', { query }),

  /**
   * Resolve a movie/TV detail record, surfacing transient vs. terminal failure
   * so callers (e.g. the /save deep-link processor) can retry on a rate-limit
   * burst instead of hard-failing on the very first 429.
   *
   * @param {'movie'|'tv'} mediaType
   * @param {number|string} id
   * @returns {Promise<{ ok: boolean, data: any, status: number|null, retryable: boolean }>}
   */
  getDetails: async (mediaType, id) => {
    const path = mediaType === 'tv' ? `/tv/${id}` : `/movie/${id}`;
    const result = await fetchFromTMDBResolved(path, {
      append_to_response: mediaType === 'tv'
        ? 'watch/providers,recommendations,videos,aggregate_credits,external_ids'
        : 'watch/providers,recommendations,videos,credits,release_dates,external_ids',
    });
    return result.ok && mediaType !== 'tv'
      ? { ...result, data: withRegionalMovieReleaseDate(result.data) }
      : result;
  },

  /* ── Reviews (audience-submitted, via TMDB) ── */
  getReviews: (mediaType, id) => fetchFromTMDB(`/${mediaType}/${id}/reviews`),


  /* ── Talent ── */
  getPersonDetails: (id) => fetchFromTMDB(`/person/${id}`),
  getPersonCredits: (id) => fetchFromTMDB(`/person/${id}/combined_credits`),
  personImages: (id) => fetchFromTMDB(`/person/${id}/images`),

  /* English and language-neutral stills. The sheet sorts them.
     These paths and include_image_language have to stay on both tmdb-proxy
     allowlists. A rejected path comes back empty and the sheet says it could
     not load artwork. */
  images: (mediaType, id) => {
    if (mediaType !== 'movie' && mediaType !== 'tv') throw new Error('Invalid media type');
    return fetchFromTMDB(`/${mediaType}/${id}/images`, { include_image_language: 'en,null' });
  },
  seasonImages: (tvId, seasonNumber) =>
    fetchFromTMDB(`/tv/${tvId}/season/${seasonNumber}/images`, { include_image_language: 'en,null' }),

  /* Regional series rating. Movies carry theirs on release_dates. */
  contentRatings: (tvId) => fetchFromTMDB(`/tv/${tvId}/content_ratings`),
  movieCertifications: () => fetchFromTMDB('/certification/movie/list'),
  tvCertifications: () => fetchFromTMDB('/certification/tv/list'),

  /* ── Digital (streaming) release date for a movie, by region ── */
  getDigitalReleaseDate: async (movieId) => {
    const data = await fetchFromTMDB(`/movie/${movieId}/release_dates`);
    const entries = data?.results || [];
    const dates = entries.find(entry => entry.iso_3166_1 === userRegion)?.release_dates || [];
    const digital = dates.find(d => d.type === 4); // 4 = Digital
    return digital?.release_date ? digital.release_date.slice(0, 10) : null;
  },

  /* ── A movie's dates in the user's region, in one request ──
     A movie taken from a grid, a search row or a recommendation carries only
     TMDB's primary release_date, which is the first release anywhere. Saved as
     it is, the Calendar put a film "in theaters today" days before it opened
     in the user's country. `release` is null when TMDB records no date for
     the region; the caller keeps the primary date then. */
  /** @returns {Promise<{ release: string | null, digital: string | null }>} */
  getRegionalMovieDates: async (movieId) => {
    // Asked for as part of the movie itself: the proxy allows /movie/{id} and
    // refuses /movie/{id}/release_dates (403), which is why
    // getDigitalReleaseDate above has never returned a date through it.
    const movie = await fetchFromTMDB(`/movie/${movieId}`, { append_to_response: 'release_dates' });
    const data = movie?.release_dates;
    const dates = (data?.results || []).find(entry => entry.iso_3166_1 === userRegion)?.release_dates || [];
    const digital = dates.find(d => d.type === 4); // 4 = Digital
    return {
      release: regionalMovieReleaseDate(data),
      digital: digital?.release_date ? digital.release_date.slice(0, 10) : null,
    };
  },

  /* ── Season & Episode (new) ── */
  getSeason: (tvId, seasonNumber) =>
    fetchFromTMDB(`/tv/${tvId}/season/${seasonNumber}`),
  getEpisode: (tvId, seasonNumber, episodeNumber) =>
    fetchFromTMDB(`/tv/${tvId}/season/${seasonNumber}/episode/${episodeNumber}`),

  /* ── Recommendations ── */
  getRecommendations: (type, id) => fetchFromTMDB(`/${type}/${id}/recommendations`),

  /* ── Upcoming movies ──
     Deliberately NOT filtered by watch provider. TMDB's provider index is
     present-tense: `with_watch_providers` matches titles streamable *now*, and
     an unreleased title has no provider record yet. Combining it with a future
     date window therefore returns zero for every provider — Netflix included,
     not just the free-to-air channels — which silently emptied the whole
     Upcoming feed for anyone who had picked channels in Settings. Availability
     is resolved per title at render instead. ── */
  getUpcoming: async () => {
    const today = localDateStr();
    const sixMonths = new Date(); sixMonths.setMonth(sixMonths.getMonth() + 6);
    const end = dateToLocalStr(sixMonths);
    // Anniversary re-releases and 4K restorations are recorded as future release
    // dates against decades-old films, so a plain release-date window drags
    // titles like The Prestige into "upcoming". Bounding the *primary* release
    // date keeps them out while still allowing a film that opened elsewhere
    // recently and reaches this region later.
    const twelveMonthsAgo = new Date(); twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);
    const earliestPrimary = dateToLocalStr(twelveMonthsAgo);
    // `region` makes TMDB filter/sort by the release date for that market
    // (theatrical dates vary by country) instead of always the primary
    // (usually US) release date.
    const baseParams = { 'release_date.gte': today, 'release_date.lte': end, 'primary_release_date.gte': earliestPrimary, sort_by: 'popularity.desc', region: userRegion };
    const [theatricalPages, streamingPages] = await Promise.all([
      Promise.all([1, 2, 3, 4, 5].map(page =>
        fetchFromTMDB('/discover/movie', { ...baseParams, 'with_release_type': '2|3', page })
      )),
      Promise.all([1, 2, 3].map(page =>
        fetchFromTMDB('/discover/movie', { ...baseParams, 'with_release_type': '4', page })
      )),
    ]);
    const theatrical = theatricalPages.flatMap(p => p?.results ?? []).map(m => ({ ...m, _cinema: true }));
    const theatricalIds = new Set(theatrical.map(m => m.id));
    const streaming = streamingPages.flatMap(p => p?.results ?? [])
      .filter(m => !theatricalIds.has(m.id))
      .map(m => ({ ...m, _cinema: false }));
    return { results: [...theatrical, ...streaming] };
  },

  /* ── Now playing in cinemas ── */
  getNowPlaying: async () => {
    const pages = await Promise.all(
      [1, 2].map(page => fetchFromTMDB('/movie/now_playing', { page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Now on streaming: movies that left cinemas for rent or buy ──
     Discover queries limited to titles a storefront rents or sells right now.
     `theatrical` is the viewer's region: a cinema release there in the last
     six months that a storefront there carries today. `digital` says which
     of those arrived recently: a digital release in the last 60 days. With
     `region` set, each result's release_date is the date of the release type
     asked for, so the digital list carries the day the title reached
     streaming. The caller keeps the titles that appear in both
     (nowOnStreamingFrom, useDiscover.js); that is what separates a cinema
     release from a straight-to-streaming one.
     TMDB records few digital dates outside the US (Australia returned four
     titles on 2026-11-17 where the US returned forty), and a film usually
     reaches rent or buy in most markets within days of the US. So outside
     the US the US digital list is read as well, for timing only: whether the
     viewer can rent the title is still answered by their own region's
     `theatrical` query.
     TMDB matches a title on any digital date in the window (a later, cheaper
     rental counts) but returns its first one, so a film that reached
     streaming months ago comes back too; those are dropped here by date.
     The primary-date floor keeps out re-releases of old films, as in
     getUpcoming. ── */
  getNowOnStreaming: async () => {
    const today = localDateStr();
    const daysAgo = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return dateToLocalStr(d); };
    const twelveMonthsAgo = new Date(); twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);
    const digitalSince = daysAgo(60);
    const paramsFor = (region) => ({
      'release_date.lte': today,
      'primary_release_date.gte': dateToLocalStr(twelveMonthsAgo),
      watch_region: region,
      with_watch_monetization_types: 'rent|buy',
      sort_by: 'popularity.desc',
      region,
    });
    const digitalRegions = [...new Set([userRegion, 'US'])];
    const [digitalPages, theatricalPages] = await Promise.all([
      Promise.all(digitalRegions.flatMap(region => [1, 2].map(page =>
        fetchFromTMDB('/discover/movie', { ...paramsFor(region), 'release_date.gte': digitalSince, 'with_release_type': '4', page })
      ))),
      Promise.all([1, 2, 3].map(page =>
        fetchFromTMDB('/discover/movie', { ...paramsFor(userRegion), 'release_date.gte': daysAgo(180), 'with_release_type': '2|3', page })
      )),
    ]);
    return {
      // The viewer's region comes first, so its own date wins when both list a title.
      digital: digitalPages.flatMap(p => p?.results ?? [])
        .filter(m => (m.release_date || '') >= digitalSince)
        .sort((x, y) => (y.popularity ?? 0) - (x.popularity ?? 0)),
      theatrical: theatricalPages.flatMap(p => p?.results ?? []),
    };
  },

  /* ── TV on the air ── */
  getTVOnTheAir: async () => {
    const pages = await Promise.all(
      [1, 2, 3].map(page => fetchFromTMDB('/tv/on_the_air', { page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Airing today ── */
  getAiringToday: async () => {
    const pages = await Promise.all(
      [1, 2].map(page => fetchFromTMDB('/tv/airing_today', { page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── "On this day" — a notable film released on today's calendar date in
     a past year. A spread of meaningful anniversary marks keeps this editorial
     rather than a random date lookup. ── */
  getOnThisDay: async ({
    years = [50, 40, 30, 25, 20, 15, 10],
    archiveYears = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    minVotes = 1500,
    random,
  } = {}) => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const dayOfMonth = String(now.getDate()).padStart(2, '0');
    // Seeded by the date, so the fallback film holds for the whole day
    // instead of changing on every reload.
    const pick = random ?? dayRandom(`${now.getFullYear()}-${month}-${dayOfMonth}`);
    const batches = await Promise.all(
      years.map(async (yearsAgo) => {
        const date = `${now.getFullYear() - yearsAgo}-${month}-${dayOfMonth}`;
        const data = await fetchFromTMDB('/discover/movie', {
          'release_date.gte': date,
          'release_date.lte': date,
          with_release_type: '3|2',
          'vote_count.gte': String(minVotes),
          sort_by: 'vote_count.desc',
        });
        return (data?.results ?? []).map(movie => ({
          ...movie,
          media_type: 'movie',
          anniversary_years: yearsAgo,
        }));
      })
    );
    const anniversaryPick = batches.flat().sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))[0];
    if (anniversaryPick) return anniversaryPick;

    // Some calendar dates have no suitably notable release. Fall back to one
    // archival year and choose from its strongest results, so Discover still
    // has a serendipitous but credible film to surface. It was not released
    // on this date, so it carries archive_year rather than anniversary_years
    // and must not be labelled as an anniversary.
    const archiveYearsAgo = archiveYears[Math.floor(pick() * archiveYears.length)];
    if (!archiveYearsAgo) return null;
    const archiveYear = now.getFullYear() - archiveYearsAgo;
    const archive = await fetchFromTMDB('/discover/movie', {
      'release_date.gte': `${archiveYear}-01-01`,
      'release_date.lte': `${archiveYear}-12-31`,
      with_release_type: '3|2',
      'vote_count.gte': String(minVotes),
      sort_by: 'popularity.desc',
    });
    const candidates = archive?.results ?? [];
    if (!candidates.length) return null;
    const movie = candidates[Math.floor(pick() * candidates.length)];
    return { ...movie, media_type: 'movie', archive_year: archiveYear };
  },

  /* ── Upcoming TV ── Unfiltered by provider for the same reason as
     getUpcoming above: TMDB has no provider record for a show that has not
     aired yet. ── */
  getUpcomingTV: async () => {
    const today = localDateStr();
    const sixMonths = new Date(); sixMonths.setMonth(sixMonths.getMonth() + 6);
    const end = dateToLocalStr(sixMonths);
    const pages = await Promise.all(
      [1, 2, 3].map(page =>
        fetchFromTMDB('/discover/tv', {
          'first_air_date.gte': today,
          'first_air_date.lte': end,
          sort_by: 'first_air_date.asc',
          page,
        })
      )
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Releases on one day ── What is out on `date` (YYYY-MM-DD): movies by their
     release date in the viewer's region (cinema, digital and physical), shows that
     have an episode airing that day. Unfiltered by provider for the same reason as
     getUpcoming. Backs the Home calendar's "Add a release" card. ── */
  getReleasesOnDate: async (date) => {
    const [movies, shows] = await Promise.all([
      fetchFromTMDB('/discover/movie', {
        'release_date.gte': date, 'release_date.lte': date,
        with_release_type: '2|3|4', sort_by: 'popularity.desc', region: userRegion,
      }),
      fetchFromTMDB('/discover/tv', { 'air_date.gte': date, 'air_date.lte': date, sort_by: 'popularity.desc' }),
    ]);
    return { movies: movies?.results ?? [], shows: shows?.results ?? [] };
  },

  /* ── Watch providers ── */
  getWatchProviders: (id, type) =>
    fetchFromTMDB(`/${type}/${id}/watch/providers`),
  // TMDB's region provider list occasionally contains duplicate provider_ids
  // (e.g. Stan / Curiosity Stream have collided in some regions) — a
  // duplicate id breaks id-keyed selection state and list keys downstream,
  // so two entries would toggle together. Dedupe, keeping the first.
  getWatchProvidersForRegion: async (type, region) => {
    const data = await fetchFromTMDB(`/watch/providers/${type}`, { watch_region: region });
    if (!data?.results) return data;
    const seen = new Set();
    const results = data.results.filter(p => {
      if (seen.has(p.provider_id)) return false;
      seen.add(p.provider_id);
      return true;
    });
    return { ...data, results };
  },

  /* ── Channel providers only (free / ad-supported, not subscription streaming) ── */
  getChannelProviders: async (region) => {
    // Step 1: discover TV shows available via free or ad-supported monetization
    const [freeRes, adsRes] = await Promise.all([
      fetchFromTMDB('/discover/tv', {
        watch_region: region,
        with_watch_monetization_types: 'free',
        sort_by: 'popularity.desc',
        page: 1,
      }),
      fetchFromTMDB('/discover/tv', {
        watch_region: region,
        with_watch_monetization_types: 'ads',
        sort_by: 'popularity.desc',
        page: 1,
      }),
    ]);

    const showIds = [...new Set([
      ...(freeRes?.results || []).slice(0, 6).map(s => s.id),
      ...(adsRes?.results  || []).slice(0, 6).map(s => s.id),
    ])];

    if (!showIds.length) return [];

    // Step 2: fetch watch provider data for those shows and collect free/ads provider IDs
    const providerResults = await Promise.all(
      showIds.map(id => fetchFromTMDB(`/tv/${id}/watch/providers`))
    );

    const freeProviderIds = new Set();
    providerResults.forEach(res => {
      const regionData = res?.results?.[region];
      (regionData?.free || []).forEach(p => freeProviderIds.add(p.provider_id));
      (regionData?.ads  || []).forEach(p => freeProviderIds.add(p.provider_id));
    });

    if (!freeProviderIds.size) return [];

    // Step 3: get the full provider list and keep only the free/ads ones
    const allProviders = await fetchFromTMDB('/watch/providers/tv', { watch_region: region });
    const candidates = (allProviders?.results || [])
      .filter(p => freeProviderIds.has(p.provider_id))
      .sort((a, b) => a.display_priority - b.display_priority);

    // Step 4: drop the subscription storefronts that step 2 lets in. TMDB files
    // a title under a provider's `free` or `ads` bucket for reasons that have
    // nothing to do with that provider being a broadcast channel — a free pilot
    // episode, a storefront promo — so Apple TV arrives here off the back of
    // Silo and Ted Lasso, and Amazon Prime Video off The Rookie. Sampling
    // titles can't tell the two apart; the provider's own catalogue can. Ask
    // each candidate whether it is *predominantly* free/ad-supported in this
    // region. A broadcaster's free catalogue outweighs its flatrate one (AU,
    // ABC iview: 611 free/ads vs 265 flatrate); a subscription service's does
    // not, and not narrowly (Apple TV: 5 vs 220; Prime Video: 1082 vs 3217).
    // This is deliberately a measurement rather than a deny-list of provider
    // ids: it needs no upkeep as providers and regions change, and it keeps
    // genuine ad-supported tiers such as "Amazon Prime Video Free with Ads".
    const catalogueSize = async (providerId, monetizationTypes) => {
      const data = await fetchFromTMDB('/discover/tv', {
        watch_region: region,
        with_watch_providers: providerId,
        with_watch_monetization_types: monetizationTypes,
      });
      return data?.total_results ?? 0;
    };
    const predominantlyFree = await Promise.all(candidates.map(async (p) => {
      const [free, flatrate] = await Promise.all([
        catalogueSize(p.provider_id, 'free|ads'),
        catalogueSize(p.provider_id, 'flatrate'),
      ]);
      // Both zero means the two probes answered nothing (a failed or rate-
      // limited request), not that the provider is empty. Keep the candidate
      // rather than let a transient failure blank out the picker.
      if (!free && !flatrate) return true;
      return free > flatrate;
    }));

    return candidates.filter((_, i) => predominantlyFree[i]);
  },

  /* ── Discover by provider ──
     TV popularity is dominated by daily/long-running programming (news, talk,
     soaps, reality), so for TV we exclude those genres and raise the vote floor
     to keep each platform's list to actual notable shows. Movies don't need it. */
  discoverByProviders: (type, providerIds, region, extra = {}) =>
    fetchFromTMDB(`/discover/${type}`, {
      watch_region: region || userRegion,
      with_watch_providers: Array.isArray(providerIds) ? providerIds.join('|') : providerIds,
      with_watch_monetization_types: 'flatrate',
      sort_by: 'popularity.desc',
      'vote_count.gte': type === 'tv' ? 50 : 20,
      ...(type === 'tv' ? { without_genres: '10763,10767,10764,10766,10762' } : {}),
      ...extra,
    }),

  /* ── Discover by date window + providers ── */
  discoverNewByProviders: (type, providerIds, daysAgo = 14) => {
    const end = localDateStr();
    const startStr = localDateStr(-daysAgo);
    const dateKey = type === 'movie' ? 'primary_release_date' : 'first_air_date';
    return fetchFromTMDB(`/discover/${type}`, {
      watch_region: userRegion,
      with_watch_providers: Array.isArray(providerIds) ? providerIds.join('|') : providerIds,
      with_watch_monetization_types: 'flatrate',
      [`${dateKey}.gte`]: startStr,
      [`${dateKey}.lte`]: end,
      sort_by: 'popularity.desc',
    });
  },

  /* ── Streaming now ── */
  getStreamingMovies: async () => {
    const pages = await Promise.all(
      [1, 2, 3].map(page =>
        fetchFromTMDB('/discover/movie', {
          watch_region: userRegion,
          with_watch_monetization_types: 'flatrate',
          sort_by: 'popularity.desc',
          'vote_count.gte': 50,
          page,
        })
      )
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },
  getStreamingTV: async () => {
    const pages = await Promise.all(
      [1, 2, 3].map(page =>
        fetchFromTMDB('/discover/tv', {
          watch_region: userRegion,
          with_watch_monetization_types: 'flatrate',
          sort_by: 'popularity.desc',
          'vote_count.gte': 50,
          page,
        })
      )
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Recently released (past N days, optionally filtered to specific providers) ── */
  getRecentReleases: async (days = 14, providerIds = [], monetizationTypes = 'flatrate') => {
    const endStr   = localDateStr();
    const startStr = localDateStr(-days);
    const providerParams = providerIds.length
      ? { watch_region: userRegion, with_watch_providers: providerIds.join('|'), with_watch_monetization_types: monetizationTypes }
      : {};
    const movieBase = { 'release_date.gte': startStr, 'release_date.lte': endStr, sort_by: 'popularity.desc', ...providerParams };
    const [tvRes, theatricalRes, streamingRes] = await Promise.all([
      fetchFromTMDB('/discover/tv', {
        'first_air_date.gte': startStr,
        'first_air_date.lte': endStr,
        sort_by: 'popularity.desc',
        'vote_count.gte': 3,
        ...providerParams,
      }),
      fetchFromTMDB('/discover/movie', { ...movieBase, 'with_release_type': '2|3' }),
      fetchFromTMDB('/discover/movie', { ...movieBase, 'with_release_type': '4' }),
    ]);
    const theatrical = (theatricalRes?.results || []).map(m => ({ ...m, media_type: 'movie', _cinema: true }));
    const theatricalIds = new Set(theatrical.map(m => m.id));
    const streaming = (streamingRes?.results || [])
      .filter(m => !theatricalIds.has(m.id))
      .map(m => ({ ...m, media_type: 'movie', _cinema: false }));
    return {
      tv:     (tvRes?.results || []).map(s => ({ ...s, media_type: 'tv' })),
      movies: [...theatrical, ...streaming],
    };
  },

  /* ── Browse / discover ── */
  discoverBrowse: (type, { sortBy = 'popularity.desc', genreId, minRating } = {}) => {
    const params = { sort_by: sortBy, 'vote_count.gte': 100 };
    if (genreId)    params.with_genres = genreId;
    if (minRating)  params['vote_average.gte'] = minRating;
    return fetchFromTMDB(`/discover/${type}`, params);
  },

  /* ── Raw movie / TV discover ──
     For callers that build their own filter set (the Tonight picker). Params
     are TMDB /discover/{movie,tv} query keys, passed through as-is. */
  discoverMovies: (params = {}) => fetchFromTMDB('/discover/movie', params),
  discoverTV: (params = {}) => fetchFromTMDB('/discover/tv', params),
  /** Keywords by name, e.g. "horror" → { results: [{ id, name }] }. */
  searchKeyword: (query) => fetchFromTMDB('/search/keyword', { query }),

  /* ── Newest released titles in a genre ── */
  discoverNewestByGenre: async (type, genreId) => {
    if (!genreId) return Promise.resolve(null);
    const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    const params = {
      with_genres: genreId,
      sort_by: `${dateField}.desc`,
      [`${dateField}.lte`]: localDateStr(),
      'vote_count.gte': 1,
    };
    const pages = await Promise.all(
      [1, 2, 3].map(page => fetchFromTMDB(`/discover/${type}`, { ...params, page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  /* ── Newest released titles by keyword — for genres TMDB has no TV/movie
     category for (e.g. TV has no "Horror" or "Thriller" genre, but titles are
     still tagged with the matching keyword) ── */
  discoverNewestByKeyword: async (type, keywordId) => {
    if (!keywordId) return Promise.resolve(null);
    const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    const params = {
      with_keywords: keywordId,
      sort_by: `${dateField}.desc`,
      [`${dateField}.lte`]: localDateStr(),
      'vote_count.gte': 1,
    };
    const pages = await Promise.all(
      [1, 2, 3].map(page => fetchFromTMDB(`/discover/${type}`, { ...params, page }))
    );
    return { results: pages.flatMap(p => p?.results ?? []) };
  },

  getTopRated: (type) => fetchFromTMDB(`/${type}/top_rated`),

  /* ── Movie + TV genre catalogs ── */
  getGenreCatalog: async () => {
    const [movieRes, tvRes] = await Promise.all([
      fetchFromTMDB('/genre/movie/list'),
      fetchFromTMDB('/genre/tv/list'),
    ]);
    return { movie: movieRes?.genres || [], tv: tvRes?.genres || [] };
  },

  /* ── Combined genre list (movie + TV, deduplicated) ── */
  getGenres: async () => {
    const { movie, tv } = await tmdb.getGenreCatalog();
    const all = new Map();
    [...movie, ...tv].forEach(g => all.set(g.id, g));
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
  },
};
