// The Calendar page (Stage B; Figma "Web / Calendar" and "Mobile / Calendar").
// Shared by web and iPhone. A string another catalog module already owns is
// read from there.

import { CALENDAR_VIEW } from './calendarView.js';
import { HISTORY_VIEW } from './historyView.js';
import { FOR_YOU } from './forYou.js';
import { INSIGHTS_VIEW } from './insightsView.js';
import { MEDIA } from './media.js';
import { ONBOARDING_FLOW } from './onboardingFlow.js';
import { PEOPLE } from './people.js';

export const CALENDAR_STAGE_B = {
  scopeLabel: 'Show',
  scopes: { upcoming: 'Upcoming', released: MEDIA.released, all: ONBOARDING_FLOW.pick5.tabs.all },
  today: (day) => `Today · ${day}`,
  kinds: ONBOARDING_FLOW.pick5.kinds,

  // The line under a title.
  episode: (season, episode) => `Season ${season}, Episode ${episode}`,
  // Several episodes of one show out on the same day.
  episodes: (season, first, last) => `Season ${season}, Episodes ${first} to ${last}`,
  inTheaters: CALENDAR_VIEW.inCinemas,
  streaming: CALENDAR_VIEW.eventLabel.streaming,
  reminder: CALENDAR_VIEW.eventLabel.reminder,

  // The tag at the end of a row: where it is, or where it is coming.
  on: (place) => `On ${place}`,
  comingTo: (place) => `Coming to ${place}`,
  outNow: PEOPLE.page.outNow,

  open: FOR_YOU.open,
  month: 'Month',
  previousMonth: HISTORY_VIEW.previousMonth,
  nextMonth: HISTORY_VIEW.nextMonth,
  weekdays: INSIGHTS_VIEW.weekdayShort,
  weekdayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  goTo: (day) => `Go to ${day}`,
  // Back to this month, shown while another month is on screen (iPhone).
  backToToday: MEDIA.today,

  loading: 'Loading your calendar',
  empty: CALENDAR_VIEW.empty,
  // The button under it (Figma "States / Calendar / Empty").
  emptyAction: 'See what’s coming',
  releasedEmpty: {
    title: 'Nothing released lately.',
    body: 'Saved movies that came out in the last two months are listed here.',
  },
};
