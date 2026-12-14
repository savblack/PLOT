// The Library page (Stage B; Figma "Web / Library" and "Mobile / Library").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { CUSTOM_LISTS } from './customLists.js';
import { FOR_YOU } from './forYou.js';
import { HISTORY_VIEW } from './historyView.js';
import { HOME_STAGE_B } from './homeStageB.js';
import { MEDIA } from './media.js';
import { MEDIA_PANEL } from './mediaPanel.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PUBLIC_PROFILE_PAGE } from './publicProfilePage.js';
import { titleCount } from '../listCollections.js';

export const LIBRARY_STAGE_B = {
  kindsLabel: FOR_YOU.mediaLabel,
  kinds: ONBOARDING_FLOW.pick5.tabs,
  kindNames: ONBOARDING_FLOW.pick5.kinds,
  tabsLabel: 'Your shelves',
  tabs: { want: ONBOARDING_FLOW.pick5.want, watching: MEDIA_PANEL.watching, watched: MEDIA.watched, lists: PUBLIC_PROFILE_PAGE.lists },
  // "Want to watch · 12"
  tabCount: (label, count) => `${label} · ${count}`,

  viewLabel: 'Layout',
  views: { grid: 'Grid', list: MEDIA_PANEL.list },
  sort: 'Sort',
  sortBy: 'Sort by',
  sorts: { recent: CUSTOM_LISTS.watchingSort.recently_added, title: CUSTOM_LISTS.titleAscending, year: 'Release year' },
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
};
