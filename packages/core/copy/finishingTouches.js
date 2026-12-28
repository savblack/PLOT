// "Finishing touches": the first-run card on Home after onboarding (Oct 2026
// redesign). Shared with mobile so both apps say the same thing. Words that
// differ by region (favourite) are passed in from spelling.js by the caller,
// never hardcoded here.

import { COMMON } from './common.js';

export const FINISHING_TOUCHES = {
  title: 'Finishing touches',
  count: (done, total) => `${done} of ${total}`,
  progressLabel: (done, total) => `${done} of ${total} done`,
  expand: 'Expand finishing touches',
  collapse: 'Collapse finishing touches',
  done: 'Done',
  notDone: 'Not done',

  steps: {
    watchlist: {
      title: 'Start your watchlist',
      sub: (n) => `${n} ${n === 1 ? 'title' : 'titles'} saved`,
    },
    // The watchlist step is already ticked by the onboarding picks, so this
    // is the step that asks where they actually are in a show.
    progress: {
      title: 'Mark where you’re up to',
      sub: (title) => `Tick the last episode of ${title} you’ve seen.`,
      cta: 'Tick episode',
      doneSub: 'You logged where you are',
      traktDoneSub: 'Brought over from Trakt',
      sheetSub: (title) => `Tick the last episode of ${title} you’ve seen.`,
      tickEpisode: (episode, name) => (name ? `Tick episode ${episode}, ${name}` : `Tick episode ${episode}`),
      saveError: 'Couldn’t save that. Try again in a moment.',
    },
    friends: {
      title: 'Find your people',
      sub: 'Follow friends and see what they’re watching.',
      cta: 'Find friends',
      doneSub: (n) => `Following ${n} ${n === 1 ? 'person' : 'people'}`,
    },
    import: {
      title: 'Bring your history over',
      sub: 'From Letterboxd, Trakt, Netflix or Plex.',
      cta: COMMON.import,
      doneSub: 'History imported',
    },
    people: {
      // `favourites` is the region-spelled plural from favoriteWords().pluralLower.
      title: (favourites) => `Follow your ${favourites}`,
      sub: 'Be the first to know what they do next.',
      cta: 'See who',
      doneSub: (name, more) => (more > 0 ? `Following ${name} and ${more} more` : `Following ${name}`),
    },
  },

  friendsSheet: {
    title: 'Find your people',
    sub: 'Follow a few people to see what they’re watching.',
    follow: 'Follow',
    following: 'Following',
    requested: 'Requested',
    empty: 'No suggestions yet. Search for a friend by name or username.',
    search: 'Search for people',
    loadError: 'We couldn’t load suggestions. Try again in a moment.',
  },

  importSheet: {
    title: 'Bring your history over',
    sub: 'Pick where you’ve been tracking. Your ratings come too.',
  },

  peopleSheet: {
    title: (favourites) => `Follow your ${favourites}`,
    sub: 'Their new work lands in Your people, and you hear on release day.',
    previewLabel: 'Preview',
    previewTitle: 'Your people',
    previewAlert: (title, name) => `Out today: ${title}, from ${name}`,
    previewAlertLead: 'Out today:',
    fromWatchlist: 'From your watchlist',
    empty: 'Save a few titles and we’ll suggest the actors and directors behind them.',
  },

  // ── Home's top card (22 Dec 2026, @plot/core/homeTopCards.js) ──
  // Only the steps still to do, each one a row that opens the place to do it.
  // The card goes when the last one is done. The import step's title is
  // steps.import.title above, read from there, not retyped.
  card: {
    left: (n) => (n === 1 ? 'One thing left to make Plot yours.' : `${n} things left to make Plot yours.`),
    steps: {
      watchlist: { title: 'Save something to watch', sub: 'Search for a movie or show, then tap Save.' },
      progress: { title: (title) => `Mark where you’re up to in ${title}`, sub: 'So Plot knows which episode is next.' },
      import: { sub: 'From Letterboxd, Trakt, Netflix, TMDB and more.' },
    },
  },

  close: 'Close',
  ready: 'Your Plot is ready',
  readyBody: 'All done. Enjoy the show.',
  nice: 'Nice',
};
