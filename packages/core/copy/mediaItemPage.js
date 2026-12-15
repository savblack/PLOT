// Copy for a book's, audiobook's or game's own page (web: MediaItemPage.jsx).
// Hidden while MEDIA_CATALOG_ENABLED is off. The status words (Reading, Want
// to play) are STATUS_LABELS in ../mediaCatalog.js, and the single-item names
// (Book, Audiobook, Game) are CATALOG_SEARCH.kind.
export const MEDIA_ITEM = {
  back: 'Back to Library',
  notFoundTitle: "We couldn't find that one",
  notFoundBody: 'It may have been removed. Search for it again to save it.',
  loadFailedTitle: "Couldn't load this page",
  retry: 'Try again',

  by: (names) => `By ${names}`,
  readBy: (names) => `Read by ${names}`,
  madeBy: (names) => `Made by ${names}`,
  pages: (count) => `${count} pages`,
  timeToBeat: (length) => `About ${length} to finish`,
  hours: (count) => `${count} h`,
  minutes: (count) => `${count} min`,

  aboutHeading: 'About',
  detailsPending: 'More details are on the way. Check back soon.',
  noDescription: 'No description yet.',

  // Picking a status is the save, so the heading says so until one is picked.
  saveHeading: 'Save to your Library as',
  statusHeading: 'Your status',
  remove: 'Remove from Library',
  removing: 'Removing',
  saveFailed: "Couldn't save. Try again.",
  signedOut: 'Sign in to save this and keep track of it.',

  progressLabel: { percent: 'Percent read', minutes: 'Minutes listened', hours: 'Hours played' },
  progressSave: 'Save',
  progressInvalid: {
    percent: 'Enter a number from 0 to 100.',
    minutes: 'Enter the minutes as a number.',
    hours: 'Enter the hours as a number.',
  },

  ratingHeading: 'Your rating',
  ratingLabel: 'Rate out of five stars',
  ratingClear: 'Clear rating',

  alsoAsHeading: 'Also as',
  alsoAsKind: { movie: 'Movie', tv: 'TV show' },
};
