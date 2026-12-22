// For You (issue #1872, Figma "For You" frames). Shared by web and iPhone.
// A string another catalog module already owns is read from there.

import { COMMON } from './common.js';
import { DISCOVER_VIEW } from './discoverView.js';
import { FINISHING_TOUCHES } from './finishingTouches.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { RATE_PROMPT } from './ratePrompt.js';
import { TONIGHT_PICKER } from './tonightPicker.js';
import { UNDO } from './undo.js';

const stars = (n) => '★'.repeat(Math.max(0, Math.min(5, n)));
const joinTitles = (titles) => (titles.length <= 1
  ? titles.join('')
  : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`);

// The plural of each kind, for "Trending in Movies this week" and "Fewer movies".
const KIND_PLURAL = ONBOARDING_FLOW.pick5.tabs;

export const FOR_YOU = {
  mediaLabel: MEDIA.typeHeading,
  filters: ONBOARDING_FLOW.pick5.tabs,
  moreControl: 'More control',
  controls: { filters: 'Advanced filters', mood: TONIGHT_PICKER.chips.rows.mood, mix: 'Media mix', sources: 'The titles behind each pick' },
  controlLocked: (name) => `${name}, a Premium control`,

  // The one-line reason on the card.
  reason: {
    watched: (title, starCount) => (starCount > 0 ? `Because you rated ${title} ${stars(starCount)}` : `Because you watched ${title}`),
    saved: (titles) => `Because you saved ${joinTitles(titles)}`,
    trending: (kind) => `Trending in ${KIND_PLURAL[kind]} this week`,
  },
  // The fuller sentence in "Why this pick".
  why: {
    title: 'Why this pick',
    watched: (title, starCount) => (starCount > 0
      ? `You rated ${title} ${starCount === 5 ? 'five stars' : `${starCount} ${starCount === 1 ? 'star' : 'stars'}`}.`
      : `You watched ${title}.`),
    saved: (titles) => `You saved ${joinTitles(titles)}.`,
    trending: (kind) => `Trending in ${KIND_PLURAL[kind]} this week. Rate or save a few and your picks get personal.`,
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
  seenLabel: ONBOARDING_FLOW.pick5.seenLabel,
  notForMeLabel: (title) => `${title} is not for me`,
  next: 'next pick',
  previous: 'previous',
  nextLabel: HOME_STAGE_B.forYou.next,
  previousLabel: 'Previous pick',
  swipeHint: 'Swipe up for the next pick',
  open: (title) => `Open ${title}`,

  viewDetails: 'View details',
  shareLabel: (title) => `Share ${title}`,
  savedToast: 'Saved to Want to watch',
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

  premium: {
    title: 'More control over your feed',
    body: 'For You is free, every pick, and every pick shows why. Premium adds ways to steer it, and shows the titles behind each pick.',
    see: COMMON.seePremium,
    notNow: RATE_PROMPT.dismiss,
  },

  loading: 'Finding your picks',
  empty: {
    title: 'You’ve seen today’s picks',
    body: 'New picks arrive as you save, rate and skip. Check back soon.',
    action: 'Go to Home',
    filtered: 'No picks of this kind right now.',
    showAll: 'Show all picks',
  },
  error: {
    title: DISCOVER_VIEW.offline,
    body: 'Plot will catch up when you are back online.',
    retry: ONBOARDING_FLOW.seed.retry,
  },
};
