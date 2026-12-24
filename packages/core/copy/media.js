// Shared copy: used by the web app and media labels and actions on both platforms.
// Lives in @plot/core/copy so the two platforms can't drift word by word;
// apps/web/src/copy/media.js re-exports it so src/copy stays the single place
// the web app and the Storybook Content page look for copy.

// Shared copy for browsing/discovery surfaces (Search, Discover, Guide,
// Watchlist) — media-type labels, watchlist actions, and section chrome that
// repeat identically across those views.

export const MEDIA = {
  /** How many titles a list holds: "1 title", "6 titles". */
  titleCount: (n) => `${n} ${n === 1 ? 'title' : 'titles'}`,
  movie: 'Movie',
  movies: 'Movies',
  seeAll: 'See all',
  // "Type" is a word for the code, not for people: copy says media, or names the things.
  allTypes: 'All media',
  allGenres: 'All genres',
  chartUnavailable: 'Chart unavailable this week',
  tv: 'TV',
  tvSeries: 'TV Series',
  // A TV title's badge. 'TV' everywhere a type is labeled (UI critique, Nov 18).
  series: 'TV',
  cinema: 'Theaters',
  unknown: 'Unknown',
  // Both apps' title-search box and its two empty states. Shared so the two
  // can't drift: they read identically today only because this is the one
  // place they are written.
  searchPlaceholder: 'Search movies & TV shows…',
  // The miss state is where the query parsing is worth mentioning: someone has
  // just searched and got nothing, so a nudge to be more specific is wanted
  // rather than ignored. The placeholder is the wrong place for it, since it
  // vanishes the moment anyone types and implies a syntax to learn.
  searchNoResults: 'No results',
  searchNoResultsBody: 'Try a different title or spelling. Adding a year, or a word like movie or TV series, can help.',
  searchByTitle: 'Try searching by title',
  searchByTitleBody: 'Search works best with a movie or TV title rather than a director, cast member, or creator name.',
  saveToWatchlist: 'Add to watchlist',
  // The status chip on a list title.
  watchStatus: { watching: 'Watching', watched: 'Watched', dnf: "Didn't finish", none: 'Not watched' },
  statusHeading: 'Status',
  allStatuses: 'All statuses',
  listProgress: (watched, total) => `${watched} of ${total} watched`,
  removeFromWatchlist: 'Remove from watchlist',
  // The same two actions with the title in them, for rows where several
  // bookmark buttons sit under each other and a bare label would repeat.
  /**
   * A card or row's spoken name when the button also shows words besides its
   * label (a kind badge, a year, a date): the label, then those words in the
   * order they appear, so saying what is on screen presses it (WCAG 2.5.3).
   * "Open Dune" on a card badged "Movie" becomes "Open Dune, Movie".
   */
  withShown: (label, ...shown) => [label, ...shown.filter(Boolean)].join(', '),
  addTitleToWatchlist: title => `Add ${title} to watchlist`,
  removeTitleFromWatchlist: title => `Remove ${title} from watchlist`,
  today: 'Today',
  tomorrow: 'Tomorrow',
  // Release countdowns (countdown.js): a tag, and a phrase after "Out" or "Streaming".
  released: 'Released',
  inDays: (n) => `${n} days`,
  inDaysPhrase: (n) => `in ${n} days`,
  outWhen: (when) => `Out ${when}`,
  streamingWhen: (when) => `Streaming ${when}`,
  yesterday: 'Yesterday',
  typeHeading: 'Media',
  genreHeading: 'Genre',
  fromTheArchive: 'From the archive',
  fromTheArchiveBadge: 'From the Archive',
  onThisDay: 'On This Day',
  watched: 'Watched',
  comingSoon: 'Coming Soon',
  inCinemas: 'In theaters',
  // TMDB's 10-point score, e.g. "Critics 7.8/10". Never a star glyph: stars
  // are the viewer's own 5-star ratings.
  criticsScore: (score) => `Critics ${score}/10`,
  // Watch-status actions. These live here rather than in mediaPanel because
  // three surfaces render them — the detail panel, the search rows and the
  // Watching list — and a per-surface copy is how the same label ends up
  // worded two ways. onboardingFlow.startWatchingArrow is a DIFFERENT concept
  // (the onboarding CTA, "begin using Plot"), so it stays where it is.
  markWatched: 'Mark watched',
  markUnwatched: 'Mark unwatched',
  markAllWatched: 'Mark all watched',
  startWatching: 'Start watching',
  stopWatching: 'Stop watching',
  couldNotCreateList: 'Could not create the list. Please try again.',
  removeFromList: 'Remove from list',
  addToList: 'Add to list',
};
