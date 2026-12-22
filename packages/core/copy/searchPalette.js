// The search palette: one box that finds titles, franchises, people and
// friends. Web renders it as a command palette (Cmd/Ctrl+K, or the Search
// item); mobile as its search screen, opened from the header's search button.
import { PUBLIC_PROFILES_ENABLED, TALENT_PAGES_ENABLED } from '../features.js';

// People and friends are only named while their results show: people open a
// talent page and friends a public profile, and both are behind switches in
// features.js. "a, b and c" from whichever parts are on.
const listOf = (parts) => {
  const on = parts.filter(Boolean);
  return on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on[on.length - 1]}` : on[0];
};

export const SEARCH_PALETTE = {
  placeholder: `Search ${listOf(['titles', TALENT_PAGES_ENABLED && 'people', PUBLIC_PROFILES_ENABLED && 'friends'])}…`,
  label: 'Search Plot',
  loading: 'Searching',
  // Before anything is typed.
  hintTitle: 'Find anything',
  hintBody: `${listOf(['Titles', 'franchises', TALENT_PAGES_ENABLED && 'actors', TALENT_PAGES_ENABLED && 'directors', PUBLIC_PROFILES_ENABLED && 'friends'])}, all from one box.`,
  // The "Search in" row: look everywhere, or only at one page's own titles.
  // The page names themselves come from the nav (APP_NAV_ITEMS).
  searchIn: 'Search in:',
  everywhere: 'Everywhere',
  placeholderIn: (place) => `Search ${place}…`,
  hintTitleIn: (place) => `Search ${place}`,
  placeHint: {
    home: 'Only the titles on your Home shelves right now.',
    calendar: 'Only titles with upcoming dates in your Calendar.',
    lists: 'Only titles saved in your lists.',
    smart: 'Only titles your smart lists have found.',
    history: 'Only titles you have watched.',
  },
  noneIn: (place) => `Nothing in ${place} matches. Try a different spelling, or search everywhere.`,
  // After a search that found nothing.
  noResults: 'No results',
  // Says what to try next. People are only offered while a search can find
  // them (TALENT_PAGES_ENABLED).
  noResultsBody: TALENT_PAGES_ENABLED
    ? 'Check the spelling, add a year, or try an actor or director.'
    : 'Check the spelling, or add a year.',
  noFriends: 'No friends found. Try a different name.',
  noPeople: 'No one by that name. Try a different spelling.',
  // Before anything is typed, the last few searches.
  recent: 'Recent',
  clearRecent: 'Clear',
  // Right-hand labels for the viewer's own titles that lead the list.
  // "Watched" is MEDIA.watched and "Watching" is MEDIA_PANEL.watching; only
  // the list membership needed its own words.
  status: {
    saved: 'In your list',
  },
  // Right-hand kind labels, one word each so the column stays narrow.
  kind: {
    collection: 'Franchise',
    movie: 'Movie',
    tv: 'TV',
    person: 'Person',
    friend: 'Friend',
  },
  // Footer key hints.
  move: 'move',
  open: 'open',
  saveToList: 'save to list',
  close: 'esc, close search',
  filters: 'Filter:',
  filterFriends: 'friends',
  filterPeople: 'people',
};

// Books, games, anime and manga in the palette (stage D/E; shown only while
// MEDIA_CATALOG_ENABLED is on). The save button names the status with the word
// for the kind: see STATUS_LABELS in mediaCatalog.js.
export const CATALOG_SEARCH = {
  heading: 'Books, games and anime',
  saved: 'Saved',
  saving: 'Saving',
  saveFailed: "Couldn't save. Try again.",
  searchFailed: "Couldn't search books, games and anime right now.",
  kind: { book: 'Book', audiobook: 'Audiobook', game: 'Game', anime: 'Anime', manga: 'Manga' },
};
