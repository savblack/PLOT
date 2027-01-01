// The Library page (Stage B; Figma "Web / Library" and "Mobile / Library").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { APP_SHELL } from './appShell.js';
import { CUSTOM_LISTS } from './customLists.js';
import { FOR_YOU } from './forYou.js';
import { HISTORY_VIEW } from './historyView.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { INSIGHTS_VIEW } from './insightsView.js';
import { MEDIA } from './media.js';
import { MEDIA_LIBRARY } from './mediaLibraryView.js';
import { MEDIA_PANEL } from './mediaPanel.js';
import { NOTIFICATIONS_PAGE } from './notifications.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PUBLIC_PROFILE_PAGE } from './publicProfilePage.js';
import { CATALOG_SEARCH, SEARCH_PALETTE } from './searchPalette.js';
import { TONIGHT_PICKER } from './tonightPicker.js';
import { TRIAL_STAGE_B } from './trialStageB.js';
import { FREE_PLAN } from './freePlan.js';
import { titleCount } from '../listCollections.js';

const DECADES = {
  any: TONIGHT_PICKER.eras.any,
  '2020s': '2020s',
  '2010s': TONIGHT_PICKER.eras['2010s'],
  '2000s': TONIGHT_PICKER.eras['2000s'],
  earlier: NOTIFICATIONS_PAGE.earlier,
};
const RATINGS = { any: TONIGHT_PICKER.anyAnswer, '4up': '4 stars and up', 5: '5 stars', unrated: 'Not rated yet' };

