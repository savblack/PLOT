// For You (issue #1872, Figma "For You" frames). Shared by web and iPhone.
// A string another catalog module already owns is read from there.

import { COMMON } from './common.js';
import { DISCOVER_VIEW } from './discoverView.js';
import { FINISHING_TOUCHES } from './finishingTouches.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { UNDO } from './undo.js';
import { MEDIA_LIBRARY } from './mediaLibraryView.js';
import { FREE_PLAN } from './freePlan.js';
import { PLANS_PAGE } from './plansPage.js';
import { statusLabel } from '../mediaCatalog.js';
import { shortDayMonth } from '../date.js';

const stars = (n) => '★'.repeat(Math.max(0, Math.min(5, n)));
const joinTitles = (titles) => (titles.length <= 1
  ? titles.join('')
  : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`);

// The plural of each kind, for "Trending in Movies this week" and "Fewer movies".
const KIND_PLURAL = { ...ONBOARDING_FLOW.pick5.tabs, book: MEDIA_LIBRARY.kinds.book, game: MEDIA_LIBRARY.kinds.game };
// "Because you played Hades": what someone did with the seed, by its kind.
const DID = { game: 'played', anime: 'watched', manga: 'read' };

// The New chip's reason, by how the title came out (forYou.js buildForYouNewCards).
const newOut = (kind, date, cinema) => {
  const day = shortDayMonth(date);
  if (cinema) return { line: `In theaters since ${day}`, why: `It opened in theaters on ${day}.` };
  if (kind === 'movie') return { line: `Out to watch at home since ${day}`, why: `It came out to watch at home on ${day}.` };
  return { line: `New series, first aired ${day}`, why: `Its first episode aired on ${day}.` };
};

export const FOR_YOU = {
  mediaLabel: MEDIA.typeHeading,
  // The label over For You's chips. Not "Media": New is not a kind of media
  // (Savannah, 24 Dec 2026). The same word as the media library's filters.
  filtersLabel: MEDIA_LIBRARY.filterLabel,
  // `new` is the old New Releases page as a chip. Its word matches
  // insightsView.moveNew and importView.newBadge only by chance: those are
  // badges on a row, this is a filter.
  filters: { ...KIND_PLURAL, new: 'New' },
  // Over the pick's artwork while its trailer is on the way, so someone can wait or move on.
  trailerLoading: 'Loading trailer',

  // The one-line reason on the card.
  reason: {
    watched: (title, starCount) => (starCount > 0 ? `Because you rated ${title} ${stars(starCount)}` : `Because you watched ${title}`),
    saved: (titles) => `Because you saved ${joinTitles(titles)}`,
    trending: (kind) => `Trending in ${KIND_PLURAL[kind]} this week`,
    // Books, games and anime from the catalog (catalogPicks.js).
    similar: (seedKind, title) => `Because you ${DID[seedKind] ?? 'loved'} ${title}`,
    author: (name) => `More by ${name}`,
    adapted: (title) => `Because you watched ${title}: read the book`,
    popular: (kind) => `Popular in ${KIND_PLURAL[kind]} this week`,
    new: (kind, date, cinema) => newOut(kind, date, cinema).line,
  },
  // The fuller sentence in "Why this pick".
  why: {
    title: 'Why this pick',
    watched: (title, starCount) => (starCount > 0
      ? `You rated ${title} ${starCount === 5 ? 'five stars' : `${starCount} ${starCount === 1 ? 'star' : 'stars'}`}.`
      : `You watched ${title}.`),
    saved: (titles) => `You saved ${joinTitles(titles)}.`,
    trending: (kind) => `Trending in ${KIND_PLURAL[kind]} this week. Rate or save a few and your picks get personal.`,
    similar: (seedKind, title) => `You ${DID[seedKind] ?? 'loved'} ${title}, and people who did liked this too.`,
    author: (name) => `You finished a book by ${name}. This is another of theirs.`,
    adapted: (title) => `You watched ${title}. This is the book it was made from.`,
    popular: (kind) => `Popular in ${KIND_PLURAL[kind]} this week. Save a few and your picks get personal.`,
    new: (kind, date, cinema) => `${newOut(kind, date, cinema).why} New picks are what came out in the last month that you haven’t saved or watched.`,
  },
  taste: {
    title: 'Your taste so far',
    empty: 'Nothing yet. Save or skip a few picks and this fills in.',
    counts: (saved, rated, skipped) => `${saved} saved · ${rated} rated · ${skipped} skipped`,
  },
  comingUp: 'Coming up next',
  personal: 'Picks are getting personal',

  seasons: (n) => `${n} ${n === 1 ? 'season' : 'seasons'}`,
  episodes: (n) => `${n} ${n === 1 ? 'episode' : 'episodes'}`,

  want: ONBOARDING_FLOW.pick5.want,
  seen: ONBOARDING_FLOW.pick5.seen,
  saved: COMMON.saved,
  notForMe: 'Not for me',
  wantLabel: (title) => `Want to watch ${title}`,
  // A book, game or anime says its own words: "Want to read", "Finished"
  // (onboarding's, so the two screens agree; manga has none there).
  wantFor: (kind) => (kind === 'manga' ? statusLabel(kind, 'planned') : ONBOARDING_FLOW.pick5.wantFor(kind)),
  wantForLabel: (kind, title) => (kind === 'manga' ? `${statusLabel(kind, 'planned')} ${title}` : ONBOARDING_FLOW.pick5.wantForLabel(kind, title)),
  doneFor: (kind) => (kind === 'manga' ? statusLabel(kind, 'finished') : ONBOARDING_FLOW.pick5.doneFor(kind)),
  doneForLabel: (kind, title) => (kind === 'manga' ? `${statusLabel(kind, 'finished')}: ${title}` : ONBOARDING_FLOW.pick5.doneForLabel(kind, title)),
  // The pick's kind is not part of this free plan (Savannah, 23 Dec 2026): a
  // calm lock in place of the saves, which opens the Premium sheet.
  locked: {
    action: 'Premium',
    label: (title) => `Save ${title} with Premium`,
    line: (group) => `${FREE_PLAN.names[group]} aren’t part of your free plan. ${PLANS_PAGE.goPremium.plain} to track all your media together.`,
  },
  seenLabel: ONBOARDING_FLOW.pick5.seenLabel,
  notForMeLabel: (title) => `${title} is not for me`,
  next: 'next pick',
  previous: 'previous',
  nextLabel: HOME_STAGE_B.forYou.next,
  previousLabel: 'Previous pick',
  swipeHint: 'Swipe up for the next pick',
  // Pull down on the first pick (iPhone).
  refreshHint: 'Pull down for new picks',
  refreshing: 'Finding new picks',
  open: (title) => `Open ${title}`,

  viewDetails: 'View details',
  shareLabel: (title) => `Share ${title}`,
  savedToast: 'Saved to Want to watch',
  savedToastFor: (kind) => `Saved to ${statusLabel(kind, 'planned')}`,
  undo: UNDO.button,
  rate: {
    ask: 'How was it?',
    done: 'You rated it',
    star: (n) => `${n} ${n === 1 ? 'star' : 'stars'}`,
    group: (title) => `Rate ${title}`,
  },
  hidden: {
    title: 'Not for me',
    body: 'Hidden from your picks. Want to see less like it? Tap one, or move on.',
    lessGenre: (genre) => `Less ${genre.toLowerCase()}`,
    fewerKind: (kind) => `Fewer ${KIND_PLURAL[kind] === 'TV' ? 'TV shows' : KIND_PLURAL[kind].toLowerCase()}`,
    noted: 'Got it. You’ll see less of that.',
    toast: (title) => `Got it. Fewer picks like ${title}.`,
  },
  saveError: FINISHING_TOUCHES.steps.progress.saveError,

  loading: 'Finding your picks',
  empty: {
    title: 'You’ve seen today’s picks',
    body: 'New picks arrive as you save, rate and skip. Check back soon.',
    action: 'Go to Home',
    filtered: 'No picks of this kind right now.',
    newNone: 'Nothing new right now that you haven’t already saved or watched.',
    showAll: 'Show all picks',
  },
  error: {
    title: DISCOVER_VIEW.offline,
    body: 'Plot will catch up when you are back online.',
    retry: ONBOARDING_FLOW.seed.retry,
  },
};
