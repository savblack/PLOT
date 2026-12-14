// app.theplot.tv/og — the share-link cards, served from Cloudflare's edge.
// Cloudflare Pages Function.
//
//   /og?u=<username>          → profile card
//   /og?list=<uuid>           → list card
//   /og?post=<uuid>           → feed-post card
//   /og?type=movie&id=<id>    → title card
//
// The card itself is drawn by the og-card Supabase Edge Function (Satori +
// resvg, ~25ms of CPU — more than a Cloudflare Worker gets on the free plan,
// which is why the old plot-og Worker was retired). This route is the only
// thing that should call it: it keeps each rendered card in the per-data-centre
// Cache API for the s-maxage the function sends (7 days), so a card is drawn
// once per colo per week, not once per share. Share tags point here, never at
// the function directly.
//
// Anything the function cannot draw falls back to the static brand card, sent
// uncacheable so the next scrape tries the render again.
//
// Routing: file path functions/og.js → /og (query string passes through).
import { cachePage } from './_lib/edgeCache.js';
import { staticCard } from './_lib/og-card.js';

const UPSTREAM = 'https://mkegtssedjyqldysvzga.supabase.co/functions/v1/og-card';
// Publishable key — the same one the client ships. Sent so cards keep
// rendering if the function is ever redeployed with verify_jwt on.
const ANON_KEY = 'sb_publishable_sbB7Jrs3Uz97Xm3qiuQgOQ_7dg6kKWk';

// Bump when the card artwork changes, so cached renders are not served for
// up to a week after the change. 1: joined l-o wordmark (savblack/PLOT#1308).
// 2: photo cards are sent as JPEG (~150KB), not PNG (~1.2MB), so WhatsApp shows them.
// 3: drops blank fallback cards cached during a 2026-10-17 database blip.
export const CARD_VERSION = 3;

// Sent to the function when this project has it set, so the function can
// refuse callers that go around this cache (supabase/functions/og-card/callerSecret.ts).
// Without it nothing changes. See "Supabase Functions" in README.md.
const CALLER_SECRET_HEADER = 'x-plot-pages-secret';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HANDLE = /^[a-z0-9_.-]{1,40}$/;
const TV_TYPES = new Set(['tv', 'show', 'series']);

/**
 * The one card a request asks for, in one spelling. This is both the cache key
 * and what reaches the function, so it holds only what changes the picture:
 * attribution parameters are dropped, and so is every variant that would draw
 * the same card under a second key (a second target the function ignores,
 * `id=0603`, `type=series`, `u=@Name`). The order is the function's own: list,
 * post, title, profile. Returns null when the request names nothing drawable,
 * which is answered with the static card without calling the function.
 *
 * @param {URL} url
 * @returns {URLSearchParams | null}
 */
export function cardQuery(url) {
  const get = (name) => (url.searchParams.get(name) || '').trim();
  const q = new URLSearchParams();
  for (const name of ['list', 'post']) {
    const value = get(name).toLowerCase();
    if (!value) continue;
    if (!UUID.test(value)) return null;
    q.set(name, value);
    return q;
  }
  const id = get('id');
  if (id) {
    if (!/^\d{1,12}$/.test(id) || Number(id) <= 0) return null;
    q.set('type', TV_TYPES.has(get('type').toLowerCase()) ? 'tv' : 'movie');
    q.set('id', String(Number(id)));
    return q;
  }
  const handle = get('u').replace(/^@/, '').trim().toLowerCase();
  if (!HANDLE.test(handle)) return null;
  q.set('u', handle);
  return q;
}

async function fallback(host) {
  const headers = { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Plot-Card': 'fallback' };
  try {
    const r = await fetch(staticCard(host));
    if (r.ok) return new Response(r.body, { status: 200, headers });
  } catch { /* even the static card is unreachable */ }
  return new Response(null, { status: 503, headers });
}

async function render(host, q, env) {
  const headers = { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}` };
  const secret = env?.PLOT_PAGES_SHARED_SECRET;
  if (secret) headers[CALLER_SECRET_HEADER] = secret;
  let upstream;
  try {
    upstream = await fetch(`${UPSTREAM}?${q}`, { headers });
  } catch {
    return fallback(host);
  }
  // The function sends PNG for flat cards and JPEG for photographic ones.
  const type = (upstream.headers.get('content-type') || '').split(';')[0].trim();
  if (!upstream.ok || (type !== 'image/png' && type !== 'image/jpeg')) {
    return fallback(host);
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': type,
      'Cache-Control': upstream.headers.get('cache-control') || 'public, max-age=86400, s-maxage=604800',
      'X-Plot-Card': 'rendered',
    },
  });
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }
  const url = new URL(request.url);
  // The host Cloudflare routed, not the Host header.
  const host = url.host;
  const q = cardQuery(url);
  if (!q) return fallback(host);
  const keyed = new URLSearchParams(q);
  keyed.set('v', String(CARD_VERSION));
  url.search = keyed.toString();
  url.hash = '';
  const key = new Request(url.toString(), { method: 'GET' });
  return cachePage(request, () => render(host, q, context.env), context.waitUntil, key);
}
