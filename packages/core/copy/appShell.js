// Shared copy: used by the web app and the mobile header, tab bar and drawer.
// Lives in @plot/core/copy so the two platforms can't drift word by word;
// apps/web/src/copy/appShell.js re-exports it so src/copy stays the single place
// the web app and the Storybook Content page look for copy.

export const APP_SHELL = {
  openMenu: 'Open menu',
  // The phone tab bar: four everyday places and More, which opens the menu
  // holding everything else.
  tabBar: 'Main navigation',
  more: 'More',
  closeMenu: 'Close menu',
  collapseNavigation: 'Collapse navigation',
  expandNavigation: 'Expand navigation',
  goToHome: 'Go to home',
  notifications: 'Notifications',
  openSearch: 'Open search',
  search: 'Search',
  scrollToTop: 'Scroll to top',
  scrollRailLeft: 'Scroll left',
  scrollRailRight: 'Scroll right',
  profile: 'Profile',
  beta: 'Beta',
  // Marks a Premium nav destination for Free viewers.
  premium: 'Premium',
  viewYourProfile: 'View your profile',
  // The sidebar's profile row opens the account menu, not the profile itself.
  accountAndSettings: 'Account and settings',
  // Accessible name of the desktop sidebar's account menu (the profile row opens it).
  accountMenu: 'Account',
  helpBuild: 'Help build Plot',
  giveFeedback: 'Give feedback',
  opensNewTab: 'opens in a new tab',
  // Stage B navigation (StageBNav.jsx): the bell's name with a count, and the
  // phone bar's own name so a screen reader can tell the two navs apart.
  notificationsUnread: (count) => `Notifications (${count} unread)`,
  tabBarPhone: 'Main navigation, bottom bar',
  openAccountMenu: 'Open the account menu',
  openAccountMenuUnread: (count) => `Open the account menu (${count} unread notifications)`,
};
