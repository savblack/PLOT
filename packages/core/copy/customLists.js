import { FREE_CUSTOM_LIST_CAP } from '../premium.js';

export const CUSTOM_LISTS = Object.freeze({
  // The Top 5 podium's empty slots (web ListSections, mobile TopTenSection).
  topPickPrompt: 'Your all-time favorite?',
  topAddPrompt: 'Add a title',
  // Mobile's My Lists empties (one list open, the Watching tab, Favorites).
  notWatchingTitle: 'Not watching anything',
  notWatchingBody: 'Start a series from your watchlist or Search.',
  listEmptyTap: 'No titles yet. Tap + to add one.',
  favoritesEmptyTap: 'Heart any title to add it here.',
  noMatchingTitles: 'No matching titles',
  // Add to list sheet, when the person has no lists of their own (Top 5 can still show above).
  addToListEmpty: 'No lists of your own yet. Create one below.',
  // The built-in watchlist's name: its My Lists section and Home's pinned shelf.
  wantToWatch: 'Watchlist',
  // One calm prompt per empty My Lists section: what belongs here and the next step.
  emptyPrompts: Object.freeze({
    want: Object.freeze({ title: 'Nothing saved yet', body: 'Tap the bookmark on any title and it lands here.', action: 'Find something to watch' }),
    lists: Object.freeze({ title: 'No lists yet', body: 'Make one for a mood, a genre or a friend.', action: 'Create a list' }),
    topFive: Object.freeze({
      title: (label) => `Your Top 5 ${label}`,
      body: 'Start with the one you would pick over everything else.',
      action: 'Add',
    }),
  }),
  searchPlaceholder: 'Search my lists',
  searchThisList: 'Search this list',
  noMatch: 'No items match the current filter.',
  listOrder: 'List order',
  sortList: 'Sort list',
  titleAscending: 'Title A to Z',
  titleDescending: 'Title Z to A',
  // The Watching list's sort menu (watchingOrder.js WATCHING_SORTS).
  sortWatching: 'Sort watching',
  watchingSort: Object.freeze({
    last_watched: 'Last watched',
    next_air_date: 'Next episode air date',
    recently_added: 'Recently added',
  }),
  backToMyLists: 'Library',
  yourLists: 'Your lists',
  gridView: 'Grid view',
  listView: 'List view',
  searchResults: 'Search results',
  noSearchResults: 'No titles match your search and filters.',
  searchCount: count => `${count} ${count === 1 ? 'title' : 'titles'} found`,
  // The left column on web: an index of every list, capped so a long
  // collection does not turn the column into its own scroll.
  jumpTo: 'Jump to',
  // My Lists sections: fold one shut, or put them in your own order
  // (profile.ui_prefs.myLists, rules in uiPrefs.js).
  sections: Object.freeze({
    title: 'Customize Library',
    body: 'Drag a section, or use the arrows, to put your lists in the order you like.',
    // Mobile has no drag, and draws Watchlist, Favorites and custom lists as
    // separate sections that move together as one row.
    bodyArrows: 'Use the arrows to put your lists in the order you like. The same order shows on the web.',
    listsGroup: 'Watchlist and your lists',
    moveUp: (name) => `Move ${name} up`,
    moveDown: (name) => `Move ${name} down`,
    drag: (name) => `Drag to reorder ${name}`,
    reset: 'Reset order',
    saveError: 'That change didn’t save. Try again.',
    collapse: (name) => `Collapse ${name}`,
    expand: (name) => `Expand ${name}`,
  }),
  // The dashed tile where Watching has nothing in it.
  watchingEmptyTile: 'Add a show',
  watchingEmptyNote: 'What are you watching now?',
  viewMore: count => `View ${count} more`,
  viewLess: 'View less',
  // Selecting several titles on a list page to remove them or add them to
  // another list (web ListSelection.jsx). The toolbar button reads COMMON.select and the
  // picker's title MEDIA.addToList.
  selection: Object.freeze({
    start: 'Select titles',
    bar: 'Selected titles',
    hint: 'Tap titles to select them',
    count: (n) => `${n} selected`,
    selectAll: 'Select all titles',
    clearAll: 'Deselect all',
    addToList: 'Add to list…',
    alreadyThere: 'Already has these',
    adding: 'Adding…',
    removing: 'Removing…',
    added: (n, listName) => `Added ${n} ${n === 1 ? 'title' : 'titles'} to ${listName}.`,
    removeFailed: (n) => `Couldn’t remove ${n} ${n === 1 ? 'title' : 'titles'}. They’re still selected, so try again.`,
    addFailed: (n) => `Couldn’t add ${n} ${n === 1 ? 'title' : 'titles'}. They’re still selected, so try again.`,
  }),
  // The undo toast after creating a list (copy/undo.js adds the full stop).
  created: 'List created',
  // A new list whose name one of the person's lists already has (findDuplicateCustomList).
  /** @param {string} name */
  duplicateName: (name) => `"${name}" already exists.`,
  limitMessage: `You can create up to ${FREE_CUSTOM_LIST_CAP} custom lists for free. Plot Premium has unlimited custom lists.`,
  // The ceiling every account shares, Premium included (trigger
  // enforce_custom_list_creation_cap, migration 20261230090000). No Premium
  // offer: Premium does not lift it.
  ceilingMessage: 'You have reached 1,000 lists, the most Plot can hold.',
  // A rename that failed for a reason other than a refused name
  // (customListRenameMessage); a refused name shows MODERATION.textNotAllowed.
  renameFailed: 'Couldn’t rename the list. Try again.',
});
