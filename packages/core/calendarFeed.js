// What the calendar-feed edge function needs from core: the rules that decide
// which dates are on a calendar, and how each one is worded. Edge functions
// cannot import packages/core, so scripts/build-calendar-feed.mjs bundles this
// file into supabase/functions/_shared/calendarFeed.generated.js.
//
// The Premium live link used to carry its own, simpler copy of these rules and
// fell behind the in-app calendar: no episodes for saved shows, no streaming
// dates, no next season. Keep it reading these.
export { buildCalendarEvents } from './calendar.js';
export { icsEventCopy } from './ics.js';
