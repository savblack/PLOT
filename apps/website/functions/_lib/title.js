// /movie/<slug> and /tv/<slug> — render through the TMDB Worker.
// Port of apps/website/api/title.mjs. Region-aware "where to watch": the Vercel
// edge geo header (x-vercel-ip-country) becomes Cloudflare's request.cf.country,
// forwarded as ?r=<country>; the function defaults to US when absent.
import { SUPABASE_FN, AUTH_HEADERS, titlePageHeaders, htmlError } from './proxy.js';
import { cacheable, keep, lastGood, lookup, tagged } from './edgeCache.js';
import { FOOTER_HTML } from './footer.generated.js';
import { renderTitlePage, ADULT_RULES_VERSION } from './titleRenderer.generated.js';
import { readThrough, tierKey, peek, put } from './sharedCache.js';
import { TIERS, isSettled } from './titleCachePolicy.js';
import { ageSeconds, durableFrom, readDurable, refreshDurable, servedDurable } from './durableStore.js';
import { admitVisitor, takeDbToken } from './loadGuard.js';

// Bumped 2026-12-13 when the SEO recovery stack (keep-list, US default region,
// kept-page Plot content, editor summaries) was rebuilt on top of the
// data-driven adult rule. Above every version those branches used (9 to 11).
// Bumped 2026-12-13 again for the Watch on links and sign-up links in Where to watch.
export const TITLE_CACHE_VERSION = 13;

// Known search engine crawlers. Crawlers always see the canonical US page so
// Google indexes one consistent version per title regardless of which data
// centre or geo the crawl originates from.
const CRAWLER_UA = /googlebot|google-inspectiontool|bingbot|slurp|duckduckbot|baiduspider|yandexbot/i;
export function isCrawler(request) {
  return CRAWLER_UA.test(request.headers.get('user-agent') || '');
}

export { cacheable };

const UPSTREAM = `${SUPABASE_FN}/title-page`;
const TMDB_WORKER = 'https://tmdb-proxy.sav-black.workers.dev/';
const FALLBACK = '<!doctype html><meta charset="utf-8">'
  + '<title>Plot</title>'
  + '<p style="font-family:sans-serif;padding:40px">This page is briefly unavailable. Please try again in a moment.</p>';

// When a render fails (the 502 fallback, or a thrown error), serve the last
// good copy of the page instead, if one was stored in the last 30 days. Pages
// are held in the Cache API that long for this; freshness is unchanged. Added
// after the 15 Dec 2026 database outage. The Cache API is per data centre and
// may evict sooner, so this is best effort.
export const STALE_ERROR_SECONDS = 30 * 24 * 60 * 60;
// One attempt at the Supabase renderer. A hung database made each call wait
// until the function itself timed out; 8 s is an estimate above a normal cold
// render (about 4 s) and is worth tuning against real timings.
const UPSTREAM_TIMEOUT_MS = 8000;
// A second copy of the last good page in R2 (SITE_CACHE), one for every data
// centre, read only when a render fails and this data centre holds no copy of
// its own. Only indexable 200 pages are kept: they are the ones search engines
// visit, and it keeps every noindex page (adult titles included) out of it.
// Each page is written at most once a week so R2's free write allowance holds,
// and an R2 lifecycle rule deletes title/ objects after 35 days.
export const DURABLE_REFRESH_SECONDS = 7 * 24 * 60 * 60;

/** Whether a rendered page goes into R2. */
export function durableWorthy(response) {
  return response.status === 200
    && cacheable(response.status, response.headers.get('cache-control'))
    && !/noindex/i.test(response.headers.get('x-robots-tag') || '');
}

const ALLOWLIST_TTL_MS = 60 * 60 * 1000;
// Serve the last good in-memory allowlist for up to 24 h when refresh fails,
// so a transient Supabase blip does not noindex kept pages for a full day.
const ALLOWLIST_STALE_TTL_MS = 24 * 60 * 60 * 1000;
let allowlistMemory = { keys: null, at: 0, stale: false };

