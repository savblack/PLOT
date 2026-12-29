// One drawing of each shared icon, as SVG path data on a 24x24 grid.
//
// Platform-agnostic on purpose: web renders these through
// apps/web/src/components/Icon.jsx and mobile can feed the same strings to
// react-native-svg, so "the bookmark" is one shape in both apps. Before this
// file the bookmark alone was drawn in two shapes across fourteen web files
// (design audit, 10 Nov 2026).
//
// Add an icon here when a second surface needs it. Do not redraw one inline.

/** @typedef {'bookmark' | 'heart' | 'check' | 'spark' | 'eye' | 'eyeClosed' | 'plus' | 'upload' | 'download' | 'copy' | 'arrowRight' | 'arrowUpRight' | 'search' | 'profile' | 'close' | 'chevronRight' | 'bell' | 'home' | 'library' | 'calendar' | 'forYou' | 'offline' | 'film' | 'tv' | 'bolt' | 'play' | 'sort' | 'grid' | 'list' | 'more' | 'settings' | 'alert' | 'book' | 'game'} IconName */

/** @type {Record<IconName, string>} */
export const ICON_PATHS = {
  // Save to the watchlist. Outline when not saved, solid when saved, in the
  // color it already is: white on artwork, the text color elsewhere. The one
  // exception is the title page's pill, which reads "In watchlist" with a tick
  // once saved (Nov 16, 2026).
  bookmark: 'M6 4.5A2.5 2.5 0 0 1 8.5 2h7A2.5 2.5 0 0 1 18 4.5v16l-6-3.75L6 20.5v-16Z',
  heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z',
  check: 'M4 12l5 5L20 6',
  // Premium. The one marker for a Premium feature. The padlock is not used
  // for Premium: it means private (notes, privacy).
  spark: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  // The password field's reveal toggle. The eye shows the field's state:
  // open while the password is readable, closed while it is dots.
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeClosed: 'M2 10c2.6 3.6 6 5.4 10 5.4s7.4-1.8 10-5.4 M4.6 13.4 2.8 15.6 M8.6 15.2 7.8 18 M15.4 15.2l.8 2.8 M19.4 13.4l1.8 2.2',
  // Line icons the Stage B onboarding draws on web and on mobile (Pick 5):
  // add a title, send an export file, carry on to another site, search.
  plus: 'M12 5v14 M5 12h14',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2',
  // The Stage B share sheet: save the image, copy the link.
  download: 'M12 4v11 M8 11l4 4 4-4 M5 19h14',
  copy: 'M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M5 15V6a2 2 0 0 1 2-2h9',
  arrowRight: 'M5 12h14 M13 6l6 6-6 6',
  // Leaves Plot for another site: the Read link on a news post.
  arrowUpRight: 'M7 17 17 7 M8 7h9v9',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-3.5-3.5',
  // The iPhone tab bar's last tab: the account menu (Savannah, 16 Dec 2026).
  profile: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  // Stage B navigation and Home (Figma "icon/…" set, Dec 2026).
  close: 'M6 6l12 12 M18 6L6 18',
  chevronRight: 'M9 6l6 6-6 6',
  bell: 'M6 9a6 6 0 0 1 12 0c0 5.5 2.5 7.5 2.5 7.5h-17S6 14.5 6 9z M10 20a2 2 0 0 0 4 0',
  home: 'M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  library: 'M5 4h3v16H5z M10.5 4h3v16h-3z M16 6.2l2.9-.8 3.1 13.4-2.9.8z',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M4 10.5h16 M8 3.5v4 M16 3.5v4',
  // For You: a hand of cards, the top one facing you.
  film: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M8 4v16 M16 4v16 M4 9h4 M4 15h4 M16 9h4 M16 15h4',
  tv: 'M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z M8 3l4 5 4-5',
  bolt: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
  play: 'M7 4.5v15l12-7.5z',
  // The "more" menu: three dots, each a small circle the stroke fills in.
  more: 'M4.5 12a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0 M11.5 12a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0 M18.5 12a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
  // The gear on Stage B Notifications (phone): opens the alert settings.
  settings: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  sort: 'M8 5v14 M4.5 15.5L8 19l3.5-3.5 M16 19V5 M12.5 8.5L16 5l3.5 3.5',
  // The Library's two ways to lay out a shelf: covers in a grid, or rows.
  grid: 'M4.5 4.5h5.5v5.5H4.5z M14 4.5h5.5v5.5H14z M4.5 14h5.5v5.5H4.5z M14 14h5.5v5.5H14z',
  list: 'M9 6h11 M9 12h11 M9 18h11 M4.5 6h.01 M4.5 12h.01 M4.5 18h.01',
  offline: 'M4 4l16 16 M8.5 16.5a5 5 0 0 1 5-1.2 M5.5 13a9.5 9.5 0 0 1 4-2.4 M13.5 10.2a9.5 9.5 0 0 1 5 2.8 M12 19.5h.01',
  forYou: 'M7.5 3.5h9a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z M12 15.4l-2.8-2.8a1.95 1.95 0 0 1 2.8-2.7 1.95 1.95 0 0 1 2.8 2.7z',  // A warning triangle: something did not load (Figma "EmptyState", Kind=Error).
  alert: 'M10.3 3.9L2.5 17.5a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z M12 9v4.5 M12 17h.01',
  // An open book and a game controller: the Books and Games chips and tiles,
  // beside film, tv and bolt (anime).
  book: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z',
  game: 'M6 12h4 M8 10v4 M15 13h.01 M18 11h.01 M17.3 5H6.7a4 4 0 0 0-4 3.6C2.6 9.4 2 14.5 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4A2 2 0 0 1 9.8 16h4.4a2 2 0 0 1 1.4.6L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.5-.6-6.6-.7-7.3a4 4 0 0 0-4-3.7z',
};

/** Icons that read as a shape and can be drawn solid. A line icon (check) cannot. */
export const FILLABLE_ICONS = new Set(['bookmark', 'heart', 'spark', 'play']);
