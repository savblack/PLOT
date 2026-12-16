// A second, global layer behind the Cache API for public pages, kept in R2
// (bucket plot-site-cache, Pages binding SITE_CACHE).
//
// WHY: the Cache API is per data centre and drops an entry after its window,
// so every data centre that misses asks Supabase again, and during the
// 15 Dec 2026 database outage a missing page had nothing to fall back on. R2
// is one copy for every data centre and keeps it until it is overwritten.
//
// What goes in: only responses edgeCache.cacheable() accepts (a 200 or 301
// the upstream marked shareable with s-maxage). Never a search, never a
// no-store answer, never anything with user data. Without the binding (local
// tests, a preview before setup) every helper here is a no-op and callers
// behave exactly as before.
import { cacheable, cacheWindows } from './edgeCache.js';

/** The R2 bucket bound as SITE_CACHE, or null when it is not bound. */
export function durableFrom(env) {
  const bucket = env && env.SITE_CACHE;
  return bucket && typeof bucket.get === 'function' && typeof bucket.put === 'function' ? bucket : null;
}

const logged = new Map();
// One structured line per kind and event per minute: never a key or a body.
function log(kind, event) {
  const id = kind + ':' + event;
  const now = Date.now();
  if (now - (logged.get(id) ?? 0) < 60_000) return;
  logged.set(id, now);
  console.warn(JSON.stringify({ fn: 'site-cache', kind, event }));
}

/**
 * The stored copy for `key`, or null (missing, unbound, or an R2 fault).
 *
 * @param {R2Bucket | null} bucket
 * @param {string} key
 * @returns {Promise<{ body: string, status: number, headers: Headers, cacheControl: string, storedAt: number } | null>}
 */
export async function readDurable(bucket, key) {
  if (!bucket) return null;
  try {
    const object = await bucket.get(key);
    if (!object) return null;
    const meta = object.customMetadata || {};
    const storedAt = Number(meta.storedAt);
    if (!storedAt) return null;
    const headers = new Headers(JSON.parse(meta.headers || '{}'));
    return { body: await object.text(), status: Number(meta.status) || 200, headers, cacheControl: meta.cacheControl || '', storedAt };
  } catch {
    return null;
  }
}

/**
 * Store a response if it is shareable. Never throws.
 *
 * @param {R2Bucket | null} bucket
 * @param {string} key
 * @param {Response} response
 * @param {number} [now]
 */
export async function writeDurable(bucket, key, response, now = Date.now()) {
  const cacheControl = response.headers.get('cache-control');
  if (!bucket || !cacheable(response.status, cacheControl)) return;
  try {
    const body = await response.clone().text();
    // Headers the page needs to be served the same way again. X-Robots-Tag is
    // here so an adult page restored from R2 is still noindex.
    const keepHeaders = {};
    for (const name of ['content-type', 'location', 'x-robots-tag']) {
      const value = response.headers.get(name);
      if (value) keepHeaders[name] = value;
    }
    await bucket.put(key, body, {
      customMetadata: {
        storedAt: String(now),
        status: String(response.status),
        cacheControl,
        headers: JSON.stringify(keepHeaders),
      },
    });
  } catch {
    log('write', 'failed');
  }
}

/**
 * writeDurable, at most once per `refreshAfterSeconds` for a key: a copy
 * stored more recently is left alone. For pages rendered often (title pages)
 * where every render writing would spend R2's free write allowance; the check
 * is a HEAD, a read. The response is cloned before anything waits, so the
 * caller may use its body straight away. Never throws.
 *
 * @param {R2Bucket | null} bucket
 * @param {string} key
 * @param {Response} response
 * @param {number} refreshAfterSeconds
 * @param {number} [now]
 */
export async function refreshDurable(bucket, key, response, refreshAfterSeconds, now = Date.now()) {
  if (!bucket || typeof bucket.head !== 'function' || !cacheable(response.status, response.headers.get('cache-control'))) return;
  const copy = response.clone();
  try {
    const held = await bucket.head(key);
    const storedAt = Number(held?.customMetadata?.storedAt);
    if (storedAt && (now - storedAt) / 1000 < refreshAfterSeconds) return;
  } catch {
    log('head', 'failed');
    return;
  }
  await writeDurable(bucket, key, copy, now);
}

/** Seconds since a stored copy was written. */
export function ageSeconds(stored, now = Date.now()) {
  return (now - stored.storedAt) / 1000;
}

