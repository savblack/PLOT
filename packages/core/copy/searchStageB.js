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
import { CATALOG_SEARCH, SEARCH_PALETTE } from './searchPalette.js';
import { MEDIA_LIBRARY } from './mediaLibraryView.js';
import { TONIGHT_PICKER } from './tonightPicker.js';
import { FREE_PLAN } from './freePlan.js';

export const SEARCH_STAGE_B = {
  createSmartList: TONIGHT_PICKER.createSmartList,
  recent: 'Recent searches',
  clearRecent: SEARCH_PALETTE.clearRecent,
  clearRecentLabel: 'Clear recent searches',
  // Books and games are named only once they can be found (features.js).
  placeholder: MEDIA_CATALOG_ENABLED ? 'Search movies, shows, books, games' : 'Search movies and shows',
  kindsLabel: FOR_YOU.mediaLabel,
  // The anime chip holds manga too, the way Library groups them.
  kinds: { ...ONBOARDING_FLOW.pick5.tabs, anime: FREE_PLAN.names.anime, book: MEDIA_LIBRARY.kinds.book, game: MEDIA_LIBRARY.kinds.game },
  kindNames: { ...ONBOARDING_FLOW.pick5.kinds, ...CATALOG_SEARCH.kind },
  // Books and Games picked with nothing typed: they have no trending list,
  // so the page says how to find one.
  findPrompt: {
    book: 'Type a title or an author to find a book.',
    game: 'Type a title to find a game.',
  },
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
  // The "Want to watch" toggle on a result row: its visible words, then the
  // title (WCAG 2.5.3); aria-pressed says whether it is on.
  wantLabel: ONBOARDING_FLOW.pick5.wantLabel,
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
  // When the matches go first, the results by name wait behind this link
  // (core/searchMatches.js searchMatchesView): they only share a word.
  titlesNamed: (query) => `Titles named “${query}”`,

  // Only the iPhone Home bar can reach the daily limit.
  describe: {
    working: TONIGHT_PICKER.describe.working,
    emptyTitle: 'Nothing fits that yet',
    emptyBody: 'Try asking for something a little broader.',
    loadError: TONIGHT_PICKER.loadError,
    // The day's free allowance is used. Calm: what comes back tomorrow, that
    // searching by title is untouched, and Go Premium where it may be shown.
    limitTitle: "You’ve hit your enhanced search cap for today",
    limitBody: 'Subscribe to Premium for unlimited enhanced search. Searching by title is never limited.',
    // Where no link to buy may be shown (the iPhone app outside the US).
    limitBodyPlain: 'You get more tomorrow. Searching by title is never limited.',
    goPremium: PLANS_PAGE.goPremium.plain,
    // The flat ceiling for any account (200 in 24 hours).
    busy: 'Try enhanced search again tomorrow.',
  },
};
