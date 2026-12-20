// Just Decide (Premium): the tonight picker, movies and TV. Four questions,
// a filters panel, and a sentence that fills in as the viewer answers. No
// claims about playback or tailored recommendations: results are "the plot
// lines you asked for", i.e. the viewer's own answers.

// The shortlist's smart list button. Also the smart lists builder's Create
// (copy/smartLists.js reads it from here, so the two never drift).
const CREATE_SMART_LIST = 'Create smart list';

import { MEDIA } from './media.js';

export const TONIGHT_PICKER = {
  // Title comes from the nav label (Just Decide); this is the page subline.
  progress: (step, total) => `Question ${step} of ${total}`,

  steps: {
    type: {
      title: 'What are you watching tonight?',
      shortTitle: 'Movie or show',
    },
    length: {
      movieTitle: 'How long have you got?',
      tvTitle: 'How much of a commitment?',
      shortTitle: 'How long',
    },
    kind: {
      title: 'What kind of story?',
      subline: 'Pick as many as you like, or skip this one.',
      shortTitle: 'What kind',
    },
    quality: {
      title: 'How new, how good?',
      subline: 'Both are optional. Leave them on Any for the widest pick.',
      shortTitle: 'How new, how good',
    },
  },

  mediaTypes: {
    movie: { label: 'A movie', hint: 'One sitting, done tonight' },
    tv: { label: 'A show', hint: 'Something to start tonight' },
  },
  runtimes: (minutes) => ({ 90: 'Under 90 min', 120: 'Under 2 hours', 150: 'Under 2½ hours' }[minutes] ?? 'Any length'),
  tvFormatLabel: 'Format',
  tvFormats: {
    any: 'Anything',
    miniseries: 'Mini-series',
    oneSeason: 'One season',
    multiSeason: 'A few seasons',
  },
  episodeLabel: 'Episode length',
  episodeRuntime: (minutes) => (minutes ? `Up to ${minutes} min` : 'Any length'),
  showAllGenres: (n) => `Show all ${n} genres`,
  showFewerGenres: 'Show fewer genres',
  eraLabel: 'Released',
  eras: {
    any: 'Any time',
    recent: 'Last few years',
    '2010s': '2010s',
    '2000s': '2000s',
    '1990s': '1990s',
    classic: 'Before 1990',
  },
  scoreLabel: 'Critics’ score',
  score: (min) => (min ? `${min}+` : 'Any'),
  scoreHint: 'Out of 10. Higher scores mean fewer, better-known picks.',

  back: 'Back',
  next: 'Next',
  anyAnswer: 'Any',

  filtersTitle: 'Filters',
  filtersNone: 'None',
  onlyServices: 'Only on my services',
  onlyServicesMissing: 'Add your services in Settings to use this',
  onlyWatchlist: 'Only from my watchlist',
  onlyWatchlistMissing: (type) => (type === 'tv'
    ? 'Save a show to your watchlist to use this'
    : 'Save a movie to your watchlist to use this'),
  hideKids: 'Hide kids and family',
  languageLabel: 'Original language',
  languages: {
    any: 'Any',
    en: 'English',
    fr: 'French',
    es: 'Spanish',
    ko: 'Korean',
    ja: 'Japanese',
    hi: 'Hindi',
    it: 'Italian',
    de: 'German',
  },
  summary: {
    services: 'My services',
    watchlist: 'My watchlist',
    noKids: 'No kids or family',
  },

  // The sentence. Filled parts come from answers; placeholders are shown
  // greyed out until answered.
  sentence: {
    start: 'Find me',
    // While picks load, the same sentence reads "Finding a movie…".
    finding: 'Finding',
    type: { movie: 'a movie', tv: 'a show' },
    tvFormat: {
      miniseries: 'a mini-series',
      oneSeason: 'a one-season show',
      multiSeason: 'a show with a few seasons',
    },
    runtime: (minutes) => ({ 90: 'under 90 min', 120: 'under 2 hours', 150: 'under 2½ hours' }[minutes]),
    anyLength: 'any length',
    // A typed subject, in the viewer's own words ("about zoos").
    about: (subject) => `about ${subject}`,
    // A title they asked for more like ("like Succession").
    like: (title) => `like ${title}`,
    episodes: (minutes) => `with episodes under ${minutes} min`,
    anyKind: 'any kind',
    // Joins the length to the chosen genres: "under 2 hours, that’s funny or tense".
    thats: 'that’s',
    or: 'or',
    era: {
      recent: 'from the last few years',
      '2010s': 'from the 2010s',
      '2000s': 'from the 2000s',
      '1990s': 'from the 1990s',
      classic: 'from before 1990',
    },
    rated: (min) => `rated ${min}+`,
    inLanguage: (name) => `in ${name}`,
    onServices: 'on my services',
    fromWatchlist: 'from my watchlist',
    // Joins the last two of a list: "funny, tense and cozy".
    and: 'and',
  },

  // Under the top pick (Nov 19): why it was picked, in the viewer's answers,
  // and where it streams. pickReason / pickWhereToWatch in tonightPicker.js.
  reason: {
    asked: (list) => `You asked for ${list}.`,
    // A typed subject or title on its own needs a noun in front
    // ("You asked for something about zoos.", "something like Succession").
    something: (rest) => `something ${rest}`,
    onWatchlist: 'It’s on your watchlist.',
  },
  whereToWatch: {
    streaming: (names) => `Streaming on ${names}`,
    none: 'Not on a streaming service in your region',
  },

  // Smart lists from the shortlist (A1): saves the answers, not the picks.
  // Save search keeps the snapshot; this keeps looking.
  createSmartList: CREATE_SMART_LIST,
  createSmartListHint: 'Save the answers. The list finds new matches.',

  yourRequest: 'Your request',
  questionsTitle: 'Questions',
  surpriseMe: 'Surprise me',
  // Desktop side card: Pick sits under the last question, so the card offers "Or [Surprise me]".
  orSurprise: 'Or',
  go: 'Pick',

  // Time of day in the viewer's local time: 3:30pm to midnight is night.
  heading: { night: 'Tonight, sorted', day: 'Your shortlist' },
  // Save the picks for a request, listed under the questions.
  save: 'Save search',
  saved: 'Saved',
  saveLabel: 'Save these picks',
  savedLabel: 'Saved. Tap to remove from saved searches',
  savedTitle: 'Saved searches',
  savedAll: (n) => `Show all ${n}`,
  savedFewer: 'Show fewer',
  savedMeta: (count, date) => `${count} ${count === 1 ? 'pick' : 'picks'} · ${date}`,
  removeSaved: (label) => `Remove saved search: ${label}`,
  topPick: 'Top pick',
  onYourWatchlist: 'On your watchlist',
  spinAgain: 'Pick another',
  changeOptions: 'Edit',
  // Under the Top pick: hand it to the person you're choosing with.
  sendPick: 'Send to someone',
  minutes: (n) => (n >= 60 ? `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, '0')}m` : `${n} min`),
  episodeMinutes: (n) => `${n} min episodes`,
  seasons: (n) => (n === 1 ? '1 season' : `${n} seasons`),
  miniseries: 'Mini-series',
  score10: (n) => MEDIA.criticsScore(n.toFixed(1)),

  emptyTitle: 'Nothing fits those answers',
  emptyBody: 'Try more time, fewer genres, or turn off a filter.',
  loadError: 'Could not reach TMDB. Try again in a moment.',

  // The upgrade pop-up. Free viewers answer every question; Pick and Surprise
  // me open this over blurred placeholder picks. No result counts: tight
  // answers can return fewer than five.
  gate: {
    label: 'plot Premium',
    brand: 'plot',
    premium: 'Premium',
    title: 'That was today’s free pick.',
    body: 'Want another? Premium gives you a shortlist every time you ask. Less deciding, more watching.',
    benefits: [
      { title: 'A shortlist, every time you ask', body: 'Answer a few quick questions and get a shortlist that fits your mood.' },
      { title: 'Only what you can watch', body: 'Limit picks to your streaming services, your watchlist, or both.' },
      // A5 (smart lists canvas): the one new line. `isNew` draws the New tag.
      { title: 'Create smart lists that keep finding matches', body: 'Save your answers as a smart list. New matches turn up on their own.', isNew: true },
      { title: 'Can’t decide? Surprise me', body: 'One tap, one pick. Regenerate if it isn’t the one.' },
    ],
    newTag: 'New',
    close: 'Close',
    locked: 'Premium feature',
  },

  // Nov 2026: the page opens on shelves of ready answers (tonightShelves.js).
  // The chips set the same options the questions used to, and narrow every
  // shelf at once. "Pick one for me" runs the picker on those options.
  pickForMe: 'Pick one for me',
  // Nov 14 (round 3A): one card, one button, the rest behind links.
  moodTitle: 'What are you in the mood for?',
  // Dec 2026: the same request, typed as a sentence (core pickerFromText.js;
  // iPhone and web). The placeholder is an example, so it names things the
  // field can read: a mood, movie or show, a length.
  describe: {
    label: 'Describe what you want to watch',
    placeholder: 'Describe it, like a funny movie under 2 hours',
    working: 'Working it out',
    notUnderstood: 'We couldn’t work that out. Try a mood, a length or a decade, like “a scary show from the 90s”.',
    // Home's describe field (Stage B, iPhone): the examples above the keyboard,
    // and what the round button and the field's cross say to a screen reader.
    tryLabel: 'Try',
    suggestions: ['Something to cheer me up', 'A scary show from the 90s', 'A documentary under 90 minutes'],
    go: 'Find matches',
    clear: 'Clear your request',
  },
  moreShelves: 'See more shelves',
  fewerShelves: 'Show fewer shelves',
  chips: {
    movies: 'Movies',
    shows: 'TV',
    // Nov 16: the card's labelled rows (tonightShelves.js MOODS, moodRows).
    rows: { mood: 'Mood', where: 'Where', other: 'Other' },
    moods: {
      funny: 'Funny',
      romantic: 'Romantic',
      gripping: 'Gripping',
      scary: 'Scary',
      moving: 'Moving',
      adventurous: 'Adventurous',
      mindBending: 'Mind-bending',
      trueStory: 'True story',
      animated: 'Animated',
    },
    clearAll: 'Clear all',
    // The chip for a typed subject. Pressing it takes the subject off.
    about: (subject) => `About ${subject}`,
    // The chip for "like Succession". The year says which title was found.
    like: (title, year) => (year ? `Like ${title} (${year})` : `Like ${title}`),
    // A chosen score in the phone's one-line filter summary.
    ratedMin: (min) => `Rated ${min}+`,
  },
  shelves: {
    watchlist: 'From your watchlist',
    short: { movie: 'Under 2 hours', tv: 'Short episodes' },
    shortNote: { movie: 'Done before it gets late.', tv: 'One or two before bed.' },
    light: 'Something light',
    gripping: 'Something gripping',
    services: 'On your services',
    popular: 'Popular right now',
    servicesLocked: 'Premium also finds titles on your services that you haven’t saved yet.',
    empty: 'Nothing fits yet. Turn off a chip, or save a few titles to your watchlist.',
    emptyWatchlist: 'Save a few titles and they’ll show up here, sorted for tonight.',
    // Free, nothing saved fits: the day's free pick comes before the Premium shelf.
    freePickFirst: 'Nothing on your watchlist fits these filters. Your free daily pick looks beyond it.',
  },
};

// A feeling word per TMDB genre id, shown under the genre on question 3 and
// used in the sentence ("funny or tense"). Ids are TMDB's fixed genre ids
// (the catalog getGenreCatalog returns), not title ids.
export const GENRE_MOODS = {
  28: 'Explosive',
  12: 'Adventurous',
  16: 'Animated',
  35: 'Funny',
  80: 'Gripping',
  99: 'True story',
  18: 'Moving',
  14: 'Magical',
  36: 'Historical',
  27: 'Scary',
  10402: 'Musical',
  9648: 'Puzzling',
  10749: 'Romantic',
  878: 'Mind-bending',
  10770: 'Made for TV',
  53: 'Tense',
  10752: 'Hard-hitting',
  37: 'Frontier',
  10759: 'Action-packed',
  10765: 'Otherworldly',
  10768: 'Hard-hitting',
  10764: 'Unscripted',
};
