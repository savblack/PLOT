// /movie/<slug> and /tv/<slug> — render through the TMDB Worker.
// Port of apps/website/api/title.mjs. Region-aware "where to watch": the Vercel
// edge geo header (x-vercel-ip-country) becomes Cloudflare's request.cf.country,
// forwarded as ?r=<country>; the function defaults to US when absent.
import { SUPABASE_FN, AUTH_HEADERS, htmlError } from './proxy.js';
import { cacheable, keep, lastGood, lookup, tagged } from './edgeCache.js';
import { FOOTER_HTML } from './footer.generated.js';
import { renderTitlePage, ADULT_RULES_VERSION } from './titleRenderer.generated.js';
import { readThrough, tierKey, peek, put } from './sharedCache.js';
import { TIERS, isSettled } from './titleCachePolicy.js';
import { ageSeconds, durableFrom, readDurable, refreshDurable, servedDurable } from './durableStore.js';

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
function sharedCtx(origin, waitUntil, env) {
  return { cache: globalThis.caches && globalThis.caches.default, waitUntil, origin, durable: durableFrom(env) };
}

async function fetchAllowlist() {
  const res = await fetch(`${UPSTREAM}?index-allowlist=1`, { headers: { accept: 'application/json', ...AUTH_HEADERS } });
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
    load: fetchAllowlist,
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
  // The Worker can fall back to Supabase when its direct TMDB key is absent.
  // Only the direct response is an egress reduction.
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

async function fetchPlotContent(type, id, genres) {
  const contentUrl = new URL(UPSTREAM);
  contentUrl.searchParams.set('plot-content', '1');
  contentUrl.searchParams.set('type', type);
  contentUrl.searchParams.set('id', String(id));
  contentUrl.searchParams.set('genres', genres);
  // Only kept titles ask for content, so the function need not check again.
  contentUrl.searchParams.set('keep', 'member');
  const res = await fetch(contentUrl, { headers: { accept: 'application/json', ...AUTH_HEADERS } });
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
      load: () => fetchPlotContent(type, id, genres),
    });
    if (hit) plotContent = hit.value; else summaryUnknown = true;
  }
  const response = renderTitlePage(data, type, id, slug, region || 'US', FOOTER_HTML, keepIndexed, plotContent);
  if (summaryUnknown) response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Plot-Backend', 'tmdb');
  return response;
}

/**
 * @param {Request} request
 * @param {'movie' | 'tv'} type
 * @param {string} slug
 * @param {(promise: Promise<unknown>) => void} [waitUntil] Pages Functions' context.waitUntil,
 *   so storing a page never delays the reader. Without it the store is awaited.
 * @param {{ SITE_CACHE?: R2Bucket }} [env] Pages bindings; with SITE_CACHE bound, the content tier and
 *   the last good indexable page are also kept in R2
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
    country = wanted || 'US';
  }
  const params = new URLSearchParams({ type: rawType, slug: slug || '' });
  params.set('r', country);
  // A crawler's render does not write this title to title_page_index. Those
  // writes were a steady database load and failed 896 times in the 15 Dec 2026
  // outage; the daily sitemap build fills keep-list titles from TMDB anyway.
  // Not a security control: a spoofed crawler only skips its own write.
  if (crawler) params.set('record', '0');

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
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const cache = globalThis.caches && globalThis.caches.default;
  const cacheKey = new Request(`${new URL(request.url).origin}/${rawType}/${encodeURIComponent(slug || '')}?r=${country}&v=${TITLE_CACHE_VERSION}&a=${ADULT_RULES_VERSION}`, { method: 'GET' });
  const shared = sharedCtx(new URL(request.url).origin, waitUntil, env);
  // Same parts as the Cache API key, so an adult-rules or markup change never
  // restores an old copy either.
  const durableKey = `title/${rawType}/${encodeURIComponent(slug || '')}?r=${country}&v=${TITLE_CACHE_VERSION}&a=${ADULT_RULES_VERSION}`;
  const render = async () => {
    const page = await renderTitle(rawType, slug, country, params, shared);
    if (shared.durable && method === 'GET' && durableWorthy(page)) {
      const written = refreshDurable(shared.durable, durableKey, page, DURABLE_REFRESH_SECONDS);
      if (waitUntil) waitUntil(written); else await written;
    }
    return page;
  };
  if (cache) {
    const hit = await lookup(cache, cacheKey, { method, render, waitUntil, keepSeconds: STALE_ERROR_SECONDS });
    if (hit) return hit;
  }

  let response;
  try {
    response = await render();
  } catch {
    response = htmlError(502, FALLBACK);
  }
  if (response.status >= 500) {
    const old = cache && await lastGood(cache, cacheKey, { maxAgeSeconds: STALE_ERROR_SECONDS });
    if (old) return old;
    const stored = await readDurable(shared.durable, durableKey);
    if (stored && ageSeconds(stored) < STALE_ERROR_SECONDS) return tagged(servedDurable(stored, 'stale-error'), 'stale-error');
  }
  if (cache && method === 'GET') {
    const stored = keep(cache, cacheKey, response, { keepSeconds: STALE_ERROR_SECONDS });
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
  const seedSitemap = sampled && !(await peek(shared.cache, seedKey));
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
    const get = () => fetch(`${UPSTREAM}?${upstreamParams.toString()}`, {
      redirect: 'manual',
      headers: { accept: 'text/html', ...AUTH_HEADERS },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    let upstream;
    try {
      upstream = await get();
    } catch { /* retried below */ }
    if (!upstream || upstream.status >= 500) {
      try {
        upstream = await get();
      } catch {
        return htmlError(502, FALLBACK);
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
