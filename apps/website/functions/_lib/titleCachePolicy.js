// Cache tiers for title pages: how long each kind of data may be reused, and why.
//
// One table, read by the code (title.js) and by the tests, so the numbers in a
// PR description cannot drift from what runs. A title page is built from
// several sources that go stale at very different speeds; caching them all for
// one TTL would either hold where-to-watch for a month or hit the database for
// data that changes once a week.
//
// Where each tier lives:
//   html     Cloudflare Cache API, the finished page (title.js, per data centre)
//   others   Cloudflare Cache API, JSON entries under a private key
//            (sharedCache.js, per data centre). Unlike an edge-function isolate
//            (minutes) these entries persist for their whole TTL, no binding
//            or dashboard setup, and no per-day write cap (Workers KV on the
//            free plan allows 1,000 writes a day, which a crawl of thousands of
//            titles would exhaust).
//
// Manual refresh: bump TITLE_CACHE_VERSION in title.js. It is part of every key
// below, so one merged line makes every tier miss, in every data centre.

export const MINUTE = 60;
export const HOUR = 3600;
export const DAY = 86400;

/**
 * fresh: seconds an entry is served as current. stale: further seconds it may
 * be served at once while a fresh copy loads behind it (so a reader never waits
 * on the refresh, and a database or TMDB outage is absorbed). A key's fresh
 * time is shifted by up to 10% (sharedCache.js) so a cold start does not make
 * every entry expire together.
 */
export const TIERS = {
  meta: {
    fresh: 30 * DAY, stale: 7 * DAY, source: 'TMDB (no database)',
    data: 'title, synopsis, cast and crew, poster and backdrop, genres, runtime, release year and dates, trailers, network, ratings',
    reason: 'Stable once a title has been released (a film more than 120 days out, a show that has ended or been cancelled). Changes are corrections, not news.',
  },
  metaOpen: {
    fresh: DAY, stale: DAY, source: 'TMDB (no database)',
    data: 'the same record for a title still in production, newly released, or a show still airing',
    reason: 'Release status, season and episode counts, last air date and cast move while a title is open, so it is refreshed daily, as before.',
  },
  keep: {
    fresh: 7 * DAY, stale: DAY, source: 'database: title_indexable_titles (one paged read)',
    data: 'the keep-list: which titles are indexable',
    reason: 'Rebuilt by a job, not per visit. A title added or dropped shows up within a week. A stale list never answers "not on the list" (it answers unknown), so no noindex page is cached on old data.',
  },
  content: {
    fresh: 7 * DAY, stale: 2 * DAY, source: 'database: marketing_posts, list_items, editor summaries',
    data: 'editor summary, Plot articles and bylines, similar titles and their genre candidates',
    reason: 'Editorial and slow-moving. The weekly refresh is the one batched read per title. A failed or unknown read is never stored.',
  },
  contentPartial: {
    fresh: HOUR, stale: HOUR, source: 'the same reads, when the function reports an article or similar-titles read failed',
    data: 'Plot content whose articles or similar titles may be empty only because the read behind them failed',
    reason: 'Stored so a struggling database is not asked again on every visit, but for an hour, not a week: an empty block from a failed read must not stand in for "none". Gone before the next daily page rebuild, which reads it again.',
  },
  recommendations: {
    fresh: 7 * DAY, stale: DAY, source: 'TMDB (no database)',
    data: 'TMDB "more like this" recommendations',
    reason: 'Ranked by TMDB and drifts slowly, but it is a ranking, so it gets the weekly refresh rather than the 30-day one.',
  },
  seed: {
    fresh: 7 * DAY, stale: 0, source: 'marker only',
    data: 'whether this title was sent through the Supabase renderer (which records it for the sitemap)',
    reason: 'The database ignores a row it has seen in the last 7 days, so asking more often is wasted work.',
  },
  html: {
    fresh: DAY, stale: DAY, source: 'the page built from all of the above plus live availability',
    data: 'the finished page, per title and region',
    reason: 'Where to watch changes daily. The page is rebuilt at most once a day from cached parts plus fresh availability; a page older than that is shown to one reader while it rebuilds, never for more than a day beyond.',
  },
  live: {
    fresh: 0, stale: 0, source: 'TMDB through its Worker (cached there for 6 hours)',
    data: 'where to watch (streaming, rent, buy), and the keywords that feed the adult rule',
    reason: 'Streaming availability changes daily, and keywords are an input to the adult rule. Fetched on every page rebuild, so it is never older than the page cache.',
  },
  never: {
    fresh: 0, stale: 0, source: 'the browser',
    data: 'anything user-specific: signed-in state, watchlist and history buttons',
    reason: 'Never in a shared cache. The page is the same for everyone in a region; user state is drawn in the browser (title-page.js).',
  },
};

/**
 * Whether a TMDB title record is stable enough for the 30-day tier.
 * @param {'movie' | 'tv'} type
 * @param {{ status?: string, release_date?: string }} data
 * @param {number} nowMs
 */
export function isSettled(type, data, nowMs) {
  if (type === 'tv') return data?.status === 'Ended' || data?.status === 'Canceled';
  const released = Date.parse(data?.release_date || '');
  return data?.status === 'Released' && Number.isFinite(released) && nowMs - released > 120 * DAY * 1000;
}
