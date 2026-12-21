/* The signed-in pages' chunk loaders, shared by the router (which lazy()s them)
   and by preloadAppViews (which warms them), so both resolve to the same
   module and a page the user reaches has usually been fetched already. */
export const loadHomeStageB = () => import('./components/stageB/HomeStageB.jsx');
export const loadLibraryStageB = () => import('./components/stageB/LibraryStageB.jsx');
export const loadCalendarStageB = () => import('./components/stageB/CalendarStageB.jsx');
export const loadSearchStageB = () => import('./components/stageB/SearchStageB.jsx');
export const loadTonightView = () => import('./components/TonightView.jsx');
export const loadGuideView = () => import('./components/GuideView.jsx');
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

const PRELOAD = [
  loadSearchPalette,
  loadHomeStageB, loadLibraryStageB, loadTonightView,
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
