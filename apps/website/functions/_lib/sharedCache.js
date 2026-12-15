// A read-through cache for JSON that must outlive an isolate, kept in
// Cloudflare's Cache API (per data centre, free, no binding). See
// titleCachePolicy.js for what goes in it and for how long.
//
// Entries are Responses stamped with edgeCache.js's windows, so freshness is
// judged the same way as for pages: fresh, then stale (served at once while a
// new copy loads behind it), then gone.
import { storedCopy, freshness } from './edgeCache.js';

// A key is only ever compared, never fetched, so the host is arbitrary. A
// non-routable one means nothing here can be reached by a public request.
const KEY_HOST = 'https://title-cache.plot.invalid';

export function tierKey(tier, id, version) {
  return new Request(`${KEY_HOST}/${tier}/${encodeURIComponent(id)}?v=${version}`, { method: 'GET' });
}

// Same key, same shift: deterministic so it is testable. Within +/-10%.
function jitter(key) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + ((h % 2001) - 1000) / 10000;
}

const logged = new Map();
// One structured line per tier and event per minute: names only, never a key,
// an id, or a row.
function log(tier, event) {
  const id = tier + ':' + event;
  const now = Date.now();
  if (now - (logged.get(id) ?? 0) < 60_000) return;
  logged.set(id, now);
  console.warn(JSON.stringify({ fn: 'title-cache', tier, event }));
}

const inFlight = new Map();

function entry(value, fresh, stale, key) {
  const seconds = Math.round(fresh * jitter(key.url));
  return new Response(JSON.stringify(value), {
    headers: {
      'content-type': 'application/json',
      'cache-control': `public, s-maxage=${seconds}, stale-while-revalidate=${stale}`,
    },
  });
}

/** Store a value. Never throws: a cache fault must not break a page. */
export function put(cache, key, value, fresh, stale) {
  if (!cache || !(fresh > 0)) return Promise.resolve();
  return cache.put(key, storedCopy(entry(value, fresh, stale, key), Date.now())).catch(() => {});
}

/** The value if it is still fresh, else null. Does not load. */
export async function peek(cache, key) {
  if (!cache) return null;
  try {
    const hit = await cache.match(key);
    if (!hit || freshness(hit, Date.now()) !== 'fresh') return null;
    return await hit.json();
  } catch { return null; }
}

/**
 * Read a value through the cache.
 *
 * Fresh: returned from the cache. Stale: returned at once and reloaded behind
 * the reader. Missing: loaded now and stored. A load that fails returns null
 * (or the stale copy if there is one), and nothing is stored: a failure is
 * never cached.
 *
 * @template T
 * @param {{ cache?: Cache, key: Request, tier: string, fresh: number | ((value: T) => number), stale: number | ((value: T) => number),
 *   load: () => Promise<T>, waitUntil?: (p: Promise<unknown>) => void }} options
 * @returns {Promise<{ value: T, state: 'hit' | 'stale' | 'miss' } | null>}
 */
export async function readThrough({ cache, key, tier, fresh, stale, load, waitUntil }) {
  const freshFor = (value) => (typeof fresh === 'function' ? fresh(value) : fresh);
  const staleFor = (value) => (typeof stale === 'function' ? stale(value) : stale);
  const reload = () => {
    const pending = inFlight.get(key.url);
    if (pending) return pending;
    const next = Promise.resolve().then(load).then(async (value) => {
      await put(cache, key, value, freshFor(value), staleFor(value));
      return value;
    }).finally(() => inFlight.delete(key.url));
    inFlight.set(key.url, next);
    return next;
  };

  let hit = null;
  if (cache) {
    try { hit = await cache.match(key); } catch { hit = null; }
  }
  if (hit) {
    const state = freshness(hit, Date.now());
    if (state !== 'expired') {
      let value;
      try { value = await hit.json(); } catch { value = undefined; }
      if (value !== undefined) {
        if (state === 'fresh') return { value, state: 'hit' };
        const refresh = reload().catch(() => log(tier, 'refresh_failed'));
        if (waitUntil) waitUntil(refresh);
        return { value, state: 'stale' };
      }
    }
  }
  try {
    return { value: await reload(), state: 'miss' };
  } catch {
    log(tier, 'load_failed');
    return null;
  }
}
