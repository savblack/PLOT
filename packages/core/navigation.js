import { PEOPLE } from './copy/people.js';
import { BROWSE } from './copy/browse.js';
import { MEDIA_LIBRARY } from './copy/mediaLibraryView.js';
import { SMART_LISTS } from './copy/smartLists.js';
import { FAVOURITES_ENABLED, GUIDE_ENABLED, HIDDEN_NAV_IDS, MEDIA_CATALOG_ENABLED, TOP_FIVE_ENABLED } from './features.js';

export const APP_NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/home', primary: true },
  // New Releases: its own page on both apps, listed straight after Home
  // (Savannah, 17 Nov 2026). Not primary, so it stays out of the tab bar.
  // Mobile lists it in its drawer (DrawerMenu.tsx) in the same place.
  { id: 'new-releases', label: 'New Releases', path: '/new-releases', primary: false },
  { id: 'calendar', label: 'Calendar', path: '/calendar', primary: true },
  // Library: everything you have saved and watched in one place (Savannah,
  // 4 Dec 2026). It is the old My Lists page with History inside it as a tab
  // (LIBRARY_TABS below on web, MY_LISTS_TABS on mobile). The id and the path
  // stay `my-lists` so saved sidebar orders, bookmarks and every existing
  // link keep working. /history is not a nav item any more: it redirects to
  // libraryHistoryPath().
  { id: 'my-lists', label: 'Library', path: '/my-lists', primary: true },
  // Insights: what your watching says about you, Free and Premium on one page
  // (Savannah, 21 Nov 2026). Not primary, so it stays out of the tab bar.
  // Mobile lists it in its drawer (DrawerMenu.tsx) in the same place.
  { id: 'insights', label: 'Insights', path: '/insights', primary: false },
  // Own nav item on web and mobile (opened from the drawer). Not primary, so it
  // stays out of the tab bar. Dropped below while the guide is hidden
  // (GUIDE_ENABLED in features.js).
  { id: 'guide', label: 'Guide', path: '/guide', primary: false },
  // Just Decide, the tonight picker (Premium). Free viewers land on the Premium gate,
  // never on fake results. Mobile lists it in its drawer (DrawerMenu.tsx).
  { id: 'tonight', label: 'Decide', path: '/tonight', primary: false, premium: true },
  { id: 'search', label: 'Search', path: '/search', primary: false },
  { id: 'settings', label: 'Settings', path: '/settings', primary: false },
// New Releases and Insights are dropped the same way while their pivot-cut
// switches are off (HIDDEN_NAV_IDS in features.js). A saved sidebar order that
// still names a dropped item is harmless: orderSidebarItems (uiPrefs.js) only
// orders the items it is given.
].filter(item => (GUIDE_ENABLED || item.id !== 'guide') && !HIDDEN_NAV_IDS.includes(item.id));

export const PRIMARY_NAV_ITEMS = APP_NAV_ITEMS.filter(item => item.primary);

/** Stage B's fifth destination. Its page replaces Decide (issue #1872). */
export const FOR_YOU_NAV_ITEM = { id: 'for-you', label: 'For You', path: '/for-you' };

const stageBItem = (id, icon) => {
  const item = id === FOR_YOU_NAV_ITEM.id ? FOR_YOU_NAV_ITEM : APP_NAV_ITEMS.find(entry => entry.id === id);
  return { id, label: item?.label ?? id, path: item?.path ?? `/${id}`, icon };
};

/**
 * Stage B navigation (issue #1874): the five destinations of the web top bar
 * and of the phone tab bar on web and iPhone, in order. `icon` is a name in
 * icons.js. Used only while STAGE_B_ENABLED is on.
 * @type {Array<{ id: string, label: string, path: string, icon: import('./icons.js').IconName }>}
 */
export const STAGE_B_NAV_ITEMS = [
  // For You sits in the middle and Search at the far end (Savannah, 15 Dec
  // 2026). The mockups drew Home, Search, Library, Calendar, For You.
  stageBItem('home', 'home'),
  stageBItem('my-lists', 'library'),
  stageBItem('for-you', 'forYou'),
  stageBItem('calendar', 'calendar'),
  stageBItem('search', 'search'),
];

export const VIEW_TITLES = APP_NAV_ITEMS.reduce(
  (titles, item) => ({ ...titles, [item.id]: item.id === 'home' ? 'plot' : item.label }),
  {
    'design-system': 'Design System',
    // Not a nav item since it moved into Library, but still a name the search
    // scope chips and the Library tab read.
    history: 'History',
    requests: 'Follow requests',
    notifications: 'Notifications',
    // Stage B only: smart lists get a page of their own (live keeps them in Library).
    'smart-lists': SMART_LISTS.section,
    // No sidebar item yet (round 2 decision): reached from Home, the follow
    // toast, Notifications, a person's page and Settings.
    'your-people': PEOPLE.page.title,
    import: 'Import',
    // Keyed on the first segment: viewFromPath returns `person/<id>`, and the
    // page shows the person's own name, so the chrome only needs to say where
    // you are.
    person: 'Talent',
    browse: BROWSE.pageTitle,
    [FOR_YOU_NAV_ITEM.id]: FOR_YOU_NAV_ITEM.label,
  },
);