// Where shared, persistent data lives: the Cache API, keyed by tier. Absent
// outside Cloudflare (local node tests), where every read loads directly.
// `auth` is what every call to the Edge Function carries (proxy.js): the
// publishable key, plus the caller secret when this project has one set.
// `env` is kept for the load guards (loadGuard.js).
function sharedCtx(origin, waitUntil, env) {
  return { cache: globalThis.caches && globalThis.caches.default, waitUntil, origin, auth: titlePageHeaders(env), durable: durableFrom(env), env };
}

// Every request title pages make to Supabase first asks the site-wide database
// budget (loadGuard.js). A refusal is a failed read: nothing is stored, and the
// caller serves what it already holds.
async function budgetOrThrow(shared) {
  if (!(await takeDbToken(shared?.env))) throw new Error('database budget closed');
}

async function fetchAllowlist(shared) {
  await budgetOrThrow(shared);
  const res = await fetch(`${UPSTREAM}?index-allowlist=1`, { headers: { accept: 'application/json', ...(shared?.auth || AUTH_HEADERS) } });
  if (!res.ok) throw new Error('allowlist unavailable');
  const body = await res.json();
  const keys = Array.isArray(body.keys) ? body.keys : [];
  // The keep-list is never legitimately empty. Trusting an empty answer
  // would noindex every title page for a week.
  if (keys.length === 0) throw new Error('allowlist empty');
  return { keys };
}

/**
 * Load the keep-list allowlist: isolate memory (1 h), then the shared weekly
 * copy (titleCachePolicy.js, tier keep), then the Edge Function. Returns
 * `{ keys, state }` where state is 'loaded' (keys are trustworthy), 'stale'
 * (the weekly copy is past its week and is refreshing behind us: a title that
 * is missing from it must not be called not-member), or 'unknown' (no list).
 */
async function loadKeepIndexKeys(shared) {
  if (allowlistMemory.keys && (Date.now() - allowlistMemory.at) < ALLOWLIST_TTL_MS) {
    return { keys: allowlistMemory.keys, state: allowlistMemory.stale ? 'stale' : 'loaded' };
  }
  const staleUsable = allowlistMemory.keys && (Date.now() - allowlistMemory.at) < ALLOWLIST_STALE_TTL_MS;
  const hit = await readThrough({
    cache: shared.cache,
    key: tierKey('keep', 'all', TITLE_CACHE_VERSION),
    tier: 'keep',
    fresh: TIERS.keep.fresh,
    stale: TIERS.keep.stale,
    load: () => fetchAllowlist(shared),
    waitUntil: shared.waitUntil,
  });
  if (!hit) return staleUsable ? { keys: allowlistMemory.keys, state: 'stale' } : { keys: new Set(), state: 'unknown' };
  const keys = new Set(hit.value.keys);
  const stale = hit.state === 'stale';
  allowlistMemory = { keys, at: Date.now(), stale };
  return { keys, state: stale ? 'stale' : 'loaded' };
}

/**
 * What the keep-list this data centre already holds says about a title, to hand
 * to the Edge Function so it does not read the database for the same answer:
 * 'member', 'not-member', or null when no fresh list is held (the function then
 * looks it up itself). It only looks at what is already cached and never loads
 * the list, so it adds no call to a database that is struggling.
 * @returns {Promise<'member' | 'not-member' | null>}
 */
async function keepHintFor(type, id, shared) {
  if (!Number.isInteger(id) || id <= 0) return null;
  let keys = null;
  if (allowlistMemory.keys && !allowlistMemory.stale && (Date.now() - allowlistMemory.at) < ALLOWLIST_TTL_MS) {
    keys = allowlistMemory.keys;
  } else {
    const held = await peek(shared.cache, tierKey('keep', 'all', TITLE_CACHE_VERSION));
    if (held && Array.isArray(held.keys) && held.keys.length > 0) {
      keys = new Set(held.keys);
      allowlistMemory = { keys, at: Date.now(), stale: false };
    }
  }
  if (!keys) return null;
  return keys.has(type + ':' + id) ? 'member' : 'not-member';
}

