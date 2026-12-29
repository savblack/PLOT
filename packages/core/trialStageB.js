// The 14 days of everything, as Stage B shows them (Figma "Web / Trial" and
// "Mobile / Trial"): the note on Home while they run, and the question when
// they end. DOM-free. Nothing here decides what a person may track: that is
// typeAccess() in freeType.js and, for saves, the database. This only decides
// which note to show and what the question's rows are.
import { TYPE_GROUPS } from './freeType.js';

/**
 * How long everything is open after signup. The database counts the days
 * (my_free_plan); this is only used to tell the first day from the rest.
 */
export const TRIAL_DAYS = 14;
/** The countdown starts when this many whole days are left (day 10 of 14). */
export const TRIAL_REMINDER_DAYS = 4;

const DAY_MS = 86_400_000;

/**
 * Whole days left before the 14 days end: 0 on the last day, 1 on the day
 * before. Null when there is no end date, or it has passed.
 * @param {string | null | undefined} trialEndsAt ISO date (FreePlan.trialEndsAt).
 * @param {number} now Milliseconds, as Date.now() gives.
 * @returns {number | null}
 */
export function trialDaysLeft(trialEndsAt, now) {
  const ends = trialEndsAt ? Date.parse(trialEndsAt) : NaN;
  if (!Number.isFinite(ends) || !Number.isFinite(now)) return null;
  const left = ends - now;
  return left > 0 ? Math.floor(left / DAY_MS) : null;
}

/**
 * @typedef {'start' | 'days' | 'tomorrow' | 'today'} TrialNoticeStage
 *   start     the first day: "Premium is on for 14 days"
 *   days      4, 3 or 2 days left
 *   tomorrow  ends tomorrow
 *   today     the last day
 */

/**
 * Which note Home shows, or null for none: the days in between, a Premium
 * member, someone who has already picked, and once the days are over (the
 * question takes it from there).
 * @param {import('./freeType.js').FreePlan | null | undefined} plan
 * @param {{ isPremium?: boolean, now: number }} at
 * @returns {TrialNoticeStage | null}
 */
export function trialNoticeStage(plan, { isPremium = false, now }) {
  if (!plan || isPremium || plan.premium || plan.freeType || plan.trialEnded) return null;
  // Not before the 14 days begin (1 Jan 2027 for anyone who signed up before
  // then): "Premium is on" would not be true yet.
  if (plan.trialStarted !== true) return null;
  const left = trialDaysLeft(plan.trialEndsAt, now);
  if (left == null) return null;
  if (left >= TRIAL_DAYS - 1) return 'start';
  if (left > TRIAL_REMINDER_DAYS) return null;
  if (left >= 2) return 'days';
  return left === 1 ? 'tomorrow' : 'today';
}

/** The first-day note is only a note. The reminders can be put away. */
export function trialNoticeCanDismiss(stage) {
  return stage !== 'start';
}

/** What the device remembers once a reminder is put away. */
export const TRIAL_NOTICE_DISMISSED = '1';

/**
 * Where "Not now" is remembered on this device. One key per reminder, so
 * putting away "4 days left" does not also hide "ends tomorrow".
 * @param {string} userId
 * @param {TrialNoticeStage} stage
 */
export function trialNoticeDismissKey(userId, stage) {
  return `plot.trialNotice.${userId}.${stage}`;
}

/**
 * The rows of the question, in the order they are offered. Changing an
 * earlier answer does not offer the one kept now.
 * @param {string | null} [current]
 * @returns {import('./freeType.js').TypeGroup[]}
 */
export function trialChoiceOptions(current = null) {
  return TYPE_GROUPS.filter(type => type !== current);
}

/**
 * What to say when a choice did not save, from chooseFreeType()'s answer:
 * - `failed`: the save did not go through;
 * - `taken`: another tab or the other app answered the question first;
 * - `tooSoon`: changing it, and the last choice is under 30 days old.
 * Null when it saved.
 * @param {{ ok: boolean, freeType: string | null, alreadyChosen: boolean }} result
 * @param {{ change?: boolean }} [options]
 * @returns {'failed' | 'taken' | 'tooSoon' | null}
 */
export function trialChoiceProblem(result, { change = false } = {}) {
  if (result.ok) return null;
  if (!result.alreadyChosen || !result.freeType) return 'failed';
  return change ? 'tooSoon' : 'taken';
}
