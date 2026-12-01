// The release date written in a countdown post's when_label ("Friday, July 17"),
// as YYYY-MM-DD. Read by marketing-feed's Coming soon list for posts made before
// the planner stored payload.release_date.
//
// The label leaves the year out when it's the planning year, so the year comes
// from the day the post was scheduled. A date that reads as earlier than that day
// moves into the next year only when the result lands inside a countdown's reach
// (posts go out 14, 7 and 1 days ahead): a January release posted in late December.
// Anything else keeps the scheduled year and is a date that has already passed.
// Rolling every earlier month forward turned a July cinema date on a post
// scheduled in August into the next July, and kept it under Coming soon
// (2026-11-21 to 2026-12-01).

const DAY_MS = 86_400_000;
// Countdowns run from 14 days out; the slack covers a post planned early.
export const ROLLOVER_WINDOW_DAYS = 45;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LABEL_DATE = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})(?:, (\d{4}))?\b/;

const isoDay = (year: number, month: number, day: number): string | null => {
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCMonth() === month ? d.toISOString().slice(0, 10) : null;
};

/**
 * @param label a when_label already in US order ("Friday, July 17"); null-safe.
 * @param scheduled the post's scheduled_for (ISO date or timestamp).
 */
export const labelRelease = (label: string | null | undefined, scheduled: string): string | null => {
  const m = LABEL_DATE.exec(label || '');
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]);
  const day = Number(m[2]);
  if (m[3]) return isoDay(Number(m[3]), month, day);

  const postedDay = scheduled.slice(0, 10);
  const posted = Date.parse(`${postedDay}T00:00:00Z`);
  if (Number.isNaN(posted)) return null;
  const year = new Date(posted).getUTCFullYear();
  const sameYear = isoDay(year, month, day);
  if (!sameYear || sameYear >= postedDay) return sameYear;
  const nextYear = isoDay(year + 1, month, day);
  if (nextYear && Date.parse(`${nextYear}T00:00:00Z`) - posted <= ROLLOVER_WINDOW_DAYS * DAY_MS) return nextYear;
  return sameYear;
};
