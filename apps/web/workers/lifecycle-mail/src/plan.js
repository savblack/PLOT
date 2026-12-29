/**
 * Who gets which lifecycle email today. Pure: no network, no clock of its own,
 * so test/plan.test.mjs can pin every rule.
 *
 * The rules, in the order they are checked:
 *   1. An unsubscribed contact (Brevo's emailBlacklisted) gets nothing.
 *   2. A contact who signed up before the go-live date gets nothing, ever. That
 *      is what stops every existing account receiving a welcome on day one.
 *      The welcome is normally sent at signup by notify-signup, which records
 *      it the same way; the welcome step here only covers a failed one.
 *   3. A step is due from its day until its grace runs out, and only once: the
 *      contact's LIFECYCLE_SENT attribute lists the steps already sent.
 *   4. A Premium member is never sent a step that sells Premium or explains
 *      the free choice.
 *   5. Someone who turned tips and updates off (LIFECYCLE_EMAILS is false:
 *      at sign-up, in Settings or with an email's Unsubscribe link) gets the
 *      welcome only. A missing attribute means on: everyone who signs up gets
 *      the series unless they said no.
 *   6. One email per person per run, earliest step first. A later step that is
 *      also due waits for tomorrow (its grace allows for that).
 */

export const DAY_MS = 86_400_000;

/** @param {unknown} value The LIFECYCLE_SENT attribute. @returns {Set<string>} */
export function parseSent(value) {
  if (typeof value !== 'string') return new Set();
  return new Set(value.split(',').map((key) => key.trim()).filter(Boolean));
}

/** The attribute value once `key` has been sent. Keeps what was there. */
export function withSent(value, key) {
  const sent = parseSent(value);
  sent.add(key);
  return [...sent].join(',');
}

/**
 * When the account was created, in milliseconds. That is the Brevo contact's
 * createdAt: notify-signup creates the contact at signup. The exception is an
 * old account whose contact was created late (an import re-run): its
 * SIGNUP_DATE attribute is then days earlier than createdAt, and wins, so it
 * stays behind the go-live date. SIGNUP_DATE is a date with no time, so it is
 * ignored when it is the same day.
 * @param {{ createdAt?: string, attributes?: Record<string, unknown> }} contact
 * @returns {number | null}
 */
export function signupTime(contact) {
  const created = Date.parse(contact?.createdAt ?? '');
  if (!Number.isFinite(created)) return null;
  const raw = contact?.attributes?.SIGNUP_DATE;
  const signup = typeof raw === 'string' ? Date.parse(raw) : NaN;
  if (Number.isFinite(signup) && created - signup > DAY_MS) return signup;
  return created;
}

/** Brevo returns a boolean attribute as true/false; be strict about anything else. */
export function isPremium(contact) {
  return contact?.attributes?.IS_PREMIUM === true;
}

/**
 * True when the contact said no to tips and updates. Only an explicit false
 * counts: Brevo leaves the attribute out for a contact it was never set on.
 */
export function optedOutOfTips(contact, attribute = 'LIFECYCLE_EMAILS') {
  return contact?.attributes?.[attribute] === false;
}

/**
 * @typedef {{ key: string, afterDays: number, graceDays: number, minHours?: number, skipPremium: boolean, tips?: boolean, fromTrial?: boolean, templateId: number }} Step
 * @typedef {{ step: Step, daysLeft: number } | { step: null, reason: string }} Decision
 *   `daysLeft` is how many more days the step could still be sent after today.
 */

/**
 * The one step this contact should be sent now, or why none.
 * @param {{ email?: string, emailBlacklisted?: boolean, createdAt?: string, attributes?: Record<string, unknown> }} contact
 * @param {{ now: number, goLive: number, trialStart?: number, steps: readonly Step[], sentAttribute?: string }} options
 *   trialStart: when everyone's 14 days begin at the earliest (ms). A step
 *   marked fromTrial counts from the later of this and signup.
 * @returns {Decision}
 */
