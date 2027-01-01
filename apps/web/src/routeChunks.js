/* The signed-in pages' chunk loaders, shared by the router (which lazy()s them)
   and by preloadAppViews (which warms them), so both resolve to the same
   module and a page the user reaches has usually been fetched already. */
export const loadHomeStageB = () => import('./components/stageB/HomeStageB.jsx');
export const loadLibraryStageB = () => import('./components/stageB/LibraryStageB.jsx');
export const loadCalendarStageB = () => import('./components/stageB/CalendarStageB.jsx');
export const loadSearchStageB = () => import('./components/stageB/SearchStageB.jsx');
export const loadListPage = () => import('./components/ListPage.jsx');
// The Settings sections that are not redrawn (stageB/SettingsStageB.jsx).
export const loadSettingsView = () => import('./components/SettingsView.jsx');

/* Overlays the shell opens on demand (App.jsx, ShareCardHost.jsx). They are
   not pages, but they load the same way: lazy() where they are drawn, warmed
   here. Search leads the queue because pressing Cmd/Ctrl+K is the most likely
   first thing anyone does. */
export const loadSearchPalette = () => import('./components/SearchPalette.jsx');
export const loadCollectionPanel = () => import('./components/CollectionPanel.jsx');
export const loadPersonPanel = () => import('./components/PersonPanel.jsx');
export const loadShareCardSheet = () => import('./components/ShareCardSheet.jsx');

/* The signed-in shell every app page sits inside: the sign-in check, then the
   app around the page. The router lazy()s the same two files (router.jsx
   spells the imports out itself; tests/unit/initialPaint.test.js reads them
   there), so these resolve to the same chunks. */
const loadProtectedRoute = () => import('./components/ProtectedRoute.jsx');
const loadApp = () => import('./App.jsx');

// Every address the app shell serves (router.jsx, the App route's children).
// tests/unit/signedInStart.test.js fails when a route is added there and not here.
const APP_PATH = /^\/(app|home|calendar|history|insights|my-lists|media|search|for-you|smart-lists|person|browse|settings|notifications|your-people|import|u|new-releases|tonight|watching|list|library|requests)(\/|$)/;
// The pages with a loader above, by address. Anything else gets the shell only.
const PAGE_BY_PATH = [
  [/^\/(home|app)?\/?$/, loadHomeStageB],
  [/^\/my-lists\/?$/, loadLibraryStageB],
  [/^\/my-lists\/[^/]+\/?$/, loadListPage],
  [/^\/calendar\/?$/, loadCalendarStageB],
  [/^\/search\/?$/, loadSearchStageB],
];

/**
 * What a signed-in visit to this address needs before its page can draw: the
 * shell, and the page's own code where it has a loader here. Empty for the
 * public pages (sign-in, legal, email links), which must not fetch the app.
 * `/` counts: a signed-in visit there is sent straight to Home.
 * @param {string} pathname
 * @returns {Array<() => Promise<unknown>>}
 */
export function signedInStartLoaders(pathname) {
  if (pathname !== '/' && !APP_PATH.test(pathname)) return [];
  const page = PAGE_BY_PATH.find(([pattern]) => pattern.test(pathname))?.[1];
  return page ? [loadProtectedRoute, loadApp, page] : [loadProtectedRoute, loadApp];
}

/**
 * Start fetching all of that at once, the moment the router's own file has
 * arrived (router.jsx calls this as it loads). Left to the routes these come
 * one after another, each only asked for once the one before it has run: the
 * sign-in check, then the app, then the page. That was three round trips in a
 * row before a returning visit could draw anything; now it is one. A failed fetch is ignored: the router's own lazy() import retries.
 * @param {string} pathname
 */
export function preloadSignedInStart(pathname) {
  for (const load of signedInStartLoaders(pathname)) load().catch(() => {});
}

const PRELOAD = [
  loadSearchPalette,
  loadHomeStageB, loadLibraryStageB,
  loadListPage, loadCalendarStageB, loadSearchStageB, loadSettingsView,
  loadPersonPanel, loadCollectionPanel, loadShareCardSheet,
];

let started = false;

/**
 * Fetch the main pages' and overlays' chunks once the browser is idle, one at a time so they
 * never compete with what the user is doing. A failed fetch is ignored: the
 * page's own lazy() import retries when it is actually opened.
 */
export function preloadAppViews() {
  if (started || typeof window === 'undefined') return;
  started = true;
  // Skip on data-saver or very slow connections.
  const conn = navigator.connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType || '')) return;
  const idle = window.requestIdleCallback || (cb => setTimeout(cb, 1500));
  let i = 0;
  const next = () => {
    if (i >= PRELOAD.length) return;
    const load = PRELOAD[i++];
    Promise.resolve().then(load).catch(() => {}).finally(() => idle(next));
  };
  idle(next);
}