/**
 * Title for a view id, falling back to the first path segment so dynamic
 * routes (`person/4110`) resolve, and to the brand for anything unknown.
 *
 * WHY: /person/:id and /import had no entry, so both fell through to the brand
 * and rendered a second "Plot" wordmark in the content column, directly beside
 * the one the sidebar already shows.
 *
 * @param {string} view
 * @returns {string}
 */
export function titleForView(view) {
  if (!view) return VIEW_TITLES.home;
  return VIEW_TITLES[view] ?? VIEW_TITLES[view.split('/')[0]] ?? VIEW_TITLES.home;
}

/**
 * Whether a nav item should read as active for the current view. A nested
 * page keeps its parent lit: `/my-lists/want` is still My Lists.
 *
 * @param {string} view
 * @param {string} id
 */
export function isActiveView(view, id) {
  return view === id || (view || '').startsWith(`${id}/`);
}

// Places the phone tab bar's More opens: every menu item that isn't a tab
// (Search opens a palette, so it never is a page), plus the pages the menu
// links to beside them.
const MORE_VIEW_IDS = [
  ...APP_NAV_ITEMS.filter(item => !item.primary && item.id !== 'search').map(item => item.id),
  'notifications', 'profile', 'your-people',
];

/**
 * Whether the phone tab bar should light More: the view is one of the places
 * More opens, so no tab names it. Without this, nothing in the bar was lit on
 * Decide and the rest.
 *
 * @param {string} view A view id (web) or route path without the leading slash (mobile).
 */
export function isMoreView(view) {
  return MORE_VIEW_IDS.some(id => isActiveView(view, id));
}

export function pathForView(view) {
  return APP_NAV_ITEMS.find(item => item.id === view)?.path ?? `/${view}`;
}

export function viewFromPath(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/home';
  const fallbackView = path.replace(/^\//, '') || 'home';
  const navItem = APP_NAV_ITEMS.find(item => item.path === path);
  return navItem?.id ?? fallbackView;
}

/** The query parameter that picks a Library tab, on web and on mobile. */
export const LIBRARY_TAB_PARAM = 'tab';

/* The tabs of the Library page on WEB: every list in one scroll, and History.
   `lists` is the default and carries no parameter. Books, audiobooks and games
   get a third tab, `media`, only while MEDIA_CATALOG_ENABLED is on; the switch
   is an argument so the tests can ask for both answers. */
/**
 * @param {{ mediaCatalog?: boolean }} [options]
 * @returns {Array<{ id: 'lists' | 'history' | 'media', label: string }>}
 */
export function libraryTabs({ mediaCatalog = MEDIA_CATALOG_ENABLED } = {}) {
  return [
    { id: 'lists',   label: 'Lists'   },
    { id: 'history', label: 'History' },
    ...(mediaCatalog ? [{ id: 'media', label: MEDIA_LIBRARY.tab }] : []),
  ];
}

export const LIBRARY_TABS = libraryTabs();

/**
 * Which Library tab a URL's query names. Anything that is not one of the tabs
 * on offer is Lists, so an unknown or missing value (or `media` while books
 * and games are switched off) never lands on an empty page.
 *
 * @param {{ get: (key: string) => string | null | undefined } | null | undefined} params
 * @param {Array<{ id: string }>} [tabs]
 * @returns {'lists' | 'history' | 'media'}
 */
export function libraryTabFromParams(params, tabs = LIBRARY_TABS) {
  const named = params?.get(LIBRARY_TAB_PARAM);
  return named && named !== 'lists' && tabs.some(tab => tab.id === named) ? /** @type {'history' | 'media'} */ (named) : 'lists';
}

/**
 * The address of a book's, audiobook's or game's own page on web. The id is
 * the catalog item's (media_items.id), never a provider's.
 * @param {string} itemId
 * @returns {string}
 */
export function mediaItemPath(itemId) {
  return `/media/${encodeURIComponent(itemId)}`;
}

/**
 * The address of History inside Library, keeping whatever query the caller
 * already had (a stat drill-down, ?share=), so an old /history link lands on
 * the same view it always opened.
 *
 * @param {string | URLSearchParams | Record<string, string> | null} [search]
 * @returns {string}
 */
export function libraryHistoryPath(search) {
  const params = new URLSearchParams(typeof search === 'string' ? search.replace(/^\?/, '') : search || undefined);
  params.delete(LIBRARY_TAB_PARAM);
  const rest = params.toString();
  return `/my-lists?${LIBRARY_TAB_PARAM}=history${rest ? `&${rest}` : ''}`;
}

/* Sub-tabs of Library on MOBILE (the Show menu). Web has two tabs instead
   (LIBRARY_TABS above): every list in one scroll, and History. */
export const MY_LISTS_TABS = [
  { id: 'all',       label: 'All'           },
  { id: 'watching',  label: 'Watching'      },
  { id: 'want',      label: 'Watchlist'     },
  { id: 'top10',     label: 'Top 5'         },
  { id: 'favorites', label: null            }, // region-spelled at the call site
  { id: 'lists',     label: 'Lists'         },
  { id: 'history',   label: 'History'       },
  // Books, audiobooks and games (web's third Library tab). Like History it is
  // its own view, not part of All.
  { id: 'media',     label: MEDIA_LIBRARY.tab },
].filter(tab => (FAVOURITES_ENABLED || tab.id !== 'favorites') && (TOP_FIVE_ENABLED || tab.id !== 'top10')
  && (MEDIA_CATALOG_ENABLED || tab.id !== 'media'));