/**
 * @returns {'member' | 'not-member' | 'unknown'}
 */
async function titleKeepIndexed(type, id, shared) {
  const { keys, state } = await loadKeepIndexKeys(shared);
  if (state === 'unknown') return 'unknown';
  if (keys.has(`${type}:${id}`)) return 'member';
  // A list past its week answers membership, never non-membership.
  return state === 'stale' ? 'unknown' : 'not-member';
}

/** Reset the in-memory allowlist. Test-only. */
export function _resetAllowlistForTest() {
  allowlistMemory = { keys: null, at: 0, stale: false };
}

// Unique title URLs rarely hit the Pages cache. Render from the Cloudflare
// TMDB Worker so each first visit avoids a Supabase function response. Keep
// the existing Edge Function as a fallback when direct TMDB is unavailable.
//
// The page is built from tiers that go stale at different speeds
// (titleCachePolicy.js): the stable TMDB record (30 days once a title is
// settled), TMDB recommendations and the database-backed Plot content (a week),
// and where-to-watch and keywords, which are read live on every rebuild.
const withAppend = (type) => `watch/providers,credits,videos,recommendations,keywords${type === 'movie' ? ',release_dates' : ''}`;

async function tmdbGet(path, append) {
  const url = new URL(TMDB_WORKER);
  url.searchParams.set('path', path);
  url.searchParams.set('language', 'en-US');
  if (append) url.searchParams.set('append_to_response', append);
  const upstream = await fetch(url, { headers: { Origin: 'https://theplot.tv', Accept: 'application/json' } });
  // The Worker marks an answer that came from TMDB. Anything else (its 503 when
  // the key is missing, an error page) is not title data.
  if (!upstream.ok || upstream.headers.get('x-plot-backend') !== 'tmdb') throw new Error('direct TMDB unavailable');
  return upstream.json();
}

// What the 30-day tier keeps: the record without the parts that have their own,
// shorter tier.
function stableRecord(data) {
  const { 'watch/providers': _providers, keywords: _keywords, recommendations: _recommendations, ...rest } = data;
  return rest;
}

/**
 * The TMDB record for a page, assembled from its tiers. One full TMDB call
 * fills every tier that is missing at once (a cold title costs what it always
 * did); a warm title costs two small calls for availability and keywords.
 */
async function loadTitleRecord(type, id, shared) {
  const common = { cache: shared.cache, waitUntil: shared.waitUntil };
  const idKey = `${type}:${id}`;
  let full = null;
  const getFull = () => (full ??= tmdbGet(`${type}/${id}`, withAppend(type)));

  const meta = await readThrough({
    ...common, tier: 'meta', key: tierKey('meta', idKey, TITLE_CACHE_VERSION),
    fresh: (value) => (isSettled(type, value, Date.now()) ? TIERS.meta.fresh : TIERS.metaOpen.fresh),
    stale: TIERS.meta.stale,
    load: async () => stableRecord(await getFull()),
  });
  if (!meta) throw new Error('title record unavailable');

  const recommendations = await readThrough({
    ...common, tier: 'recommendations', key: tierKey('recommendations', idKey, TITLE_CACHE_VERSION),
    fresh: TIERS.recommendations.fresh, stale: TIERS.recommendations.stale,
    load: async () => (full ? (await full).recommendations : await tmdbGet(`${type}/${id}/recommendations`)) || { results: [] },
  });

  // Live on every rebuild: availability, and the keywords the adult rule reads.
  const [providers, keywords] = await Promise.all([
    full ? full.then((d) => d['watch/providers']) : tmdbGet(`${type}/${id}/watch/providers`),
    full ? full.then((d) => d.keywords) : tmdbGet(`${type}/${id}/keywords`),
  ]);
  return {
    ...meta.value,
    recommendations: recommendations?.value,
    'watch/providers': providers,
    keywords,
  };
}

