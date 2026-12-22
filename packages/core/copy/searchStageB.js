// The Search page (Stage B; Figma "Web / Search" and "Mobile / Search").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { MEDIA_CATALOG_ENABLED } from '../features.js';
import { COMMON } from './common.js';
import { FOR_YOU } from './forYou.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { MEDIA } from './media.js';
import { MEDIA_PANEL } from './mediaPanel.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PLANS_PAGE } from './plansPage.js';
import { SEARCH_PALETTE } from './searchPalette.js';
import { TONIGHT_PICKER } from './tonightPicker.js';

export const SEARCH_STAGE_B = {
  // Books and games are named only once they can be found (features.js).
  placeholder: MEDIA_CATALOG_ENABLED ? 'Search movies, shows, books, games' : 'Search movies and shows',
  kindsLabel: FOR_YOU.mediaLabel,
  kinds: ONBOARDING_FLOW.pick5.tabs,
  kindNames: ONBOARDING_FLOW.pick5.kinds,
  // "TV 3": a chip once there are results to count.
  kindCount: (label, count) => `${label} ${count}`,

  trending: 'Trending now',
  browse: 'Browse by media',
  seeAll: MEDIA.seeAll,
  showLess: 'Show fewer',
  cardMeta: (year, kind) => [year, kind].filter(Boolean).join(' · '),
  trendingError: ONBOARDING_FLOW.seed.trendingError,
  retry: ONBOARDING_FLOW.seed.retry,

  results: 'Results',
  loading: SEARCH_PALETTE.loading,
  noResults: SEARCH_PALETTE.noResults,
  noResultsBody: SEARCH_PALETTE.noResultsBody,
  noneOfKind: 'Nothing of this kind matches.',
  // Nothing at all matched (Figma "States / Search / Empty"). The button is `clear`.
  noMatches: (query) => `No matches for “${query}”`,
  noMatchesBody: 'Check the spelling, or try a different filter.',
  rowKind: SEARCH_PALETTE.kind,

  want: ONBOARDING_FLOW.pick5.want,
  watching: MEDIA_PANEL.watching,
  watched: MEDIA.watched,
  save: HOME_STAGE_B.save,
  unsave: HOME_STAGE_B.unsave,
  open: FOR_YOU.open,
  more: (title) => `More for ${title}`,
  seen: ONBOARDING_FLOW.pick5.seen,
  removeSaved: MEDIA.removeFromWatchlist,
  saveError: FOR_YOU.saveError,
  clear: COMMON.clearSearch,

  // The typed search: describe what you want and get matches. On web it is
  // the same field (Enter sends it); on iPhone it is the bar on Home. Free
  // accounts get a few a day, counted on the account (searchRequests.js).
  describe: {
    // Web, under the field.
    hint: 'Or describe what you want and press Enter, like “a funny movie under 2 hours”.',
    // Free only, beside the hint (web) or above the keyboard (iPhone).
    left: (left, limit) => `${left} of ${limit} free searches left today`,
    matches: HOME_STAGE_B.feed.tabs.matches,
    matchesFor: (request) => `Matches for “${request}”`,
    working: TONIGHT_PICKER.describe.working,
    notUnderstood: TONIGHT_PICKER.describe.notUnderstood,
    emptyTitle: 'Nothing fits that yet',
    emptyBody: 'Try asking for something a little broader.',
    loadError: TONIGHT_PICKER.loadError,
    clear: TONIGHT_PICKER.describe.clear,
    // The day's free allowance is used. Calm: one line, what comes back
    // tomorrow, and the existing Go Premium link where one may be shown.
    limitTitle: (limit) => `That’s your ${limit} free searches for today`,
    limitBody: 'You get more tomorrow. Premium has no daily limit and keeps your past searches.',
    // Where no link to buy may be shown (the iPhone app outside the US).
    limitBodyPlain: 'You get more tomorrow.',
    // Under it, only where the link to buy is shown: "Plot Premium is $24 a year or $3 a month."
    limitPrice: `${PLANS_PAGE.eyebrow} is ${PLANS_PAGE.upgradeSheet.yearlyPrice} or ${PLANS_PAGE.upgradeSheet.monthlyPrice}.`,
    goPremium: PLANS_PAGE.goPremium.plain,
    // The flat ceiling for any account (200 in 24 hours).
    busy: 'That’s a lot of searches for one day. Try again tomorrow.',
    // Premium: past searches under the box, to run again.
    recent: 'Your recent searches',
    again: (request) => `Search again: ${request}`,
    // Premium, on matches the smart list rules can hold.
    saveSmartList: 'Save as smart list',
  },
};