/**
 * A stored copy as a Response. `mode` 'fresh' keeps it shareable for what is
 * left of its fresh window, so the Cache API holds it only that long;
 * 'stale-error' is a one-minute answer for when the upstream failed, which
 * the Cache API never keeps.
 *
 * @param {{ body: string, status: number, headers: Headers, cacheControl: string, storedAt: number }} stored
 * @param {'fresh' | 'stale-error'} mode
 * @param {Record<string, string>} [extraHeaders] headers the caller always sends (security headers)
 * @param {number} [now]
 */
export function servedDurable(stored, mode, extraHeaders = {}, now = Date.now()) {
  const headers = new Headers(extraHeaders);
  for (const [name, value] of stored.headers) headers.set(name, value);
  if (mode === 'fresh') {
    const { fresh, stale } = cacheWindows(stored.cacheControl);
    const left = Math.max(1, Math.floor(fresh - ageSeconds(stored, now)));
    headers.set('Cache-Control', `public, s-maxage=${left}${stale ? `, stale-while-revalidate=${stale}` : ''}`);
    headers.set('X-Plot-Durable', 'hit');
  } else {
    headers.set('Cache-Control', 'public, max-age=60');
    headers.set('X-Plot-Durable', 'stale-error');
  }
  return new Response(stored.status === 301 ? null : stored.body, { status: stored.status, headers });
}

/**
 * Pull-through for a page the Cache API did not have.
 *
 * 1. A stored copy still inside its fresh window is served, and the upstream
 *    is not asked.
 * 2. Otherwise the page is rendered. A shareable result is stored and served.
 * 3. A render that fails (throws, or answers anything not shareable) serves
 *    the stored copy if it is younger than `maxStaleSeconds`, else the
 *    render's own answer (or rethrows, as before).
 *
 * @param {{ bucket: R2Bucket | null, key: string, kind: string, render: () => Promise<Response>,
 *   maxStaleSeconds: number, extraHeaders?: Record<string, string>, waitUntil?: (p: Promise<unknown>) => void }} options
 * @returns {Promise<Response>}
 */
export async function pullThrough({ bucket, key, kind, render, maxStaleSeconds, extraHeaders = {}, waitUntil }) {
  const stored = await readDurable(bucket, key);
  const now = Date.now();
  if (stored && ageSeconds(stored, now) < cacheWindows(stored.cacheControl).fresh) {
    return servedDurable(stored, 'fresh', extraHeaders, now);
  }
  let response;
  let failure;
  try {
    response = await render();
  } catch (err) {
    failure = err;
  }
  if (response && cacheable(response.status, response.headers.get('cache-control'))) {
    const written = writeDurable(bucket, key, response, now);
    if (waitUntil) waitUntil(written); else await written;
    return response;
  }
  if (stored && ageSeconds(stored, now) < maxStaleSeconds) {
    log(kind, 'served_stale');
    return servedDurable(stored, 'stale-error', extraHeaders, now);
  }
  if (failure) throw failure;
  return response;
}

/**
 * A JSON value stored with its own windows, for sharedCache.readThrough's
 * second layer. Null when missing, unbound, malformed, or on an R2 fault.
 *
 * @param {R2Bucket | null} bucket
 * @param {string} key
 * @returns {Promise<{ value: unknown, storedAt: number, fresh: number, stale: number } | null>}
 */
export async function readDurableValue(bucket, key) {
  if (!bucket) return null;
  try {
    const object = await bucket.get(key);
    if (!object) return null;
    const entry = JSON.parse(await object.text());
    if (!entry || !(Number(entry.storedAt) > 0) || entry.value === undefined) return null;
    return { value: entry.value, storedAt: Number(entry.storedAt), fresh: Number(entry.fresh) || 0, stale: Number(entry.stale) || 0 };
  } catch {
    return null;
  }
}

/**
 * Store a loaded JSON value with the windows it was given. Never throws. Only
 * ever called with a value that loaded successfully: a failed load stores
 * nothing, here as in the Cache API.
 *
 * @param {R2Bucket | null} bucket
 * @param {string} key
 * @param {unknown} value
 * @param {number} fresh seconds
 * @param {number} stale seconds
 */
export async function writeDurableValue(bucket, key, value, fresh, stale, now = Date.now()) {
  if (!bucket || !(fresh > 0)) return;
  try {
    await bucket.put(key, JSON.stringify({ storedAt: now, fresh, stale, value }), { httpMetadata: { contentType: 'application/json' } });
  } catch {
    log('value-write', 'failed');
  }
}
