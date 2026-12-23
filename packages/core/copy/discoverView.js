import { CUSTOM_LISTS } from './customLists.js';
import { COMMON } from './common.js';

export const DISCOVER_VIEW = {
  mostAnticipatedTitle: 'Most Anticipated',
  mostAnticipatedSubtitle: 'Coming soon',
  nowOnStreamingTitle: 'Now on Streaming',
  nowOnStreamingSubtitle: 'Fresh from theaters, to rent or buy',
  upNext: 'Up next',
  startHere: 'Start here',
  startHereBody: 'Choose a show that’s airing now. We’ll show you when the next episode drops here.',
  findAiringShow: 'Find a show airing now',
  nothingUpcoming: 'Nothing coming up yet.',
  // Nov 19: with nothing new from their shows, offer tonight's pick instead
  // of another search (Decide, /tonight).
  nothingUpcomingBody: 'Your shows are between seasons right now. Want something to watch tonight instead?',
  pickForTonight: 'Pick something for me',
  refreshing: 'Updating…',
  offline: 'You’re offline',
  offlineBody: 'Reconnect to refresh upcoming episodes. Your saved shows are still safe.',
  loadError: 'We couldn’t load what’s next',
  loadErrorBody: 'There was a temporary problem. Nothing in your saved shows has changed.',
  retry: 'Try again',
  onThisDay: 'On this day',
  // plot's Picks takes turns between its cards.
  picks: {
    trendingTv: 'Trending TV',
    trendingMovie: 'Trending movie',
    cardsLabel: 'plot\'s Picks',
    // The visible heading: the plot logo is drawn, then these words follow it.
    afterLogo: '’s Picks',
    showCard: (n) => `Show card ${n}`,
  },
  // Only for a film that really came out on today's date in that year.
  releasedThisDay: (year) => `Released this day in ${year}.`,
  // The fallback when no notable film shares today's date: a well-liked film
  // from a recent year, labelled with MEDIA.fromTheArchive instead of "On this day".
  releasedIn: (year) => `Released in ${year}.`,
  // Customize Home: reorder or hide the shelves below the fixed cards.
  customize: {
    action: 'Customize',
    title: 'Customize Home',
    body: 'Drag shelves into the order you like, or hide the ones you never use. Up next and On this day always stay.',
    // Mobile has no drag; the arrows are the whole affordance.
    bodyArrows: 'Use the arrows to put shelves in the order you like, or hide the ones you never use.',
    moveUp: (name) => `Move ${name} up`,
    moveDown: (name) => `Move ${name} down`,
    dragHandle: (name) => `Drag to reorder ${name}`,
    show: (name) => `Show ${name}`,
    hide: (name) => `Hide ${name}`,
    hiddenTag: 'Hidden',
    reset: 'Reset to default',
    settingsHint: 'Reorder or hide the shelves on Home',
    saveError: 'That change didn’t save. Try again.',
    done: 'Done',
    shelvesTitle: 'Shelves',
    // Look: density and card style (profile.ui_prefs). Free.
    lookTitle: 'Look',
    densityLabel: 'Density',
    density: { comfy: 'Comfy', compact: 'Compact' },
    cardStyleLabel: 'Cards',
    cardStyle: { poster: 'Posters', list: 'List' },
    // Pinned shelves (profile.home_layout.pins). Premium.
    pinsTitle: 'Pinned',
    pinsBody: 'Pinned shelves sit at the top of Home.',
    pinsEmpty: 'Nothing pinned yet.',
    pinAction: 'Pin a shelf',
    pinPickerTitle: 'Pin a shelf',
    pinKinds: { watchlist: CUSTOM_LISTS.wantToWatch, list: 'Your lists', person: 'People you follow' },
    pinNothingToPin: 'Nothing left to pin.',
    pinLimit: (n) => `You can pin up to ${n} shelves.`,
    pinsLocked: 'Pinned shelves are part of Premium.',
    pinsUpgrade: COMMON.seePremium,
    unpin: (name) => `Unpin ${name}`,
    pinMoveUp: (name) => `Move ${name} up in pinned`,
    pinMoveDown: (name) => `Move ${name} down in pinned`,
    pinnedListEmpty: 'Nothing here yet.',
    pinnedPersonEmpty: 'Nothing new from them lately.',
    pinGone: 'No longer available',
    pinCancel: 'Cancel',
    // iPhone (Stage B Home's Customize sheet, and the Library's list menu).
    // A switch shows or hides a shelf; tapping a row opens the system action
    // sheet with these choices.
    bodyIphone: 'Choose which shelves show on Home. Tap a shelf to move it. The rest of Home stays where it is.',
    pinsBodyIphone: 'Pinned shelves sit at the top of Home. Tap one to move or unpin it.',
    moveUpAction: 'Move up',
    moveDownAction: 'Move down',
    unpinAction: 'Unpin',
    pinToHome: 'Pin to Home',
    unpinFromHome: 'Unpin from Home',
    listActions: (name) => `More for ${name}`,
  },
  // New Releases with nothing to show. ("Nothing new" also titles the import
  // summary in importView.js; a different concept that shares the words.)
  newReleasesEmpty: {
    title: 'Nothing new',
    filtered: 'Nothing matches right now. Try widening your filters.',
    none: 'Nothing has landed in the last 30 days. Check back soon.',
  },
  // Home's saved-titles shelf: the bottom of mobile Home, and the top of web
  // Home during the first run.
  savedToWatch: 'Saved to watch',
  // The line that leads mobile Home: how many of the last seven days had
  // something logged, and the streak (the one running now, else the best run).
  // Reads "4 nights this week · current streak 4" or "... · best streak 9";
  // with no streak yet, the first half alone. `streak` is streakFigure()'s result.
  weekLine: (nights, streak) => {
    const n = `${nights} ${nights === 1 ? 'night' : 'nights'} this week`;
    return streak ? `${n} · ${streak.kind} streak ${streak.days}` : n;
  },
  // Up next with nothing saved: three trending posters stand in for the shelf,
  // each with its bookmark, so the first saves happen in place.
  emptyUpNext: {
    body: 'Save three titles to build your plot. Start with what\u2019s trending.',
    searchLink: 'Search for something else',
  },
  // Home's recommendation shelves (recommendations.js). Built from TMDB's
  // per-title recommendations and the viewer's history, no AI.
  recommendations: {
    becauseTitle: (title) => `Because you watched ${title}`,
    // The shelf's name where the title does not fit: Customize Home, the page nav.
    becauseName: 'Because you watched',
    forYouTitle: 'Recommended for you',
    forYouSubtitle: 'Based on what you’ve watched and rated',
  },
  // The round floating entry to Just Decide, bottom right above the tab bar.
};
