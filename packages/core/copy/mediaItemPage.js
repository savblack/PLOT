// Copy for a book's, audiobook's, game's, anime's or manga's own page (web: MediaItemPage.jsx).
// Hidden while MEDIA_CATALOG_ENABLED is off. The status words (Reading, Want
// to play) are STATUS_LABELS in ../mediaCatalog.js, and the single-item names
// (Book, Audiobook, Game, Anime, Manga) are CATALOG_SEARCH.kind.
import { MEDIA } from './media.js';
import { SEARCH_STAGE_B } from './searchStageB.js';
import { MEDIA_PANEL } from './mediaPanel.js';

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
  episodes: (count) => (count === 1 ? '1 episode' : `${count} episodes`),
  perEpisode: (minutes) => `${minutes} min per episode`,
  volumes: (count) => (count === 1 ? '1 volume' : `${count} volumes`),
  chapters: (count) => (count === 1 ? '1 chapter' : `${count} chapters`),
  // AniList's format codes, as words. A code not listed here is not shown.
  formats: {
    TV: 'TV series', TV_SHORT: 'TV short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA',
    MUSIC: 'Music video', MANGA: 'Manga', NOVEL: 'Light novel', ONE_SHOT: 'One-shot',
  },
  seasons: { WINTER: 'Winter', SPRING: 'Spring', SUMMER: 'Summer', FALL: 'Fall' },
  hours: (count) => `${count} h`,
  minutes: (count) => `${count} min`,

  aboutHeading: 'About',
  // The labels in the Details table ("Mobile / Title / Book" and "Audiobook"
  // in the Plot design system file). Its heading is TITLE_STAGE_B.details, the
  // same table a movie has. A fact the catalog does not have gets no row.
  // "Format" and "Length" are also words in tonightPicker.js and smartLists.js,
  // where they name a filter, and "Episodes" in titleStageB.js heads the
  // episode list (that module imports this one): different things, so not shared.
  details: {
    author: 'Author', narrator: 'Narrator', length: 'Length', pages: 'Pages', published: 'Published',
    developer: 'Developer', platforms: 'Platforms', released: MEDIA.released, studio: 'Studio', format: 'Format',
    episodes: 'Episodes', volumes: 'Volumes', chapters: 'Chapters',
  },
  detailsPending: 'More details are on the way. Check back soon.',
  noDescription: 'No description yet.',

  // The second of the two buttons on an item not in the Library yet: it saves
  // the item as started. The first is the kind's planned word from statusLabel
  // ("Want to read"). Plot keeps track; it does not open a reader or a player.
  start: {
    book: "I'm reading", audiobook: "I'm listening", game: "I'm playing", anime: MEDIA_PANEL.foot.imWatching, manga: "I'm reading",
  },
  // Picking a status is the save, so the heading says so until one is picked.
  saveHeading: 'Save to your Library as',
  statusHeading: 'Your status',
  remove: 'Remove from Library',
  removing: 'Removing',
  saveFailed: "Couldn't save. Try again.",
  signedOut: 'Sign in to save this and keep track of it.',
  // Under the private note box on an item not in the Library yet: the note is
  // kept on the Library entry, so saving one saves the item too. `status` is
  // the kind's planned word from statusLabel ("Want to read", "Want to play").
  noteAddsToLibrary: (status) => `Saving a note also saves this to your Library as ${status}.`,

  progressLabel: {
    percent: 'Percent read', minutes: 'Minutes listened', hours: 'Hours played',
    episodes: 'Episodes watched', chapters: 'Chapters read',
  },
  // A book with a known page count asks for the page (mediaItemPage.js
  // progressInput): "Page [120] of 484".
  pageLabel: 'Page',
  pageOf: (pages) => `of ${pages}`,
  pageInvalid: (pages) => `Enter a page from 0 to ${pages}.`,
  progressSave: 'Save',
  progressInvalid: {
    percent: 'Enter a number from 0 to 100.',
    minutes: 'Enter the minutes as a number.',
    hours: 'Enter the hours as a number.',
    episodes: 'Enter the episodes as a number.',
    chapters: 'Enter the chapters as a number.',
  },

  ratingHeading: 'Your rating',
  ratingLabel: 'Rate out of five stars',
  ratingClear: 'Clear rating',

  alsoAsHeading: 'Also as',
  alsoAsSeeAll: MEDIA.seeAll,
  alsoAsShowLess: SEARCH_STAGE_B.showLess,
  alsoAsKind: { movie: 'Movie', tv: 'TV show' },
};
