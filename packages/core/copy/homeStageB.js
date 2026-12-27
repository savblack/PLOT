// Stage B Home (Figma "Stage B / Home", Dec 2026). Shared by web and iPhone so
// both say the same thing. Shown only.
//
// A string another catalog module already owns is read from there, never
// retyped here.

import { COMMON } from './common.js';
import { DISCOVER_VIEW } from './discoverView.js';
import { EPISODE_ALERTS } from './episodeAlerts.js';
import { FINISHING_TOUCHES } from './finishingTouches.js';
import { MEDIA_PANEL } from './mediaPanel.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { TONIGHT_PICKER } from './tonightPicker.js';


/** "Max", "Max and Netflix", "Max, Netflix and Apple TV+". */
const joinNames = (names) => (names.length <= 1
  ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export const HOME_STAGE_B = {
  // The Home heading stands alone for every account: no line above or below
  // it (Savannah, 23 Dec 2026).
  greeting: {
    morning: (name) => (name ? `Good morning, ${name}.` : 'Good morning.'),
    afternoon: (name) => (name ? `Good afternoon, ${name}.` : 'Good afternoon.'),
    evening: (name) => (name ? `Good evening, ${name}.` : 'Good evening.'),
  },

  setup: {
    // Reworded so each line says what you get, not what to do (Savannah, 27 Dec 2026).
    title: 'Make it yours',
    body: 'Three steps, about two minutes. Home fills in as you go.',
    progress: (done, total) => `${done} of ${total} done`,
    progressShort: (done, total) => `${done} of ${total}`,
    // iPhone's card shows one step at a time (Savannah, 27 Dec 2026).
    stepOf: (n, total) => `Step ${n} of ${total}`,
    dismiss: 'Close setup',
    done: COMMON.done,
    stepNumber: (n) => `Step ${n}`,
    steps: {
      titles: {
        // No number to reach (Savannah, 27 Dec 2026): one title ticks the step.
        title: 'Add something you love',
        action: 'Find a title',
        subDone: (count) => `${count} added. Every one sharpens your picks`,
        // Each open step says what you get for doing it (Savannah, 27 Dec 2026).
        subOpen: 'One title is enough to start your picks',
        subOpenSearch: 'Search for one. It’s enough to start your picks',
      },
      services: {
        title: 'Tell us what you stream',
        action: 'Pick services',
        sub: 'We’ll show what’s on the apps you pay for',
        subDone: (n) => `${n} ${n === 1 ? 'service' : 'services'} picked. Change them anytime`,
      },
      alerts: {
        // The step's own heading; the button elsewhere still says "Turn on alerts".
        title: 'Never miss a release',
        action: EPISODE_ALERTS.promptAction,
        sub: 'A heads-up the day new episodes land',
        subDone: 'Alerts are on. We’ll only ping you for your titles',
        error: 'Couldn’t turn on alerts. Try again.',
      },
    },
    searchPlaceholder: 'Search movies, shows and anime…',
    searchLabel: 'Search for a title to add',
    add: COMMON.add,
    added: 'Added to your list',
    addTitle: (title) => `Add ${title}`,
    noResults: 'No titles found. Try another spelling.',
    searchError: 'Search didn’t load. Try again.',
    importLead: 'Have a history elsewhere?',
    importLink: 'Bring it over from Letterboxd, Trakt, Netflix or TMDB.',
  },

  services: {
    title: 'Pick your services',
    body: ONBOARDING_FLOW.services.subtitle,
    save: 'Save services',
    saving: COMMON.saving,
    loadError: 'We couldn’t load services right now. Try again in a moment.',
    saveError: 'Couldn’t save your services. Try again.',
    retry: 'Load services again',
  },

  upNext: {
    title: DISCOVER_VIEW.upNext,
    // Fits a mixed shelf (23 Dec 2026): a book or game is moved on from its own page, not one tap.
    subReturning: 'Everything you’re in the middle of',
    subNew: (n) => `From the ${n === 1 ? 'title' : `${n} titles`} you just added`,
    subNewShort: 'From the titles you just added',
    episode: (season, episode) => `S${season} E${episode}`,
    nextEpisode: EPISODE_ALERTS.nextEpisode,
    minutes: (n) => `${n} min`,
    onWatchlist: TONIGHT_PICKER.onYourWatchlist,
    ready: 'Ready when you are',
    markEpisode: (title, season, episode) => `Mark season ${season} episode ${episode} of ${title} watched`,
    markWatched: (title) => `Mark ${title} watched`,
    markError: FINISHING_TOUCHES.steps.progress.saveError,
    // A book, game or anime under way: "Reading · 42%".
    mediaMeta: (status, percent) => [status, percent == null ? '' : `${percent}%`].filter(Boolean).join(' · '),
  },

  becauseSaved: {
    title: (name) => `Because you saved ${name}`,
    // No icon named: web's shelf button is a plus, iPhone's a bookmark.
    sub: 'Save anything that looks good. Each one sharpens your picks.',
  },
  popular: {
    title: 'Popular this week',
    sub: 'Save anything that looks good.',
  },
  outThisWeek: {
    meta: (kind, label, day) => [kind, label, day].filter(Boolean).join(' · '),
    title: 'Out this week',
    subServices: (names) => `On ${joinNames(names)}`,
    subPlain: 'From your lists',
  },
  becauseLoved: {
    title: (name) => `Because you loved ${name}`,
    sub: 'More like the things you rate highly',
    seeAll: MEDIA_PANEL.moreLikeThis,
  },

  // The phone's full-screen Up next feed (Figma "Home feed"): one card at a
  // time, swipe up for the next, and past the last one the Home page.
  feed: {
    // `matches` holds the answers to a typed request (the describe field above the menu).
    tabs: { upNext: 'Up next', moreLikeThis: 'More like this', matches: 'Matches' },
    watched: 'Watched',
    save: 'Save',
    saved: 'Saved',
    share: 'Share',
    more: 'More',
    counter: (n, total) => `Up next ${n} of ${total}`,
    pickCounter: (n, total) => `Pick ${n} of ${total}`,
    counterLast: (n, total) => `Up next ${n} of ${total} · swipe up for more`,
    backToFeed: 'Up next',
    backToFeedLabel: 'Back to your Up next cards',
    open: (title) => `Open ${title}`,
  },
  // The phone's Home page under the Up next cards (Figma "Home page").
  page: {
    caughtUp: { title: 'All caught up', body: 'Nothing left to watch next. Nice.' },
    badges: { forYou: 'For You', library: (n) => `Library · ${n} saved`, onThisDay: 'On this day', calendar: (n) => `Calendar · ${n} out this week` },
    because: (name, stars) => `Because you rated ${name} ${stars} stars.`,
    watched: 'Watched',
    // "Seen it" until 26 Dec 2026 (Savannah: "Watched" for movies and TV).
    seenIt: ONBOARDING_FLOW.pick5.seen,
    save: 'Save',
    notForMe: 'Not for me',
    addToList: 'Add to list',
    share: 'Share',
    details: 'Details',
    // Remind me turns on the alert for new episodes and release days (the same one as the
    // "Turn on alerts" step), so the title, already on a list, tells you when it is out.
    remind: 'Remind me',
    reminderSet: 'Reminder set',
    reminderBody: (title) => `We will remind you when ${title} is out.`,
    reminderError: 'Could not turn on reminders. Try again.',
    percentWatched: (n) => `${n}% watched`,
    releasedThisDay: (year) => `Released this day in ${year}.`,
    topTv: { title: 'Top TV right now', sub: 'The shows everyone is watching' },
    cinema: { title: 'Movies of the moment', sub: 'The films everyone is talking about' },
    // Renamed from "Top 20 this week / Worldwide, ranked" (Savannah, 26 Dec 2026).
    weekly: { title: 'Global Top 20', sub: 'This week worldwide' },
    streaming: { title: 'Now on streaming', sub: 'Just left cinemas, now to rent or buy' },
    anticipated: { title: 'Most anticipated', sub: 'Coming soon' },
    captions: { tv: 'TV', movie: 'Movie', rentOrBuy: 'Movie · Rent or buy', comingSoon: 'Movie · Coming soon' },
    // The web Home's Library and Calendar panels (Figma "Proposal / Web Home"). The Library
    // panel is about what is saved for later: what is in progress is Up next's job.
    saved: {
      title: 'Your library',
      sub: (n) => `${n} saved`,
      heading: 'Saved for later',
      body: (n) => `${n} on your want to watch list, ready when you are.`,
      open: 'Open library',
    },
    // A day with no release invites you to add one: the card opens a list of what is out that day.
    week: {
      title: 'This week on your calendar',
      sub: 'Releases from your list',
      nothingOut: 'Nothing out',
      addOne: 'Add a release',
      addOneFor: (day) => `Add a show or movie for ${day}`,
      // The list that opens from an empty day.
      onDay: {
        title: (day) => `Coming out ${day}`,
        sub: 'Popular releases for this day. Save one and it is on your calendar.',
        empty: 'Nothing big is out that day.',
        search: 'Search instead',
        loadError: 'Could not load releases.',
        retry: 'Try again',
        saved: 'Saved',
      },
      open: 'Open calendar',
    },
    charts: {
      title: 'Top 10 by platform',
      sub: 'Official chart for your region',
      // The banner on the chart until services are picked (iPhone; Savannah, 27 Dec 2026).
      customize: {
        body: 'These are the most popular platforms. Pick the ones you want to see.',
        action: 'Customize',
      },
      tv: 'TV',
      movies: 'Movies',
      movie: 'Movie',
      rowSub: (kind) => `${kind} · in the top 10`,
    },
  },

  forYou: {
    eyebrow: 'For You',
    want: ONBOARDING_FLOW.pick5.want,
    saved: TONIGHT_PICKER.onYourWatchlist,
    next: 'Next pick',
    nextMobile: 'Keep swiping',
    keyHint: 'Or press the right arrow key',
    because: (name) => `Because you watched ${name}.`,
    popular: 'Popular this week.',
    onService: (service) => `on ${service}, one of your services.`,
    peek: 'More picks behind this one',
    open: (title) => `Open ${title}`,
  },

  save: (title) => `Save ${title}`,
  unsave: (title) => `Remove ${title} from your watchlist`,

  // Home before it has loaded, and with nothing to show (Figma "States / Home").
  // The words for a load that failed are shared: STATE_STAGE_B.error.
  states: {
    loading: 'Loading Home',
    empty: {
      title: 'Nothing here yet',
      body: 'Save something you want to watch and Home fills in.',
      action: 'Find something',
    },
  },
};
