// The History page (Stage B; Figma "Web / History" and "Mobile / History").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { COMMON } from './common.js';
import { FOR_YOU } from './forYou.js';
import { HISTORY_VIEW } from './historyView.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';

export const HISTORY_STAGE_B = {
  title: HISTORY_VIEW.title,
  back: COMMON.back,
  kindsLabel: FOR_YOU.mediaLabel,
  kinds: ONBOARDING_FLOW.pick5.tabs,
  kindNames: ONBOARDING_FLOW.pick5.kinds,

  // "December 2026 · 4 finished"
  monthHeading: (month, finished) => `${month} · ${finished} finished`,
  // The last card: titles with no watch date (an import that only knows they
  // were watched). Its heading reads "No watch date · 2 finished".
  undated: 'No watch date',
  // "Watched Dec 2", or just "Watched" in the card above.
  watchedOn: (day) => (day ? `${MEDIA.watched} ${day}` : MEDIA.watched),
  didNotFinish: MEDIA.watchStatus.dnf,
  // Read out for the five stars: "4.5 out of 5".
  stars: (stars) => `${stars} out of 5`,
  open: HISTORY_VIEW.openTitle,
  showEarlier: 'Show earlier months',

  loading: 'Loading your history',
  empty: { title: HISTORY_VIEW.emptyTitle, body: HISTORY_VIEW.emptyBody },
  kindEmpty: { title: HISTORY_VIEW.noMatchesTitle, body: 'Nothing of this kind in your history yet.' },
};