async function fetchPlotContent(type, id, genres, shared) {
  await budgetOrThrow(shared);
  const contentUrl = new URL(UPSTREAM);
  contentUrl.searchParams.set('plot-content', '1');
  contentUrl.searchParams.set('type', type);
  contentUrl.searchParams.set('id', String(id));
  contentUrl.searchParams.set('genres', genres);
  // Only kept titles ask for content, so the function need not check again.
  contentUrl.searchParams.set('keep', 'member');
  const res = await fetch(contentUrl, { headers: { accept: 'application/json', ...(shared?.auth || AUTH_HEADERS) } });
  // A failed read, or a summary the function could not load, is never stored.
  if (!res.ok || res.headers.get('x-plot-summary-state') === 'unknown') throw new Error('plot content unavailable');
  const parsed = await res.json();
  if (!Array.isArray(parsed?.articles) || !Array.isArray(parsed?.similar)) throw new Error('plot content malformed');
  // The function says when an article or similar-titles read failed, so an empty
  // block may not mean "none". Such an answer is stored for an hour, not a week
  // (directTitlePage). A function too old to send the header answers as before.
  // Only the header counts: the body cannot mark itself.
  delete parsed.partial;
  if (res.headers.get('x-plot-content-state') === 'partial') parsed.partial = true;
  return parsed;
}

async function directTitlePage(type, slug, region, shared) {
  const match = slug.match(/(\d+)$/);
  const id = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(id) || id <= 0) return null;

  // Movies also need release_dates: the facts show the visitor's own release
  // date (title-page/index.ts asks for the same thing).
  const data = await loadTitleRecord(type, id, shared);
  // Adult titles are noindexed even if on the keep-list. TMDB movies have
  // `adult`; TV payloads may not, so treat absent as false. The code-based
  // lists in adultTitles.js are applied by the renderer on every build, and the
  // page cache key carries their version, so neither tier can outlive them.
  const isAdult = data.adult === true;
  const keepState = isAdult ? 'not-member' : await titleKeepIndexed(type, id, shared);
  // If the allowlist could not be loaded (cold isolate + Supabase blip), do
  // not render locally — fall through to the Edge Function, which does its
  // own DB lookup and can return no-store when that also fails.
  if (keepState === 'unknown') return null;
  const keepIndexed = keepState === 'member';
  let plotContent = { articles: [], similar: [] };
  let summaryUnknown = false;
  if (keepIndexed) {
    const genres = (data.genres || []).map((genre) => genre.id).filter(Number.isInteger).slice(0, 10).join(',');
    // The content tier also lives in R2 (SITE_CACHE) when bound: it is most of
    // the marketing_posts reads, and every cold data centre asked again.
    const hit = await readThrough({
      cache: shared.cache, waitUntil: shared.waitUntil, tier: 'content', durable: shared.durable,
      key: tierKey('content', `${type}:${id}:${genres}`, TITLE_CACHE_VERSION),
      fresh: (value) => (value?.partial ? TIERS.contentPartial : TIERS.content).fresh,
      stale: (value) => (value?.partial ? TIERS.contentPartial : TIERS.content).stale,
      load: () => fetchPlotContent(type, id, genres, shared),
    });
    if (hit) plotContent = hit.value; else summaryUnknown = true;
  }
  const response = renderTitlePage(data, type, id, slug, region || 'US', FOOTER_HTML, keepIndexed, plotContent);
  if (summaryUnknown) response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Plot-Backend', 'tmdb');
  return response;
}

