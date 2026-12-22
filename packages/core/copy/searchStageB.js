// The Search page (Stage B; Figma "Web / Search" and "Mobile / Search").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { MEDIA_CATALOG_ENABLED } from '../features.js';
import { COMMON } from './common.js';
import { DESCRIBE_SEARCH } from './describeSearch.js';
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

  // What was typed reads as a request ("a funny movie under 2 hours"): titles
  // that fit it are drawn with the results (core/searchMatches.js). Part of
  // ordinary search, so it has no name of its own, no count and no Premium
  // line. `byName` heads the results by name only when the matches go first.
  matches: HOME_STAGE_B.feed.tabs.matches,
  byName: 'By name',

  // Describe search (copy/describeSearch.js owns the name): type what you
  // feel like in the bar on iPhone Home and get matches. iPhone only since
  // 22 Dec 2026; the web Search page counts nothing and draws none of this.
  // Free accounts get a few a day, counted on the account (searchRequests.js).
  // Every line that counts says "Describe search", never "search" alone, and
  // the card says title search is not limited.
  describe: {
    // Free only, above the keyboard: "2 of 5 free Describe searches left today".
    left: (left, limit) => `${left} of ${limit} free ${DESCRIBE_SEARCH.name}es left today`,
    working: TONIGHT_PICKER.describe.working,
    emptyTitle: 'Nothing fits that yet',
    emptyBody: 'Try asking for something a little broader.',
    loadError: TONIGHT_PICKER.loadError,
    // The day's free allowance is used. Calm: what comes back tomorrow, that
    // searching by title is untouched, and Go Premium where it may be shown.
    limitTitle: (limit) => `That’s your ${limit} free ${DESCRIBE_SEARCH.name}es for today`,
    limitBody: `You get more tomorrow, and searching by title is never limited. Premium has no daily limit on ${DESCRIBE_SEARCH.name}.`,
    // Where no link to buy may be shown (the iPhone app outside the US).
    limitBodyPlain: 'You get more tomorrow. Searching by title is never limited.',
    goPremium: PLANS_PAGE.goPremium.plain,
    // The flat ceiling for any account (200 in 24 hours).
    busy: `That’s a lot of ${DESCRIBE_SEARCH.name}es for one day. Try again tomorrow.`,
  },
};
