// /movie/<slug> and /tv/<slug> — render through the TMDB Worker.
// Port of apps/website/api/title.mjs. Region-aware "where to watch": the Vercel
// edge geo header (x-vercel-ip-country) becomes Cloudflare's request.cf.country,
// forwarded as ?r=<country>; the function defaults to US when absent.
import { SUPABASE_FN, AUTH_HEADERS, htmlError } from './proxy.js';
import { cacheable, keep, lookup, tagged } from './edgeCache.js';
import { FOOTER_HTML } from './footer.generated.js';
import { renderTitlePage } from './titleRenderer.generated.js';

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

const ALLOWLIST_TTL_MS = 60 * 60 * 1000;
// Serve the last good in-memory allowlist for up to 24 h when refresh fails,
// so a transient Supabase blip does not noindex kept pages for a full day.
const ALLOWLIST_STALE_TTL_MS = 24 * 60 * 60 * 1000;
let allowlistMemory = { keys: null, at: 0 };

/**
 * Load the keep-list allowlist. Returns `{ keys, state }` where state is
 * 'loaded' (keys are trustworthy) or 'unknown' (the allowlist could not be
 * loaded and no stale in-memory copy exists within the 24 h window).
 */
async function loadKeepIndexKeys() {
  if (allowlistMemory.keys && (Date.now() - allowlistMemory.at) < ALLOWLIST_TTL_MS) {
    return { keys: allowlistMemory.keys, state: 'loaded' };
  }
  const staleUsable = allowlistMemory.keys && (Date.now() - allowlistMemory.at) < ALLOWLIST_STALE_TTL_MS;
  try {
    const res = await fetch(`${UPSTREAM}?index-allowlist=1`, { headers: { accept: 'application/json', ...AUTH_HEADERS } });
    if (!res.ok) {
      return staleUsable ? { keys: allowlistMemory.keys, state: 'loaded' } : { keys: new Set(), state: 'unknown' };
    }
    const body = await res.json();
    const keys = new Set(Array.isArray(body.keys) ? body.keys : []);
    // The keep-list is never legitimately empty. Trusting an empty answer
    // would noindex every title page for an hour.
    if (keys.size === 0) {
      return staleUsable ? { keys: allowlistMemory.keys, state: 'loaded' } : { keys: new Set(), state: 'unknown' };
    }
    allowlistMemory = { keys, at: Date.now() };
    return { keys, state: 'loaded' };
  } catch {
    return staleUsable ? { keys: allowlistMemory.keys, state: 'loaded' } : { keys: new Set(), state: 'unknown' };
  }
}

/**
 * @returns {'member' | 'not-member' | 'unknown'}
 */
async function titleKeepIndexed(type, id) {
  const { keys, state } = await loadKeepIndexKeys();
  if (state === 'unknown') return 'unknown';
  return keys.has(`${type}:${id}`) ? 'member' : 'not-member';
}

/** Reset the in-memory allowlist. Test-only. */
export function _resetAllowlistForTest() {
  allowlistMemory = { keys: null, at: 0 };
}

// Unique title URLs rarely hit the Pages cache. Render from the Cloudflare
// TMDB Worker so each first visit avoids a Supabase function response. Keep
// the existing Edge Function as a fallback when direct TMDB is unavailable.
async function directTitlePage(type, slug, region) {
  const match = slug.match(/(\d+)$/);
  const id = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(id) || id <= 0) return null;

  const url = new URL(TMDB_WORKER);
  url.searchParams.set('path', `${type}/${id}`);
  url.searchParams.set('language', 'en-US');
  // Movies also need release_dates: the facts show the visitor's own release
  // date (title-page/index.ts asks for the same thing).
  url.searchParams.set('append_to_response', `watch/providers,credits,videos,recommendations,keywords${type === 'movie' ? ',release_dates' : ''}`);
  const upstream = await fetch(url, { headers: { Origin: 'https://theplot.tv', Accept: 'application/json' } });
  // The Worker can fall back to Supabase when its direct TMDB key is absent.
  // Only the direct response is an egress reduction.
  if (!upstream.ok || upstream.headers.get('x-plot-backend') !== 'tmdb') return null;
  const data = await upstream.json();
  // Adult titles are noindexed even if on the keep-list. TMDB movies have
  // `adult`; TV payloads may not, so treat absent as false.
  const isAdult = data.adult === true;
  const keepState = isAdult ? 'not-member' : await titleKeepIndexed(type, id);
  // If the allowlist could not be loaded (cold isolate + Supabase blip), do
  // not render locally — fall through to the Edge Function, which does its
  // own DB lookup and can return no-store when that also fails.
  if (keepState === 'unknown') return null;
  const keepIndexed = keepState === 'member';
  let plotContent = { articles: [], similar: [] };
  let summaryUnknown = false;
  if (keepIndexed) {
    try {
      const contentUrl = new URL(UPSTREAM);
      contentUrl.searchParams.set('plot-content', '1');
      contentUrl.searchParams.set('type', type);
      contentUrl.searchParams.set('id', String(id));
      contentUrl.searchParams.set('genres', (data.genres || []).map((genre) => genre.id).filter(Number.isInteger).slice(0, 10).join(','));
      const contentResponse = await fetch(contentUrl, { headers: { accept: 'application/json', ...AUTH_HEADERS } });
      summaryUnknown = !contentResponse.ok || contentResponse.headers.get('x-plot-summary-state') === 'unknown';
      if (contentResponse.ok) {
        const parsed = await contentResponse.json();
        if (Array.isArray(parsed?.articles) && Array.isArray(parsed?.similar)) plotContent = parsed;
      }
    } catch { summaryUnknown = true; }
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
 */
export async function titlePage(request, type, slug, waitUntil) {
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
  // stale-while-revalidate window.
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const cache = globalThis.caches && globalThis.caches.default;
  const cacheKey = new Request(`${new URL(request.url).origin}/${rawType}/${encodeURIComponent(slug || '')}?r=${country}&v=${TITLE_CACHE_VERSION}`, { method: 'GET' });
  const render = () => renderTitle(rawType, slug, country, params);
  if (cache) {
    const hit = await lookup(cache, cacheKey, { method, render, waitUntil });
    if (hit) return hit;
  }

  const response = await render();
  if (cache && method === 'GET') {
    const stored = keep(cache, cacheKey, response);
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
 */
async function renderTitle(rawType, slug, country, params) {
  let response;
  // The Supabase renderer records the title and its recommendations for the
  // sitemap. Send one quarter of title IDs there so this index keeps growing
  // while most unique pages avoid Supabase response egress.
  const titleId = Number((slug || '').match(/(\d+)$/)?.[1]);
  const seedSitemap = Number.isInteger(titleId) && titleId > 0 && titleId % 4 === 0;
  if (!seedSitemap) {
    try {
      response = await directTitlePage(rawType, slug, country);
    } catch { /* use the existing renderer if the Worker or its data fails */ }
  }
  if (!response) {
    // Keep the retry on the old renderer. Crawls hit brief upstream 503s that
    // clear on a second request; a crawler that sees one backs off from the site.
    const get = () => fetch(`${UPSTREAM}?${params.toString()}`, {
      redirect: 'manual',
      headers: { accept: 'text/html', ...AUTH_HEADERS },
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

  return response;
}