export const LIBRARY_STAGE_B = {
  kindsLabel: FOR_YOU.mediaLabel,
  // The chips. Books holds audiobooks and the anime chip holds manga (LIBRARY_MEDIA_KINDS).
  kinds: { ...ONBOARDING_FLOW.pick5.tabs, anime: FREE_PLAN.names.anime, book: MEDIA_LIBRARY.kinds.book, game: MEDIA_LIBRARY.kinds.game },
  // On a cover and under a title: "Movie", "Audiobook", "Manga".
  kindNames: { ...ONBOARDING_FLOW.pick5.kinds, ...CATALOG_SEARCH.kind },
  // The quiet tag on a kind their free plan has made read-only.
  readOnlyTag: TRIAL_STAGE_B.readOnly.tag,
  tabs: { want: ONBOARDING_FLOW.pick5.want, watching: MEDIA_PANEL.watching, watched: MEDIA.watched, lists: PUBLIC_PROFILE_PAGE.lists },

  viewLabel: 'Layout',
  views: { grid: 'Grid', list: MEDIA_PANEL.list },
  sortBy: 'Sort by',
  sorts: { recent: CUSTOM_LISTS.watchingSort.recently_added, title: CUSTOM_LISTS.titleAscending, year: 'Release year', rating: MEDIA_PANEL.yourRating },
  newList: 'New list',

  cardMeta: (year, kind) => [year, kind].filter(Boolean).join(' · '),
  open: FOR_YOU.open,
  unsave: HOME_STAGE_B.unsave,
  openList: (name) => `Open the list ${name}`,
  listCount: (count) => titleCount(count),

  loading: 'Loading your library',
  empty: {
    want: CUSTOM_LISTS.emptyPrompts.want,
    watching: { title: CUSTOM_LISTS.notWatchingTitle, body: CUSTOM_LISTS.notWatchingBody },
    watched: { title: HISTORY_VIEW.emptyTitle, body: 'Mark a title as seen and it lands here.' },
    lists: CUSTOM_LISTS.emptyPrompts.lists,
    kind: { title: CUSTOM_LISTS.noMatchingTitles, body: 'Nothing of this kind is on this shelf.' },
  },

  // The one-page Library (Figma "Proposal / Library + Profile · Option 1"):
  // every shelf is a row of covers, with your picture, Sort and filter, New
  // list and a search box at the top. On iPhone and on web.
  page: {
    // The profile tab on iPhone (Savannah, 27 Dec 2026, "option B"): your
    // picture and name over a switch between your Library, your Activity
    // (what you finished, by month) and Insights.
    you: {
      tab: APP_SHELL.profile,
      viewsLabel: 'Show',
      library: CUSTOM_LISTS.backToMyLists,
      activity: 'Activity',
      insights: INSIGHTS_VIEW.title,
    },
    heading: 'Your library',
    openProfile: APP_SHELL.viewYourProfile,
    search: 'Search your library',
    sortAndFilter: 'Sort and filter',
    /** Spoken name of the button while filters are on. @param {number} n */
    filtersOn: (n) => `Sort and filter, ${n} ${n === 1 ? 'filter' : 'filters'} on`,
    // The mockup's shelf names cover books and games too, so they do not say "watch".
    shelves: { watching: 'In progress', want: 'Want', watched: 'Finished' },
    subs: {
      /** @param {number} n */
      watching: (n) => `${n} on the go`,
      /** @param {number} n */
      want: (n) => `${n} saved for later`,
      /** @param {number} n */
      watched: (n) => `${n} so far`,
      /** @param {number} n */
      lists: (n) => `${n} ${n === 1 ? 'list' : 'lists'}`,
    },
    /** @param {string} shelf */
    seeAll: (shelf) => `${MEDIA.seeAll}: ${shelf}`,
    // Under a cover: "TV · 2014"
    caption: (kind, year) => [kind, year].filter(Boolean).join(' · '),
    pickUp: 'Pick up where you left off',
    episode: HOME_STAGE_B.upNext.episode,
    percentWatched: HOME_STAGE_B.page.percentWatched,
    details: HOME_STAGE_B.page.details,
    share: HOME_STAGE_B.page.share,

    // The Sort and filter panel
    released: MEDIA.released,
    decades: DECADES,
    rating: MEDIA_PANEL.yourRating,
    ratings: RATINGS,
    genre: MEDIA.genreHeading,
    anyGenre: TONIGHT_PICKER.anyAnswer,
    // Where a title streams is looked up live, a batch at a time (useLibraryAvailability.js).
    services: TONIGHT_PICKER.onlyServices,
    servicesMissing: TONIGHT_PICKER.onlyServicesMissing,
    servicesNote: 'Looks at what you have not finished yet.',
    checking: 'Checking your services',
    /** @param {number} n @param {number} total */
    checked: (n, total) => `Checked ${n} of ${total}`,
    checkMore: 'Check more',
    clearAll: TONIGHT_PICKER.chips.clearAll,
    clear: SEARCH_PALETTE.clearRecent,
    // titleCount(0) is "Nothing yet", which reads wrong after "Show" and beside a filter's name.
    /** The panel's button. @param {number} n */
    show: (n) => `Show ${n === 0 ? '0 titles' : titleCount(n)}`,
    /** Under the chips while a filter is on: "23 titles · 2010s · 5 stars". @param {number} n @param {string[]} names */
    filtersLine: (n, names) => [n === 0 ? '0 titles' : titleCount(n), ...names].join(' · '),
    /**
     * The names of the filters that are on, in the panel's order, for filtersLine.
     * @param {import('../libraryStageB.js').LibraryFilters} filters
     * @param {(id: number) => string | null | undefined} genreName the chosen genre's name, when it is known
     * @returns {string[]}
     */
    filterNames: (filters, genreName) => [
      ...(filters.decade !== 'any' ? [DECADES[filters.decade]] : []),
      ...(filters.rating !== 'any' ? [RATINGS[filters.rating]] : []),
      ...(filters.genre !== 'any' ? [genreName(filters.genre) || MEDIA.genreHeading] : []),
      ...(filters.services ? [TONIGHT_PICKER.onlyServices] : []),
    ],
    noMatches: { title: CUSTOM_LISTS.noMatchingTitles, body: 'Try another search, or clear the filters.' },

    insights: {
      title: INSIGHTS_VIEW.title,
      sub: 'Your numbers, and what they say about you',
      open: 'Open Insights',
      // On the card: the small line over the type's name, and what stands in for
      // the name until the Insights page has worked one out.
      typeLabel: 'Your watching type',
      typeUnknown: 'See how you watch',
    },
    // Under the Favorites heading while there are none (Savannah, 29 Dec 2026).
    // Leaves out the word itself, so it needs no regional spelling.
    favoritesEmpty: 'Tap the heart on any title to keep it here.',
  },
};
