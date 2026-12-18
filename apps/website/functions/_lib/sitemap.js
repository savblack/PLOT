// Shared Cache API wrapper for the two sitemap proxies. Search Console and
// crawlers hit these often; without a store each hit is a Supabase invocation.
import { AUTH_HEADERS } from './proxy.js';
import { keep, lookup, tagged } from './edgeCache.js';
import { durableFrom, pullThrough } from './durableStore.js';
import { ADULT_RULES_VERSION } from './titleRenderer.generated.js';

const EMPTY = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';
// Bumped 2026-12-04 (adult list changes drop titles from the title sitemap). Cache API entries are not
// cleared by a zone purge-by-URL, so a bump is how a stored sitemap is dropped before its 24h expiry.
export const SITEMAP_CACHE_VERSION = 4;
const SHAREABLE = 'public, s-maxage=86400, stale-while-revalidate=604800';
// How old an R2 copy may be and still be served when Supabase cannot answer.
// Matches the 7-day stale window above.
const DURABLE_MAX_STALE_SECONDS = 7 * 24 * 60 * 60;

/**
 * The R2 key for a sitemap. The adult-rules version is in it as well as the
 * sitemap version, so a copy stored before an adult-list change is never
 * served after it.
 *
 * @param {string} pathname
 */
export function sitemapDurableKey(pathname) {
  return `sitemap${pathname}/v${SITEMAP_CACHE_VERSION}/a${ADULT_RULES_VERSION}`;
}

/**
 * Fetch a sitemap from its Edge Function. Never throws: a fetch failure is an
 * empty no-store urlset, which is never stored.
 *
 * @param {string} upstream
 * @param {Record<string, string>} [auth] headers for the Edge Function (proxy.js)
 */
async function renderSitemap(upstream, auth = AUTH_HEADERS) {
  let upstreamRes;
  try {
    upstreamRes = await fetch(upstream, { headers: { accept: 'application/xml', ...auth } });
  } catch {
    // Prefer an empty 200 over a 5xx: Search Console counts sitemap fetch
    // failures as server errors and slows re-crawl of every article URL.
    return new Response(EMPTY, { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  const body = await upstreamRes.text();
  return new Response(body, {
    status: upstreamRes.status,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      // marketing-feed uses a shorter HTML window. Sitemaps change less often,
      // so keep the crawler-facing copy for the full one-day sitemap window.
      'Cache-Control': upstreamRes.status === 200 ? SHAREABLE : 'no-store',
    },
  });
}

/**
 * @param {Request} request
 * @param {string} upstream
 * @param {(promise: Promise<unknown>) => void} [waitUntil]
 * @param {{ SITE_CACHE?: R2Bucket }} [env] Pages bindings; R2 is used when SITE_CACHE is bound
 * @param {Record<string, string>} [auth] headers for the Edge Function (proxy.js)
 */
export async function sitemapPage(request, upstream, waitUntil, env, auth) {
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const cache = globalThis.caches && globalThis.caches.default;
  const cacheKey = new Request(new URL(request.url).origin + new URL(request.url).pathname + `?plot-sitemap-v=${SITEMAP_CACHE_VERSION}`, { method: 'GET' });
  const bucket = durableFrom(env);
  // Behind the Cache API: R2, when bound. renderSitemap never throws; its
  // failure is the empty no-store urlset, which pullThrough treats as failed.
  const render = bucket
    ? () => pullThrough({ bucket, key: sitemapDurableKey(new URL(request.url).pathname), kind: 'sitemap', render: () => renderSitemap(upstream, auth), maxStaleSeconds: DURABLE_MAX_STALE_SECONDS, waitUntil })
    : () => renderSitemap(upstream, auth);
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
