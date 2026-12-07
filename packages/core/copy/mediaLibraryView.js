// Copy for the "Books and games" tab of Library (web: MediaLibraryView.jsx).
// Hidden while MEDIA_CATALOG_ENABLED is off. The status words (Reading,
// Want to play) are STATUS_LABELS in ../mediaCatalog.js, and the single-item
// names (Book, Audiobook, Game) are CATALOG_SEARCH.kind.
import { CATALOG_SEARCH } from './searchPalette.js';

export const MEDIA_LIBRARY = {
  // One wording for the search section and the Library tab.
  tab: CATALOG_SEARCH.heading,
  filterLabel: 'Show',
  all: 'All',
  kinds: { book: 'Books', audiobook: 'Audiobooks', game: 'Games' },
  emptyTitle: 'No books or games yet',
  emptyBody: 'Search for a book, an audiobook or a game and save it. It will show up here.',
  emptyKind: {
    book: 'No books saved yet.',
    audiobook: 'No audiobooks saved yet.',
    game: 'No games saved yet.',
  },
  loadFailedTitle: "Couldn't load your books and games",
  retry: 'Try again',
  /** Read out for the bar on a cover: "45% through". */
  progress: (percent) => `${percent}% through`,
};
