/**
 * Maintenance page: while this Worker has a route on theplot.tv and
 * app.theplot.tv, anyone opening a page on either sees one "back soon" page
 * instead of the site.
 *
 * WHY a Worker on a route and not a deploy of the sites themselves:
 *  - Turning it on and off is adding and removing two routes. Nothing is
 *    built, and the sites underneath are untouched, so "off" is the site
 *    exactly as it was.
 *  - A maintenance build of the web app would fail uptime-watch's app check
 *    within 30 minutes of its own deploy, and uptime-watch would roll it back
 *    (see uptime-watch/src/rollback.js).
 *  - The static pages run no Function (see apps/website/_routes.json), so the
 *    sites' own middleware never sees most page loads.
 *
 * The answer is a 503 with Retry-After, which tells search engines the pages
 * are away for now, not gone.
 *
 * What still reaches the real site is decided by passThrough() below. Every
 * request on a routed host spends one of the account's 100,000 daily Worker
 * requests, so the routes come off as soon as maintenance ends (README.md).
 */

const SITE_HOST = 'theplot.tv';
const APP_HOST = 'app.theplot.tv';

// Our own watchers keep checking the real site behind the page. Without this,
// uptime-watch reports the web app as down (and may roll back a recent
// deploy) and whats-on-watch emails that What's On is empty. This is not a
// lock: anyone can send the same name and see the site, which is harmless.
const WATCHERS = new Set(['plot-uptime-watch', 'plot-whats-on-watch']);

// Pages the App Store listing and the iPhone app link to (Support URL,
// Privacy Policy URL, and the terms and community rules inside the app).
// They stay readable while the rest of the site is away.
const SITE_PAGES = new Set(['/privacy', '/terms', '/support', '/community']);

/** `/privacy.html` and `/privacy/` are the same page as `/privacy`. */
function pageName(pathname) {
  return pathname.replace(/\.html$/, '').replace(/(.)\/$/, '$1');
}

/** A path that ends in a file extension other than .html: a stylesheet, a
 * font, an image, robots.txt, a sitemap. Never a page a person opens. */
function isFile(pathname) {
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  const dot = last.lastIndexOf('.');
  return dot > 0 && last.slice(dot) !== '.html';
}

/**
 * Should this request go to the real site instead of the maintenance page?
 *
 * @param {{ hostname: string, pathname: string }} url
 * @param {string | null} userAgent
 * @returns {boolean}
 */
export function passThrough(url, userAgent) {
  const { hostname, pathname } = url;
  if (userAgent && WATCHERS.has(userAgent)) return true;
  // Files: the kept pages need their styles and fonts, and this page loads
  // the two brand fonts from the host it is shown on.
  if (isFile(pathname)) return true;
  // Apple reads /.well-known/apple-app-site-association to open links in the
  // iPhone app; the files there have no extension.
  if (pathname.startsWith('/.well-known/')) return true;
  // Not pages. The iPhone app reads /api/region, and a newsletter signup or
  // a health check should get its real answer.
  if (pathname.startsWith('/api/')) return true;
  if (hostname === SITE_HOST) return SITE_PAGES.has(pageName(pathname));
  // The end of something already started elsewhere: a password reset link
  // from the iPhone app, or an import's sign-in coming back.
  if (hostname === APP_HOST) return pathname.startsWith('/auth/');
  return false;
}