export function decide(contact, { now, goLive, trialStart = NaN, steps, sentAttribute = 'LIFECYCLE_SENT' }) {
  if (!contact?.email) return { step: null, reason: 'no-email' };
  if (contact.emailBlacklisted) return { step: null, reason: 'unsubscribed' };
  const signedUp = signupTime(contact);
  if (signedUp === null) return { step: null, reason: 'no-signup-date' };
  // Fail closed: without a real go-live date nobody is eligible.
  if (!Number.isFinite(goLive) || signedUp < goLive) return { step: null, reason: 'before-go-live' };
  if (signedUp > now) return { step: null, reason: 'nothing-due' };

  const day = Math.floor((now - signedUp) / DAY_MS);
  // The 14 days begin at the later of signup and the window's start.
  const trialDay = Math.floor((now - Math.max(signedUp, Number.isFinite(trialStart) ? trialStart : signedUp)) / DAY_MS);
  const sent = parseSent(contact.attributes?.[sentAttribute]);
  const premium = isPremium(contact);
  const noTips = optedOutOfTips(contact);
  let sawPremiumSkip = false;
  let sawOptOut = false;
  for (const step of steps) {
    const at = step.fromTrial ? trialDay : day;
    if (at < step.afterDays || at > step.afterDays + step.graceDays) continue;
    if (sent.has(step.key)) continue;
    if (step.minHours && now - signedUp < step.minHours * 3_600_000) continue;
    if (step.skipPremium && premium) { sawPremiumSkip = true; continue; }
    if (step.tips && noTips) { sawOptOut = true; continue; }
    // A step with no template yet cannot be sent. Leave it unsent, say so.
    if (!(step.templateId > 0)) return { step: null, reason: 'no-template' };
    return { step, daysLeft: step.afterDays + step.graceDays - at };
  }
  return { step: null, reason: sawOptOut ? 'opted-out' : sawPremiumSkip ? 'premium' : 'nothing-due' };
}

/**
 * The whole run: one decision per contact, then the cap. Contacts past the cap
 * are counted, not dropped silently; tomorrow's run picks them up while their
 * step's grace lasts. The cap is spent on whoever has the least time left
 * first, so a busy day defers the emails that can wait, not the ones about to
 * expire.
 * @param {Array<Parameters<typeof decide>[0]>} contacts
 * @param {{ now: number, goLive: number, trialStart?: number, steps: readonly Step[], maxSends: number, sentAttribute?: string }} options
 * @returns {{ sends: Array<{ contact: any, step: Step }>, deferred: number, skipped: Record<string, number> }}
 */
export function planRun(contacts, { maxSends, ...options }) {
  /** @type {Array<{ contact: any, step: Step, daysLeft: number }>} */
  const due = [];
  /** @type {Record<string, number>} */
  const skipped = {};
  // Brevo can list the same contact twice across pages if the list changes
  // while it is being read. One email per address per run, whatever it says.
  const seen = new Set();
  for (const contact of contacts) {
    const decision = decide(contact, options);
    if (!decision.step) {
      skipped[decision.reason] = (skipped[decision.reason] ?? 0) + 1;
      continue;
    }
    const address = String(contact.email).toLowerCase();
    if (seen.has(address)) continue;
    seen.add(address);
    due.push({ contact, step: decision.step, daysLeft: decision.daysLeft });
  }
  // Array.prototype.sort is stable, so equals keep Brevo's order.
  due.sort((a, b) => a.daysLeft - b.daysLeft);
  const sends = due.slice(0, maxSends).map(({ contact, step }) => ({ contact, step }));
  return { sends, deferred: due.length - sends.length, skipped };
}

/** "s***@o***.com": enough to recognize an address in a log, not enough to copy it. */
export function maskEmail(email) {
  const [local = '', domain = ''] = String(email).split('@');
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld}`;
}