// The regions the page's own region menu offers: REGION_NAMES in
// supabase/functions/title-page/index.ts (title.test.js fails if the two
// differ). ?r= is honoured for these only. Any other two letters used to get a
// page, and a cache entry, of their own: 676 copies of every title for anyone
// who cared to ask. They now get the US page, as any other junk in ?r= does.
export const SUPPORTED_REGIONS = new Set([
  'US', 'GB', 'AU', 'CA', 'NZ', 'IE', 'IN', 'DE', 'FR', 'ES', 'IT', 'NL', 'SE', 'BR', 'MX', 'JP', 'KR', 'SG',
]);

// Where the renderer sends a slug that is not the canonical one (SITE in
// title-page/index.ts). Fixed, so a redirect never follows the request's host.
const SITE = 'https://theplot.tv';
const CANONICAL_SLUG = 'X-Plot-Slug';

/** The TMDB id a slug ends in (the only part that picks the title), or null. */
function titleIdOf(slug) {
  const id = Number((slug || '').match(/(\d+)$/)?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * The slug a canonical redirect points at, when `response` is one for this
 * title; otherwise null.
 */
function redirectedSlug(response, rawType, id) {
  if (response.status !== 301) return null;
  let path;
  try { path = new URL(response.headers.get('location') || '', SITE).pathname; } catch { return null; }
  const match = new RegExp(`^/${rawType}/([a-z0-9-]+)$`).exec(path);
  return match && titleIdOf(match[1]) === id ? match[1] : null;
}

/** Mark a rendered page with the slug it is canonical for. */
function named(page, slug) {
  if (page.status === 200) page.headers.set(CANONICAL_SLUG, slug);
  return page;
}

/**
 * A stored page as this request should get it: the page itself under its own
 * slug, and under any other slug the same 301 the renderer would have sent.
 */
function forSlug(hit, rawType, slug) {
  const canonical = hit.headers.get(CANONICAL_SLUG);
  if (hit.status !== 200 || !canonical || canonical === slug || !/^[a-z0-9-]+$/.test(canonical)) return hit;
  return new Response(null, {
    status: 301,
    headers: {
      Location: `${SITE}/${rawType}/${canonical}`,
      'Cache-Control': 'public, s-maxage=86400',
      'X-Plot-Cache': hit.headers.get('X-Plot-Cache') || 'hit',
    },
  });
}

/** Thrown when a visitor may not cause another fresh render yet (loadGuard.js). */
class VisitorLimited extends Error {}

/** What a render that threw becomes: 429 for a limited visitor, else the 502 fallback. */
function failedRender(err) {
  if (!(err instanceof VisitorLimited)) return htmlError(502, FALLBACK);
  const response = htmlError(429, FALLBACK);
  response.headers.set('Retry-After', '60');
  return response;
}

/** A failed or refused render, answered from the last good copy when there is one. */
function needsStoredCopy(response) {
  return response.status >= 500 || response.status === 429;
}

/**
 * @param {Request} request
 * @param {'movie' | 'tv'} type
 * @param {string} slug
 * @param {(promise: Promise<unknown>) => void} [waitUntil] Pages Functions' context.waitUntil,
 *   so storing a page never delays the reader. Without it the store is awaited.
 * @param {{ PLOT_PAGES_SHARED_SECRET?: string, SITE_CACHE?: R2Bucket, TITLE_GUARD?: Fetcher }} [env] Pages Functions' context.env. The secret goes to the Edge Function; with SITE_CACHE bound, the content tier and
 *   the last good indexable page are also kept in R2; with TITLE_GUARD bound, the load guards apply.
 */
export async function titlePage(request, type, slug, waitUntil, env) {
  const rawType = type === 'tv' ? 'tv' : 'movie';
  const crawler = isCrawler(request);
  // Crawlers always see the canonical US page so Google indexes one consistent
  // version. For regular visitors: an explicit ?r=XX from the region picker
  // wins, otherwise default to US. (Before this change the fallback was
  // request.cf.country, which made AU the de-facto default for crawlers
  // hitting the Sydney data centre.) There is no saved-region mechanism
  // (cookie/localStorage/profile) on the marketing site today.
  let country;
  if (crawler) {
    country = 'US';
  } else {
    const asked = new URL(request.url).searchParams.get('r');
    const wanted = /^[A-Za-z]{2}$/.test(asked || '') ? asked.toUpperCase() : null;
    country = wanted && SUPPORTED_REGIONS.has(wanted) ? wanted : 'US';
  }

  // The page is the same for everyone in a region, so one copy per title and
  // region serves them all. The key is built from what the page actually
  // depends on and nothing else: the region is part of it (an Australian reader
  // must never be shown a US page), and tracking parameters, query order and
  // casing are not, so they all land on one entry. Cloudflare does not cache
  // Pages Function responses by itself (cf-cache-status: DYNAMIC). The Cache
  // API is per data centre, so each one fetches a page once per s-maxage rather
  // than once overall. Absent outside Cloudflare (local node tests).
  // TITLE_CACHE_VERSION is in the key too: bump it when the page's markup
  // changes (a redesign, a new wordmark) so every data centre renders fresh
  // copies instead of serving the old ones for up to s-maxage plus the
  // stale-while-revalidate window. ADULT_RULES_VERSION is a hash of
  // adultTitles.js, generated with the renderer: a deploy that changes the
  // adult lists changes the key, so a page cached before it can never be
  // served after it. Nothing user-specific is in the key or the page.
  //
  // The title is the trailing id, so that is what the key names, not the slug:
  // the words in front of the id are decoration and anyone can vary them, and
  // each variant used to be an entry (and a render) of its own. One entry per
  // title and region holds the canonical page, stamped with its slug; a request
  // under any other slug is answered from it with the 301 the renderer sends.
  // `k=id` keeps these apart from the slug-keyed entries stored before this.
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const cache = globalThis.caches && globalThis.caches.default;
  const origin = new URL(request.url).origin;
  const versions = `r=${country}&v=${TITLE_CACHE_VERSION}&a=${ADULT_RULES_VERSION}`;
  const shared = sharedCtx(origin, waitUntil, env);
  // A crawler's render does not write this title to title_page_index. Those
  // writes were a steady database load and failed 896 times in the 15 Dec 2026
  // outage; the daily sitemap build fills keep-list titles from TMDB anyway.
  // Not a security control: a spoofed crawler only skips its own write.
  const paramsFor = (as) => {
    const params = new URLSearchParams({ type: rawType, slug: as || '', r: country });
    if (crawler) params.set('record', '0');
    return params;
  };
  const id = titleIdOf(slug);
  // Same parts as the Cache API key, so an adult-rules or markup change never
  // restores an old copy either. One entry per title, like the cache key.
  // With no id in the slug the key is the slug, as before the id keying.
  const durableKey = id
    ? `title/${rawType}/${id}?k=id&r=${country}&v=${TITLE_CACHE_VERSION}&a=${ADULT_RULES_VERSION}`
    : `title/${rawType}/${encodeURIComponent(slug || '')}?r=${country}&v=${TITLE_CACHE_VERSION}&a=${ADULT_RULES_VERSION}`;
  // A fresh render (never a stored copy) first asks whether this visitor may
  // cause one (loadGuard.js), once per request however many renders it takes.
  let admitted;
  const renderSlug = async (as) => {
    if (!(await (admitted ??= admitVisitor(env, request)))) throw new VisitorLimited();
    const page = await renderTitle(rawType, as, country, paramsFor(as), shared);
    // Only an indexable 200 is kept, and it is stamped with its slug first.
    if (shared.durable && method === 'GET' && durableWorthy(id ? named(page, as) : page)) {
      const written = refreshDurable(shared.durable, durableKey, page, DURABLE_REFRESH_SECONDS);
      if (waitUntil) waitUntil(written); else await written;
    }
    return page;
  };
  // Kept this long so a render that fails can be answered from the last good copy.
  const keepOptions = { keepSeconds: STALE_ERROR_SECONDS };

  if (!id) {
    // No id: the renderer answers 404, which is never stored.
    const cacheKey = new Request(`${origin}/${rawType}/${encodeURIComponent(slug || '')}?${versions}`, { method: 'GET' });
    const render = () => renderSlug(slug);
    if (cache) {
      const hit = await lookup(cache, cacheKey, { method, render, waitUntil, ...keepOptions });
      if (hit) return hit;
    }
    let response;
    try {
      response = await render();
    } catch (err) {
      response = failedRender(err);
    }
    if (needsStoredCopy(response)) {
      const old = cache && await lastGood(cache, cacheKey, { maxAgeSeconds: STALE_ERROR_SECONDS });
      if (old) return old;
      const stored = await readDurable(shared.durable, durableKey);
      if (stored && ageSeconds(stored) < STALE_ERROR_SECONDS) return tagged(servedDurable(stored, 'stale-error'), 'stale-error');
    }
    if (cache && method === 'GET') {
      const stored = keep(cache, cacheKey, response, keepOptions);
      if (waitUntil) waitUntil(stored); else await stored;
    }
    return tagged(response, 'miss');
  }

  const cacheKey = new Request(`${origin}/${rawType}/${id}?k=id&${versions}`, { method: 'GET' });
  // Only the canonical page is ever stored under the key: a stored redirect
  // would send the canonical URL to itself. Null when it cannot be rendered.
  const canonicalPage = async (as) => {
    const page = await renderSlug(as);
    return page.status === 200 ? named(page, as) : null;
  };
  // The slug `response` redirects to, when it is this title's canonical redirect.
  const elsewhere = (response) => {
    const canonical = redirectedSlug(response, rawType, id);
    return canonical && canonical !== slug ? canonical : null;
  };
  if (cache) {
    const render = async () => {
      const first = await renderSlug(slug);
      const canonical = elsewhere(first);
      if (canonical) return canonicalPage(canonical);
      return first.status === 200 ? named(first, slug) : null;
    };
    const hit = await lookup(cache, cacheKey, { method, render, waitUntil, ...keepOptions });
    if (hit) return forSlug(hit, rawType, slug);
  }

  let response;
  try {
    response = await renderSlug(slug);
  } catch (err) {
    response = failedRender(err);
  }
  if (cache && needsStoredCopy(response)) {
    const old = await lastGood(cache, cacheKey, { maxAgeSeconds: STALE_ERROR_SECONDS });
    if (old) return forSlug(old, rawType, slug);
  }
  if (needsStoredCopy(response)) {
    // Then R2's last good page, when bound. It holds the canonical page for the
    // title, stamped with its slug, so a variant slug still gets the redirect.
    const stored = await readDurable(shared.durable, durableKey);
    if (stored && ageSeconds(stored) < STALE_ERROR_SECONDS) return forSlug(tagged(servedDurable(stored, 'stale-error'), 'stale-error'), rawType, slug);
  }
  if (cache && method === 'GET') {
    // Under a non-canonical slug the reader gets the redirect now, and the page
    // it points at is rendered and stored behind it, so the next variant of
    // this title is answered from the cache instead of costing a render.
    const canonical = elsewhere(response);
    const stored = canonical
      ? canonicalPage(canonical).then((page) => page && keep(cache, cacheKey, page, keepOptions)).catch(() => {})
      : (response.status === 200 ? keep(cache, cacheKey, named(response, slug), keepOptions) : Promise.resolve());
    if (waitUntil) waitUntil(stored); else await stored;
  }
  return tagged(response, 'miss');
}

/**
 * Render a title page: direct TMDB for most titles, the Edge Function for the
 * sampled quarter or when direct fails. Never throws; an unreachable function
 * is the no-store fallback page, which is never stored.
 *
 * @param {'movie' | 'tv'} rawType
 * @param {string} slug
 * @param {string | null | undefined} country
 * @param {URLSearchParams} params
 * @param {{ cache?: Cache, waitUntil?: (p: Promise<unknown>) => void }} [shared]
 */
async function renderTitle(rawType, slug, country, params, shared = sharedCtx(undefined, undefined)) {
  let response;
  // The Supabase renderer records the title and its recommendations for the
  // sitemap. Send one quarter of title IDs there so this index keeps growing
  // while most unique pages avoid Supabase response egress.
  const titleId = Number((slug || '').match(/(\d+)$/)?.[1]);
  const sampled = Number.isInteger(titleId) && titleId > 0 && titleId % 4 === 0;
  // The database ignores a title it recorded in the last 7 days, so a sampled
  // title goes through Supabase once a week per data centre, not on every
  // rebuild (titleCachePolicy.js, tier seed). The other rebuilds go direct.
  const seedKey = tierKey('seed', rawType + ':' + titleId, TITLE_CACHE_VERSION);
  // Seeding is optional: with the database budget closed the page goes direct.
  // The budget taken here pays for the first call to the renderer below.
  let prepaid = sampled && !(await peek(shared.cache, seedKey)) && await takeDbToken(shared.env);
  const seedSitemap = prepaid;
  if (!seedSitemap) {
    try {
      response = await directTitlePage(rawType, slug, country, shared);
    } catch { /* use the existing renderer if the Worker or its data fails */ }
  }
  if (!response) {
    // Keep the retry on the old renderer. Crawls hit brief upstream 503s that
    // clear on a second request; a crawler that sees one backs off from the site.
    const upstreamParams = new URLSearchParams(params);
    const hint = await keepHintFor(rawType, titleId, shared);
    if (hint) upstreamParams.set('keep', hint);
    let refused = false;
    const get = async () => {
      if (prepaid) prepaid = false;
      else if (!(await takeDbToken(shared.env))) { refused = true; throw new Error('database budget closed'); }
      return fetch(`${UPSTREAM}?${upstreamParams.toString()}`, {
        redirect: 'manual',
        headers: { accept: 'text/html', ...(shared.auth || AUTH_HEADERS) },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    };
    let upstream;
    try {
      upstream = await get();
    } catch { /* retried below */ }
    if (!upstream || upstream.status >= 500) {
      try {
        upstream = await get();
      } catch {
        if (!refused) return htmlError(502, FALLBACK);
        // The database budget is closed for this minute: a 503 with
        // Retry-After tells crawlers to come back rather than drop the page.
        const busy = htmlError(503, FALLBACK);
        busy.headers.set('Retry-After', '60');
        return busy;
      }
    }

    // Canonical redirect from the function (decorative slug mismatch).
    const location = upstream.headers.get('location');
    const shareable = upstream.status === 200 || (upstream.status === 301 && location);
    const cacheControl = shareable
      ? upstream.headers.get('cache-control') || 'public, s-maxage=86400, stale-while-revalidate=604800'
      : 'no-store';
    const robotsTag = upstream.headers.get('x-robots-tag');
    if (upstream.status >= 300 && upstream.status < 400 && location) {
      response = new Response(null, {
        status: upstream.status,
        headers: {
          Location: location,
          'Cache-Control': cacheControl,
          'X-Plot-Backend': 'supabase',
          ...(robotsTag ? { 'X-Robots-Tag': robotsTag } : {}),
        },
      });
    } else {
      const body = await upstream.text();
      // Serve as HTML; drop Supabase's text/plain + sandbox CSP.
      response = new Response(body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': cacheControl,
          'X-Plot-Backend': 'supabase',
          ...(robotsTag ? { 'X-Robots-Tag': robotsTag } : {}),
        },
      });
    }
  }

  if (seedSitemap && response.headers.get('x-plot-backend') === 'supabase' && response.status === 200) {
    const marked = put(shared.cache, seedKey, { at: Date.now() }, TIERS.seed.fresh, TIERS.seed.stale);
    if (shared.waitUntil) shared.waitUntil(marked); else await marked;
  }
  return response;
}