// The wordmark from apps/website/favicon.svg: Gabarito Bold as outlines, so
// the logo needs no font. It takes the text colour.
const LOGO = '<svg class="logo" viewBox="-60 -800 1785 1120" role="img" aria-label="Plot" xmlns="http://www.w3.org/2000/svg"><g fill="currentColor"><path d="M52 190V-489H161L176 -440Q233 -501 323 -501Q389 -501 440.0 -468.5Q491 -436 519.5 -378.0Q548 -320 548 -244Q548 -169 519.0 -111.0Q490 -53 439.0 -20.5Q388 12 322 12Q249 12 198 -25V190ZM295 -125Q341 -125 370.0 -158.5Q399 -192 399 -244Q399 -297 370.0 -330.5Q341 -364 295 -364Q251 -364 221.0 -330.5Q191 -297 191 -245Q191 -192 221.0 -158.5Q251 -125 295 -125Z"/><path d="M715.0 5Q678.0 5 647.0 -9.5Q616.0 -24 597.0 -56.0Q578.0 -88 578.0 -141V-681H723.0V-193Q723 -132 768 -134Q796 -137 801 -175L880 -80L910 -18Q850 7 715 5Z"/><path d="M1032.0 12Q955.0 12 897.0 -20.5Q839.0 -53 807.0 -111.0Q775.0 -169 775.0 -244Q775.0 -320 807.0 -378.0Q839.0 -436 897.0 -468.5Q955.0 -501 1032.0 -501Q1108.0 -501 1166.0 -468.5Q1224.0 -436 1256.5 -378.0Q1289.0 -320 1289.0 -244Q1289.0 -169 1256.5 -111.0Q1224.0 -53 1166.0 -20.5Q1108.0 12 1032.0 12ZM1032.0 -130Q1080.0 -130 1110.5 -161.5Q1141.0 -193 1141.0 -245Q1141.0 -296 1110.5 -328.0Q1080.0 -360 1032.0 -360Q983.0 -360 953.0 -328.5Q923.0 -297 923.0 -245Q923.0 -193 953.0 -161.5Q983.0 -130 1032.0 -130Z"/><path d="M1539.0 8Q1457.0 8 1411.0 -32.0Q1365.0 -72 1365.0 -163V-355H1289.0V-489H1363.0L1393.0 -607H1511.0V-489H1620.0V-355H1511.0V-195Q1511.0 -161 1527.0 -146.5Q1543.0 -132 1569.0 -132Q1584.0 -132 1597.5 -134.5Q1611.0 -137 1620.0 -140V-3Q1602.0 2 1583.0 5.0Q1564.0 8 1539.0 8Z"/></g></svg>';

// Colours are the Light and Dark values in apps/website/theme.css (--bg,
// --text, --text-secondary). Both hosts serve the two fonts at these paths.
// No script, no analytics, nothing from another host.
export const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Back soon · Plot</title>
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#f8f2ea" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0c0c0c" media="(prefers-color-scheme: dark)" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
@font-face { font-family: 'DM Sans'; src: url('/fonts/DMSans-Variable.woff2') format('woff2'); font-weight: 100 900; font-display: swap; }
@font-face { font-family: 'Gabarito'; src: url('/fonts/Gabarito-Variable.woff2') format('woff2'); font-weight: 400 900; font-display: swap; }
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root { --bg: #f8f2ea; --text: #292924; --text-secondary: #5f5a52; }
@media (prefers-color-scheme: dark) { :root { --bg: #0c0c0c; --text: #f0efe8; --text-secondary: #a8a69c; } }
html, body { height: 100%; }
body { background: var(--bg); color: var(--text); font-family: 'DM Sans', system-ui, sans-serif; display: flex; align-items: center; justify-content: center; padding: 2rem; -webkit-font-smoothing: antialiased; }
main { max-width: 30rem; text-align: center; }
.logo { display: block; width: 5.5rem; height: auto; margin: 0 auto 2.5rem; }
h1 { font-family: 'Gabarito', 'DM Sans', system-ui, sans-serif; font-weight: 700; font-size: clamp(2rem, 7vw, 2.75rem); line-height: 1.1; letter-spacing: -0.03em; text-wrap: balance; }
p { margin-top: 1rem; font-size: 1.125rem; line-height: 1.5; color: var(--text-secondary); text-wrap: balance; }
</style>
</head>
<body>
<main>
${LOGO}
<h1>We'll be back soon</h1>
<p>Plot is undergoing maintenance to make it so much better.</p>
</main>
</body>
</html>
`;

// The same values apps/website/_headers and apps/web/public/_headers set on
// every page, plus a policy that allows only what PAGE uses.
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  // Never stored: the moment the routes come off, the next load is the site.
  'Cache-Control': 'no-store',
  'Retry-After': '3600',
  'X-Robots-Tag': 'noindex',
  'X-Plot-Maintenance': '1',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
};

/** The maintenance answer. HEAD gets the headers without the page. */
export function maintenanceResponse(method) {
  return new Response(method === 'HEAD' ? null : PAGE, { status: 503, headers: HEADERS });
}

export default {
  async fetch(request) {
    if (passThrough(new URL(request.url), request.headers.get('user-agent'))) {
      // On a route, fetching the same request carries on to the site behind.
      return fetch(request);
    }
    return maintenanceResponse(request.method);
  },
};
