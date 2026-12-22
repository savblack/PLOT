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
import { SEARCH_PALETTE } from './searchPalette.js';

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
  // This only shows when no chip has a match, so it does not suggest another
  // filter. Clearing the box brings "Trending now" back, which is the
  // something-to-pick-instead.
  noMatchesBody: `${SEARCH_PALETTE.noResultsBody} Or clear the search to see what is trending.`,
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
};
