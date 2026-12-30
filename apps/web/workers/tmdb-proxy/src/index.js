// TMDB admission, rate limiting, and caching at Cloudflare's edge. The app
// calls this Worker (via VITE_TMDB_PROXY_URL), which calls TMDB with its own
// TMDB_API_KEY secret. (Until 2026-12-18 it could fall back to a Supabase
// tmdb-proxy Edge Function; that route carried no traffic after 2026-11-13 and
// was removed.)
//
// Anyone holding the Supabase publishable key can call this, and that key is
// public by design (it ships in the app bundle, and the mobile app sends no
// Origin at all). A browser does send Origin for a cross-origin fetch, though.
// Rejecting an originless browser prevents an automated Chrome session from
// using the public key as an unauthenticated catalogue harvester, while native
// clients remain supported. See requestAdmissionError below.
// The cache below is the answer to that: a hit does not reach TMDB, so the
// most an unwanted caller can cost is one upstream request per
// query per TTL. See cache.js.
import { cacheKey, ttlFor } from './cache.js';
import { fetchTMDB, preflightResponse } from './tmdb.js';

// Extra exact origins for one environment, from the EXTRA_ALLOWED_ORIGINS var
// (comma-separated). Only [env.staging] sets it, for the private preview share
// links, so production's rule stays the three checks below.
function extraOrigins(env) {
  return String(env?.EXTRA_ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
}

function isAllowedOrigin(origin, env) {
  if (extraOrigins(env).includes(origin)) return true;
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return true;
    if (hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv')) return true;
    return protocol === 'https:' && hostname.endsWith('.plot-5wr.pages.dev');
  } catch {
    return false;
  }
}

function isBrowserLikeRequest(request) {
  const userAgent = request.headers.get('User-Agent') || '';
  return request.headers.has('Sec-Fetch-Mode') || /^Mozilla\//i.test(userAgent);
}

/**
 * The web app calls this cross-origin Worker with its app Origin. React Native
 * has no Origin and is allowed through. A desktop-style browser with no Origin
 * cannot be a normal Plot web request, so reject it before it reaches TMDB.
 */
export function requestAdmissionError(request, env) {
  const origin = request.headers.get('Origin');
  if (origin) return isAllowedOrigin(origin, env) ? null : 'Origin not allowed';
  return isBrowserLikeRequest(request) ? 'Browser requests require an approved Origin' : null;
}

function admissionResponse(error) {
  return new Response(JSON.stringify({ error }), {
    status: 403,
    headers: {
      'content-type': 'application/json',
      'Vary': 'Origin',
    },
  });
}

const handler = {
  async fetch(request, env, ctx) {
    const admissionError = requestAdmissionError(request, env);
    if (admissionError) return admissionResponse(admissionError);

    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    // Preflight never needs TMDB, and must not spend rate budget.
    if (request.method === 'OPTIONS') {
      return preflightResponse(origin);
    }

    // Cache before rate limiting, not after. The limiter exists to protect what
    // is upstream, and a hit never gets there, so charging it rate budget would
    // 429 a legitimate burst over responses that cost nothing to serve.
    const cacheable = request.method === 'GET';
    const key = cacheKey(url, request.headers.get('Origin'));
    const cache = caches.default;
    if (cacheable) {
      const hit = await cache.match(key);
      if (hit) return hit;
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.RL.limit({ key: ip });
    if (!success) {
      const origin = request.headers.get('Origin') || '*';
      return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: {
          'content-type': 'application/json',
          'Access-Control-Allow-Origin': origin,
          // The binding's window is ten seconds. Shorter blind retries only
          // spend more client work inside the same exhausted window.
          'Retry-After': '10',
          'Vary': 'Origin',
        },
      });
    }

    let resp;
    if (request.method !== 'GET') {
      resp = new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin || '*', Vary: 'Origin' },
      });
    } else if (env.TMDB_API_KEY) {
      resp = await fetchTMDB(url, env.TMDB_API_KEY, origin);
    } else {
      resp = new Response(JSON.stringify({ error: 'TMDB proxy is not configured' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin || '*', Vary: 'Origin' },
      });
    }
    // The Workers runtime has already decoded the body, so passing the upstream
    // content-encoding/content-length through makes the browser fail to decode.
    // Drop those (and the upstream's set-cookie) and keep content-type + CORS.
    const headers = new Headers(resp.headers);
    ['content-encoding', 'content-length', 'transfer-encoding', 'set-cookie'].forEach((h) => headers.delete(h));
    // 'none' means the TMDB_API_KEY secret is missing (the 503 above).
    headers.set('X-Plot-Backend', env.TMDB_API_KEY ? 'tmdb' : 'none');

    // Only success is worth keeping. Caching a 429 or a 502 would hold every
    // caller on a failure that lasted seconds for as long as the TTL.
    if (cacheable && resp.ok) {
      const ttl = ttlFor((url.searchParams.get('path') || '').replace(/^\/+/, ''), url.searchParams);
      headers.set('Cache-Control', `public, max-age=${ttl}`);
      const response = new Response(resp.body, { status: resp.status, headers });
      ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    }
    return new Response(resp.body, { status: resp.status, headers });
  },
};

export default handler;
