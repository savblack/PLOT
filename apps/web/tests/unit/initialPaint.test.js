import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../../src/main.jsx', import.meta.url), 'utf8');
const router = readFileSync(new URL('../../src/router.jsx', import.meta.url), 'utf8');
const rootRoute = readFileSync(new URL('../../src/pages/RootRoute.jsx', import.meta.url), 'utf8');
const protectedRoute = readFileSync(new URL('../../src/components/ProtectedRoute.jsx', import.meta.url), 'utf8');

test('the initial document paints before React starts', () => {
  const criticalStyles = html.indexOf('<style data-critical="first-paint">');
  const marker = html.indexOf('<div class="app-boot-loader" data-initial-app-loader aria-busy="true"></div>');
  const entry = html.indexOf('<script type="module" async src="/src/main.jsx"></script>');

  assert.ok(criticalStyles >= 0, 'the theme background should be inline critical styles');
  // boot/startup-guard.js looks for this marker to tell that React never mounted.
  assert.ok(marker > criticalStyles, 'the startup marker should appear after the critical styles');
  assert.ok(entry > marker, 'the marker should be present before the React entry module');
  assert.match(main, /import\('\.\/router\.jsx'\)/, 'the route graph should load after the initial paint');
  assert.doesNotMatch(main, /import router from ['"]\.\/router\.jsx['"]/, 'the route graph must not be render-blocking');
  assert.match(main, /import\('\.\/index\.css'\)/, 'global CSS should load after the initial paint');
  assert.doesNotMatch(main, /^import ['"]\.\/index\.css['"];?$/m, 'global CSS must not be render-blocking');
});

test('no loading screen is drawn, before React or after', () => {
  // Plot shows its background and then the page (Savannah, 1 Jan 2027). The
  // document carries no wordmark, and the gates every visit passes through
  // (the route fallback, the sign-in check, the app shell) draw no loader.
  assert.doesNotMatch(html, /initial-wordmark|Loading Plot/);
  const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
  for (const [name, source] of Object.entries({ router, rootRoute, protectedRoute, app })) {
    assert.doesNotMatch(source, /PlotLoader|Spinner/, `${name} should not draw a loader`);
  }
});

test('public auth routes do not eagerly load the authenticated app shell', () => {
  assert.match(router, /const App = lazy\(\(\) => import\(['"]\.\/App\.jsx['"]\)\)/);
  assert.doesNotMatch(router, /import App from ['"]\.\/App\.jsx['"]/);
  assert.match(router, /const ProtectedRoute = lazy\(\(\) => import\(['"]\.\/components\/ProtectedRoute\.jsx['"]\)\)/);
  assert.doesNotMatch(router, /import ProtectedRoute from ['"]\.\/components\/ProtectedRoute\.jsx['"]/);
});

test('route gates do not block their first render on the Supabase SDK', () => {
  for (const source of [rootRoute, protectedRoute]) {
    assert.match(source, /loadSupabase/);
    assert.doesNotMatch(source, /import \{ supabase \} from ['"]@plot\/core\/supabase\.js['"]/);
  }
});

test('PostHog waits for the route graph instead of competing with it', () => {
  // On a slow phone link, fetching posthog-js (the largest chunk) alongside the
  // route chunks held the first paint of /signup back to 9.6 s (issue 1596).
  const posthogImport = main.indexOf("import('posthog-js')");
  const starter = main.indexOf('function startPostHog()');
  assert.ok(posthogImport > starter && starter >= 0, 'posthog-js should only be imported inside startPostHog()');
  const routeGraph = main.indexOf("import('./router.jsx')");
  const afterMount = main.indexOf('startPostHog();', routeGraph);
  assert.ok(routeGraph >= 0 && afterMount > routeGraph, 'startPostHog() should run once the route graph has loaded');
  assert.equal(main.slice(0, routeGraph).match(/^\s*startPostHog\(\);/gm), null, 'nothing should start PostHog before the route graph');
});
