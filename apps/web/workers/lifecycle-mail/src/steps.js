/**
 * The lifecycle steps, in order. `templateId` is the Brevo template each one
 * sends, and scripts/push-templates.mjs keeps those templates in step with
 * emails/copy.mjs. The ids are not secrets.
 *
 * `afterDays` counts whole 24-hour days since signup, so 0 is the first day.
 * An account's 14 days of everything end exactly 14 days after signup:
 *   - `day11` goes out with three whole days left, which is the 11th day of
 *     the 14 and the same count the app's own note shows (afterDays 10).
 *   - `day15` goes out on the first day of the free plan (afterDays 14).
 *
 * `fromTrial` counts `afterDays` from the start of the account's 14 days
 * instead of from signup. The 14 days start at the later of signup and
 * LIFECYCLE_TRIAL_START (1 Jan 2027, free_type_rule.starts_at, migration
 * 20261226100000), so someone who signed up on 28 Dec hears about their days
 * ending on 11 and 15 Jan, when they do, not on 7 and 11 Jan.
 *
 * `graceDays` is how long after its day a missed step may still be sent. The
 * daily run can fail or hit its cap, so a step gets a short second chance, and
 * after that it is skipped for good: nobody gets a "day 2" email on day 40.
 * The two steps about the 14 days ending have the least room, because their
 * wording is about a date.
 *
 * `minHours` holds a step back until the account is that old. The welcome is
 * normally sent at signup by supabase/functions/notify-signup, which then
 * records `welcome` on the contact. The step here is the fallback for when
 * that send failed. Waiting an hour means a run that fires in the same minute
 * as a signup cannot send a second welcome before the first is recorded.
 *
 * `skipPremium` marks the steps that sell Premium or explain the free choice.
 * A Premium member never gets those.
 *
 * `tips` marks the steps someone can turn off: everything after the welcome.
 * Everyone who signs up gets the series (owner decision, 24 Dec 2026), and
 * can say no at sign-up, in Settings ("Tips and updates") or with the
 * Unsubscribe link in any of these emails. All three end with the contact's
 * LIFECYCLE_EMAILS attribute set to false. The welcome is about the account
 * just made, so it goes to everyone; it still carries the Unsubscribe link.
 *
 * The Premium welcome is not here. It has no day: supabase/functions/
 * stripe-webhook sends it when a subscription starts.
 */
export const STEPS = Object.freeze([
  { key: 'welcome', afterDays: 0, graceDays: 2, minHours: 1, skipPremium: false, tips: false, templateId: 15 },
  { key: 'day2', afterDays: 2, graceDays: 2, skipPremium: false, tips: true, templateId: 16 },
  { key: 'day7', afterDays: 7, graceDays: 2, skipPremium: false, tips: true, templateId: 17 },
  { key: 'day11', afterDays: 10, graceDays: 1, skipPremium: true, tips: true, fromTrial: true, templateId: 18 },
  { key: 'day15', afterDays: 14, graceDays: 1, skipPremium: true, tips: true, fromTrial: true, templateId: 19 },
  { key: 'day30', afterDays: 30, graceDays: 5, skipPremium: false, tips: true, templateId: 21 },
]);

/** The Premium welcome's Brevo template. Read by the push script only. */
export const PREMIUM_WELCOME_TEMPLATE_ID = 20;

/** The Brevo contact attribute that records which steps a contact has had. */
export const SENT_ATTRIBUTE = 'LIFECYCLE_SENT';
