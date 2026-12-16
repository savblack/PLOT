// Runs for every request apps/web/public/_routes.json sends to Functions
// (Cloudflare Pages Functions middleware). That is only the Function routes:
// each call spends the account's 100,000-a-day Workers allowance, so static
// pages skip this and get the same policy from apps/web/public/_headers,
// which scripts/build-app-headers.mjs writes from CSP and PREVIEW_CSP below.
// After editing either, run that script; lint fails until you do. Two jobs:
//  1. noindex any deployment that isn't app.theplot.tv — the per-branch
//     *.pages.dev previews. They also sit behind Cloudflare Access, so this
//     is defence in depth rather than the only guard.
//  2. Set the Content-Security-Policy on every HTML response. Pages' static
//     `_headers` file does not apply to Function responses, and the public
//     profile, list and save pages are Functions, so the policy
//     has to be set here to cover them. Keep the allow-lists below in sync
//     with apps/web/src and functions/*.js.
//
// script-src allows no inline script at all: no 'unsafe-inline' and no nonce.
// Every script the app runs is a file (apps/web/public/boot/*.js for the
// pre-React startup guard, theme pre-paint and public-page analytics; Vite's
// hashed bundles for the rest). That is deliberate. An earlier version of
// this middleware minted a per-request nonce and stamped it onto every inline
// <script> it found in the response, which meant a <script> injected through
// an escaping slip in a server-rendered page would have been stamped too, and
// the CSP would have waved it through. With no inline allowance there is
// nothing to stamp, so an injected script is a broken page, not XSS.
//
// Anything new that needs to run before React must be a file under
// apps/web/public/boot/, not an inline block.
//
// connect-src depends on the host. Production talks to the production Supabase
// project and TMDB proxy only; the per-branch previews are built against the
// staging project, so they get both. Listing staging on production too (as
// this did until 2026-10-14) would let a script that slipped past the rest of
// the policy exfiltrate to a project we control but do not monitor as closely.
const PRODUCTION_CONNECT = [
  "'self'",
  'https://mkegtssedjyqldysvzga.supabase.co', 'wss://mkegtssedjyqldysvzga.supabase.co',
  'https://tmdb-proxy.sav-black.workers.dev',
  'https://api.tvmaze.com', 'https://a.theplot.tv', 'https://challenges.cloudflare.com',
];
const STAGING_CONNECT = [
  'https://uzrhfivnhdcfieuaxzip.supabase.co', 'wss://uzrhfivnhdcfieuaxzip.supabase.co',
  'https://tmdb-proxy-staging.sav-black.workers.dev',
];
const connectSrc = (production) => `connect-src ${(production ? PRODUCTION_CONNECT : [...PRODUCTION_CONNECT, ...STAGING_CONNECT]).join(' ')}`;

// Book covers: covers.openlibrary.org answers most cover addresses with a
// redirect to https://archive.org/download/..., which redirects again to a
// storage host such as https://ia800505.us.archive.org. A browser checks
// img-src on every hop, so all three have to be listed or the cover is
// blocked. Images only; nothing else may reach archive.org.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data: blob: https://image.tmdb.org https://covers.openlibrary.org https://archive.org https://*.us.archive.org https://images.igdb.com https://s4.anilist.co https://static.tvmaze.com https://mkegtssedjyqldysvzga.supabase.co https://uzrhfivnhdcfieuaxzip.supabase.co https://a.theplot.tv https://storage.ko-fi.com https://10.com.au https://10play.com.au https://cdn.iview.abc.net.au https://i.mjh.nz https://image.pr.sbsod.com https://imageresizer.static9.net.au",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "script-src 'self' https://a.theplot.tv https://challenges.cloudflare.com",
  connectSrc(true),
  "frame-src https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com",
  "worker-src 'self' blob:",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

// The policy for a non-production host: the same, with staging reachable.
const PREVIEW_CSP = CSP.replace(connectSrc(true), connectSrc(false));

export { CSP, PREVIEW_CSP };

// The other security headers. apps/web/public/_headers sets these on every
// static page, and like the policy above it never reaches a Function response,
// so /u/*, /list/* and /save went out with the CSP alone. The values are the
// ones in that file's main `/*` rule; apps/web/tests/unit/middlewareNoindex.test.js
// fails if the two differ. Change both together.
export const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
};
// These two mean something on any response (a card image, a sitemap, JSON).
// The rest describe a document, so only HTML gets them.
const ANY_RESPONSE = new Set(['Strict-Transport-Security', 'X-Content-Type-Options']);

// Never overwrites: a route that set one of these on purpose keeps its value.
function addSecurityHeaders(headers, html) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if ((html || ANY_RESPONSE.has(name)) && !headers.has(name)) headers.set(name, value);
  }
}

export async function onRequest(context) {
  const response = await context.next();
  const { hostname } = new URL(context.request.url);
  // Was `hostname === 'preview.theplot.tv'` until that host was retired on
  // 2026-09-06. Asking whether this IS production covers every current and
  // future non-production host instead of naming them one at a time.
  const isPreview = hostname !== 'app.theplot.tv';
  const contentType = response.headers.get('content-type') || '';

  if (!contentType.includes('text/html')) {
    const headers = new Headers(response.headers);
    addSecurityHeaders(headers, false);
    if (isPreview) headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }

  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', isPreview ? PREVIEW_CSP : CSP);
  addSecurityHeaders(headers, true);
  if (isPreview) headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
