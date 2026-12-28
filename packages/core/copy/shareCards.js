// Copy for the share cards and the sheet that offers them. Shared by web and
// mobile so the image says the same thing wherever it was made.
// No em dashes in anything user-facing.

import { INSIGHTS_VIEW } from './insightsView.js';

export const SHARE_CARDS = {
  // The sheet
  sheetTitle: 'Share a card',
  post: 'Post',
  story: 'Story',
  previousCard: 'Previous card',
  nextCard: 'Next card',
  cardOf: (n, total) => `Card ${n} of ${total}`,
  caption: 'Caption',
  copyImage: 'Copy image',
  download: 'Download',
  shareToX: 'Share to X',
  shareToThreads: 'Share to Threads',
  instagramStory: 'Instagram Story',
  share: 'Share',
  // The phone sheet has two controls. Web keeps the per-network bar above.
  shareAction: 'Share…',
  saveToPhotos: 'Save to Photos',
  working: 'Making the image',
  copied: 'Image copied. Paste it into your post.',
  copiedOnly: 'Image copied.',
  downloaded: 'Saved.',
  savedForStory: 'Saved. Add it to your story from Instagram.',
  openX: 'Open X',
  openThreads: 'Open Threads',
  failed: 'Could not make the image. Try again.',
  clipboardUnavailable: 'Your browser cannot copy images. Download it instead.',
  // Locked cards
  locked: 'Not yet',
  unlockTitles: (have, needed) => `Log ${needed} titles this year to unlock. ${have} of ${needed}.`,
  unlockStreak: (needed) => `Watch on ${needed} days in a row to unlock.`,
  unlockTop5: (have, needed) => `Pick ${needed} for your Top 5 to unlock. ${have} of ${needed}.`,
  unlockMonth: (have, needed, monthName) => `Log ${needed} titles in ${monthName} to unlock. ${have} of ${needed}.`,
  unlockActivity: (have, needed) => `Watch on ${needed} different days to unlock. ${have} of ${needed}.`,
  unlockCrowd: (have, needed) => `Rate ${needed} titles to unlock. ${have} of ${needed}.`,
  unlockGenres: (have, needed) => `Log ${needed} titles to unlock. ${have} of ${needed}.`,
  unlockPerson: (have, needed) => `Watch ${needed} titles with the same actor to unlock. ${have} of ${needed}.`,
  // Entry points
  shareAsCard: 'Share as a card',
  shareACard: 'Share a card',
  loadingCards: 'Getting your cards ready',
  shareCardAria: (what) => `Share ${what} as a card`,
  // On the cards themselves
  site: 'theplot.tv',
  // The name at the card's foot, as a word with a capital (Savannah, 26 Dec
  // 2026). The large faint mark behind the card is still the drawn logo.
  brand: 'Plot',
  // The watching type card says what the Insights page says above the type.
  typeTitle: (basis, year) => (basis === 'year' ? INSIGHTS_VIEW.typeHeadingYear(year) : INSIGHTS_VIEW.typeHeading),
  highlightsTitle: (year, isCurrentYear) => (isCurrentYear ? `Your ${year} so far` : `Your ${year}`),
  titlesWatched: 'titles watched',
  onScreen: 'on screen',
  topGenre: 'most watched genre',
  averageRating: 'average rating',
  streakTitle: 'Watch streak',
  days: 'DAYS',
  top5Title: (owner, kind) => `${owner ? `${owner} ` : ''}Top 5 ${kind === 'tv' ? 'TV series' : 'movies'}`,
  top5Short: (owner) => `${owner ? `${owner} ` : ''}Top 5`,
  kindMovies: 'Movies',
  kindTv: 'TV',
  monthWrapTitle: (monthName) => `${monthName}, wrapped`,
  activityTitle: 'Your watch activity',
  bestDay: (label, n) => `Best day: ${label}, ${n} ${n === 1 ? 'title' : 'titles'}`,
  crowdTitle: 'You vs the crowd',
  crowdAcross: (n) => `across ${n} rated titles`,
  crowdWord: { kinder: 'KINDER', harsher: 'HARSHER', inStep: 'IN STEP' },
  genresTitle: 'Your go-to genres',
  personTitle: 'Your person this year',
  rowTitles: 'Titles',
  rowBestNight: 'Best night',
  rowFiveStars: 'Five stars',
  rowDidntFinish: "Didn't finish",
  none: 'None',
  nightCount: (n) => `${n} ${n === 1 ? 'title' : 'titles'}`,
  // The moments (path 3)
  streakToast: (days) => `That's a ${days}-day streak.`,
  shareIt: 'Share it',
  shareTheCard: 'Share the card',
  dismiss: 'Dismiss',
  monthWrapNoticeBody: (count, monthName) => `${count} titles in ${monthName}.`,
  // Captions: the post text, with the profile link at the end
  captions: {
    type: (card, url) => `I’m ${card.name} on Plot. ${url}`.trim(),
    highlights: (card, url) => `${card.count} titles in ${card.year}${card.isCurrentYear ? ' so far' : ''}${card.genre ? `, mostly ${card.genre.toLowerCase()}` : ''}. ${url}`.trim(),
    streak: (card, url) => `${card.days}-day watch streak on Plot. ${url}`.trim(),
    top5: (card, url) => `My Top 5 ${card.kind === 'tv' ? 'TV series' : 'films'} on Plot. Follow me: ${url}`.trim(),
    activity: (card, url) => `${card.watchDays} nights in on Plot this year. ${url}`.trim(),
    crowd: (card, url) => `${card.headline || 'Me vs the crowd on Plot.'} ${url}`.trim(),
    genres: (card, url) => `What I watch, according to Plot: ${card.rows.slice(0, 3).map(r => r.name.toLowerCase()).join(', ')}. ${url}`.trim(),
    person: (card, url) => `My person this year on Plot: ${card.name}. ${url}`.trim(),
    monthWrap: (card, url) => `${card.monthName}, wrapped: ${card.count} titles${card.fiveStars.length ? `, ${card.fiveStars.length} five-star` : ''}. ${url}`.trim(),
  },
};
