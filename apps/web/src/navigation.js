// Shim — the nav definition lives in @plot/core so web and mobile read one list.
import { APP_NAV_ITEMS as CORE_NAV_ITEMS } from '@plot/core/navigation.js';
import { guideInMenu } from '@plot/core/broadcastGuide.js';
import { SIDEBAR_FIXED_FIRST, orderSidebarItems } from '@plot/core/uiPrefs.js';

export * from '@plot/core/navigation.js';

export const APP_NAV_ITEMS = CORE_NAV_ITEMS;

// The desktop rail. Search leads, and Settings is not in it (it lives in the
// account menu). `sidebarNavItems` applies the viewer's saved order, which
// only moves the middle (see @plot/core/uiPrefs.js).
const SIDEBAR_BASE_ITEMS = [
  APP_NAV_ITEMS.find(item => item.id === 'search'),
  ...APP_NAV_ITEMS.filter(item => item.id !== 'settings' && item.id !== 'search'),
];
/**
 * @param {string[] | undefined} order saved ui_prefs.sidebar
 * @param {string | null | undefined} [region] profile.region: Guide only where it has listings
 */
export const sidebarNavItems = (order, region) => orderSidebarItems(
  SIDEBAR_BASE_ITEMS.filter(item => item.id !== 'guide' || guideInMenu(region)),
  order,
);
/** The items the viewer can move, in their current order (everything but the fixed Search). */
export const movableSidebarItems = (order, region) => sidebarNavItems(order, region).filter(item => !SIDEBAR_FIXED_FIRST.includes(item.id));
