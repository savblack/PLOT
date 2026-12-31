// Reference-only copy catalog for apps/website/index.html (the homepage —
// the largest and most section-heavy page on the site). Not imported by the
// HTML — see copy/common.js for how this catalog is used.
//
// Split into one const per on-page section, in source order, since the page
// is long and sections don't share much vocabulary.

export const META = {
  title: 'Plot · Your Personal Media Library',
  description: "Plot is your personal media library: every movie, show, anime, book, manga and game you love, have finished, or want to get to next, kept in one place that's yours.",
  ogImageAlt: 'Plot: your personal media library',
};

export const HERO = {
  headline: 'Your personal media library.',
  sub: 'Every movie, show, anime, book, manga and game you love, have finished, or can’t wait for. Kept in one place that’s yours.',
  cta: 'Create a free account', // 'Sign up free' on phones, where the long label leaves no room to type
  note: 'Free to start. Your library starts here.',
  // Try before sign-up (js/try-list.js), shown instead of the two lines above
  // for everyone since 2026-12-13. The two above remain as the fallback.
  tryList: {
    cta: 'Search',
    note: 'Add a few titles to start your Plot. Sign up free to keep them.',
    add: '+ Add',
    added: '✓ Added',
    noMatches: 'No matches. Try another title.',
    trayCount: 'Your list · {count} titles', // "1 title" for one
    save: 'Save my list',
    fullTitle: 'That’s 5. Want more?',
    fullSub: 'Sign up free to keep adding.',
    fullCta: 'Sign up free',
    addLabel: 'Add {title} to your list',
    removeLabel: 'Remove {title} from your list',
  },
  // "Up next": a fan of three posters with a notification over them. Titles
  // and dates come from /api/discover at runtime; these are the patterns.
  upNext: {
    // The status comes from the title's own data: "In theaters now" or
    // "New in theaters" (released in the last 14 days) for films,
    // "Trending this week" or "New series" (premiered in the last 30 days) for shows.
    label: 'Up next · {status}',
    notificationTitle: '{title} is in theaters now',
    notificationText: "It's on your watchlist, so we let you know.",
  },
};

// The one-screen section after the hero: headline, sub, and the sample
// diary cards beside it. "remember" is the pink word in the headline.
export const MEMORIES = {
  headline: 'Review, rate, remember.',
  sub: 'Reviews for the thoughts worth sharing. Private notes just for you.',
  subStrong: 'Plot keeps both safe, and always yours.',
  privateNoteLabel: 'Private note',
  // Sample diary content on the cards (illustrative, not a real user's).
  // Three diary states: rating only, rating + review, and review + private note.
  // The private note cycles through privateNotes on the site.
  cards: [
    { title: 'Severance', date: 'Apr 2', rating: 5 },
    { title: 'Perfect Days', date: 'Sep 14', rating: 5, review: 'Still thinking about it.' },
    { title: 'The Bear', date: 'Jul 3', rating: 3, review: 'Too stressful for me.' },
  ],
  privateNotes: [
    'Reminder to notice the light more.',
    'Bf’s favorite. Now mine too.',
    'Mom cried. Then I did.',
    'Watched alone. Didn’t feel alone.',
  ],
};

// Never miss a drop: the "Coming up" card fills from /api/discover movie/upcoming.
export const DROPS = {
  headline: 'Every release date, in one place.',
  body: 'Save what you’re waiting for and Plot notifies you the day it’s out, in theaters or streaming.',
  note: 'Premium puts them in the calendar you already use.',
  cardTitle: 'Coming up',
  cardSub: 'From your watchlist',
  saved: 'On your list',
  save: '+ Save',
  inTheatersNow: 'In theaters now',
  inTheatersOn: 'In theaters {date}',
};

// Bring your history. The app imports from more sources than this (TV Time,
// IMDb, Simkl, Plex too); these four are the ones the site names, the same
// four as about.js. Change both together.
export const IMPORT = {
  headline: 'Bring your whole history with you.',
  body: 'Coming from Letterboxd, Trakt, Netflix or TMDB? Import your ratings, reviews, watchlist and watch history. It’s free on every plan.',
  cardTitle: 'Your watch history',
  cardSub: 'All of it, in one place',
  // Sample result on the card (illustrative).
  resultTitle: '1,284 titles are on your Plot',
  resultSub: '412 ratings · 96 reviews · 58 on your watchlist',
};

export const LISTS = {
  headline: 'Lists only you could make.',
  body: 'By decade, director, mood or the person you watch with. Share them, or keep them just for you.',
  // Each name matches the TMDB set that fills its cover (data-src in index.html).
  cards: [
    { name: 'Date night', count: '14 titles', visibility: 'Private', source: 'Top-rated romance' },
    { name: 'This week’s must-sees', count: '23 titles', visibility: 'Public', source: 'Trending this week' },
    { name: 'Horror night', count: '9 titles', visibility: 'Shared', source: 'Top-rated horror' },
  ],
};

// Premium: headline and price on one line, one wide tile (smart lists), one line for the
// rest. The other tiles sold features cut on 2 Dec 2026. The markup is in
// index.html; /pricing has the longer version (copy/plans.js).
export const PREMIUM = {
  headline: 'Everything you track. One place.',
  tiles: [
    { title: 'Make as many lists as you like.', body: 'Your first five lists are free, including smart lists. Premium removes the limit.' },
  ],
  price: '$2/mo, billed $24 yearly. 4 months free.',
  alsoLabel: 'Also in Premium',
  also: 'all your media together and release dates in your calendar app.',
};

// Plot mobile, coming soon: one line, with the launch waitlist form opening
// under the link (posts with list: 'mobile-app').
export const APP = {
  line: 'The iPhone app is coming.',
  link: 'Get an email when it lands',
  notifyCta: 'Notify me',
  // The waitlist is double opt-in: the address joins once the emailed link is confirmed.
  notifySuccess: 'Check your inbox. Open the link we just sent to confirm your spot.',
};

// Replaces "Built by a solo developer" and its Ko-fi button.
export const INDIE = {
  headline: 'Independent. Built to stay that way.',
  body: 'Enjoying Plot? Back it with Premium to keep it going.',
  pills: ['No ads', 'No investors', 'Free plan, forever'],
  cta: 'Start tracking',
  premiumCta: 'See Premium', // links to /pricing
  story: 'Read the story',
};

// Live ticker along the bottom of the page — category labels only, titles are
// pulled live from TMDB (or this hardcoded fallback list if that call fails).
export const TICKER = {
  badge: 'Live',
  categories: {
    trendingNow: 'Trending Now',
    inCinemas: 'In Cinemas',
    comingSoon: 'Coming Soon',
    topRatedTv: 'Top Rated TV',
  },
  fallbackTitles: {
    trendingNow: ['Sinners', 'Thunderbolts', 'Novocaine', 'A Working Man', 'The Amateur', 'Black Bag'],
    comingSoon: ['Mission: Impossible – The Final Reckoning', 'Lilo & Stitch', 'Jurassic World Rebirth'],
    topRatedTv: ['Adolescence', 'Severance', 'The White Lotus', 'Landman', 'Paradise'],
  },
};
