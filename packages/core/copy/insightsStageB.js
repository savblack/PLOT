// The Insights page (Stage B; Figma "Web / Insights" and "Mobile / Insights").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { APP_SHELL } from './appShell.js';
import { COMMON } from './common.js';
import { HISTORY_VIEW } from './historyView.js';
import { INSIGHTS_VIEW } from './insightsView.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';

export const INSIGHTS_STAGE_B = {
  title: INSIGHTS_VIEW.title,
  back: COMMON.back,

  // The pill beside the heading: which stretch the page is about.
  periodLabel: INSIGHTS_VIEW.periodLabel,
  periods: INSIGHTS_VIEW.periods,
  yearChip: INSIGHTS_VIEW.yearChip,
  lockedPeriod: INSIGHTS_VIEW.lockedPeriod,

  tiles: {
    watched: MEDIA.watched,
    movies: INSIGHTS_VIEW.statMovies,
    night: INSIGHTS_VIEW.statNight,
    streak: INSIGHTS_VIEW.statStreak,
    stars: INSIGHTS_VIEW.averageStars,
  },
  streakDays: INSIGHTS_VIEW.streakDays,
  starsValue: (stars) => `${stars}★`,
  deltaTitles: INSIGHTS_VIEW.vsLastYearTitles,
  deltaStars: INSIGHTS_VIEW.vsLastYearStars,
  // Shown in a tile when there is not enough history for the figure.
  none: '–',

  kindsHeading: 'What you watched',
  kinds: ONBOARDING_FLOW.pick5.tabs,
  // "TV: 12 titles", read out for a bar.
  barCount: INSIGHTS_VIEW.weekdayCount,

  tasteHeading: 'Your taste',
  finishRate: (n) => `You finish ${n} in 10 titles you start.`,
  tasteLocked: INSIGHTS_VIEW.typeLocked,

  weekdaysHeading: INSIGHTS_VIEW.weekdaysHeading,
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  usualHeading: INSIGHTS_VIEW.usualHeading,
  usualSame: INSIGHTS_VIEW.usualSame,
  hotTakesHeading: INSIGHTS_VIEW.hotTakesHeading,
  hotTakeYou: INSIGHTS_VIEW.hotTakeYou,
  hotTakeCrowd: INSIGHTS_VIEW.hotTakeCrowd,
  open: HISTORY_VIEW.openTitle,

  // What a Free viewer sees where Premium's cards are.
  premium: {
    title: HISTORY_VIEW.upgradeInsights,
    body: 'Your hot takes, the days you watch and every year so far.',
    pill: APP_SHELL.premium,
    open: COMMON.seePremium,
  },

  start: { title: INSIGHTS_VIEW.startTitle, findTitle: INSIGHTS_VIEW.findTitle, importFrom: INSIGHTS_VIEW.importFrom },
  periodEmpty: INSIGHTS_VIEW.periodEmpty,
  logMore: INSIGHTS_VIEW.logMore,
  loading: 'Loading your insights',
  working: INSIGHTS_VIEW.loading,
};
