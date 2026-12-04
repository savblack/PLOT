import { PEOPLE } from './copy/people.js';
import { BROWSE } from './copy/browse.js';
import { FAVOURITES_ENABLED, GUIDE_ENABLED, HIDDEN_NAV_IDS, TOP_FIVE_ENABLED } from './features.js';

export const APP_NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/home', primary: true },
  // New Releases: its own page on both apps, listed straight after Home
  // (Savannah, 17 Nov 2026). Not primary, so it stays out of the tab bar.
  // Mobile lists it in its drawer (DrawerMenu.tsx) in the same place.
  { id: 'new-releases', label: 'New Releases', path: '/new-releases', primary: false },
  { id: 'calendar', label: 'Calendar', path: '/calendar', primary: true },
  { id: 'my-lists', label: 'My Lists', path: '/my-lists', primary: true },
  // Own page on web. Mobile keeps the My Lists tab and also opens this from
  // the drawer and the tab bar. MY_LISTS_TABS below keeps its 'history' entry.
  { id: 'history', label: 'History', path: '/history', primary: true },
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

export const VIEW_TITLES = APP_NAV_ITEMS.reduce(
  (titles, item) => ({ ...titles, [item.id]: item.id === 'home' ? 'plot' : item.label }),
  {
    'design-system': 'Design System',
    requests: 'Follow requests',
    notifications: 'Notifications',
    // No sidebar item yet (round 2 decision): reached from Home, the follow
    // toast, Notifications, a person's page and Settings.
    'your-people': PEOPLE.page.title,
    import: 'Import',
    // Keyed on the first segment: viewFromPath returns `person/<id>`, and the
    // page shows the person's own name, so the chrome only needs to say where
    // you are.
    person: 'Talent',
    browse: BROWSE.pageTitle,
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

/* Sub-tabs nested under My Lists on MOBILE. Web no longer has them: My Lists
   is one scroll of every list and History has its own route (/history). */
export const MY_LISTS_TABS = [
  { id: 'all',       label: 'All'           },
  { id: 'watching',  label: 'Watching'      },
  { id: 'want',      label: 'Watchlist'     },
  { id: 'top10',     label: 'Top 5'         },
  { id: 'favorites', label: null            }, // region-spelled at the call site
  { id: 'lists',     label: 'Lists'         },
  { id: 'history',   label: 'History'       },
].filter(tab => (FAVOURITES_ENABLED || tab.id !== 'favorites') && (TOP_FIVE_ENABLED || tab.id !== 'top10'));
