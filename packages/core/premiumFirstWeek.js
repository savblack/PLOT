// "Your first week of Premium": the checklist on Home after someone upgrades.
//
// A new member used to land in Settings on one line of thanks, with nothing
// showing what they had unlocked or where to start (design audit, 10 Nov
// 2026, pick 3.3 B). This is a Premium version of Finishing touches: four
// things to try, each ticking only when it has really been done. It takes
// Finishing touches' place on Home while it shows, so the two never stack.
//
// Like finishingTouches.js, the card's own state is per account and per
// device, and this module owns only the key, the encoding and the rules; web
// reads localStorage, mobile reads AsyncStorage. On web it starts when the
// app sees the person come back from a successful checkout; on mobile, when
// the phone sees a Free account turn Premium (premiumFirstWeekShouldStart).
// Either way someone who has been a member for a year never gets a "first
// week" card.

import { CUSTOM_LOOKS_ENABLED, FOLLOWS_ENABLED, PERSON_ALERTS_ENABLED } from './features.js';

/** @typedef {'theme' | 'people' | 'calendar' | 'smartList'} PremiumFirstWeekId */

/** Order matters: it is the order on the card and in the progress bar. */
export const PREMIUM_FIRST_WEEK_IDS = /** @type {const} */ (['theme', 'people', 'calendar', 'smartList']);

/** The card shows for this long after the upgrade. */
export const PREMIUM_FIRST_WEEK_DAYS = 7;
/** How long "Dismiss" hides it. Shorter than the week, so it can come back. */
export const PREMIUM_FIRST_WEEK_HIDE_DAYS = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @typedef {object} PremiumFirstWeekState
 * @property {number} startedAt     ms epoch, when the upgrade was seen
 * @property {number} [hiddenUntil] ms epoch, set by "Dismiss"
 * @property {boolean} [closed]     dismissed for good after the all-done moment
 */

/** @param {string} userId */
export function premiumFirstWeekKey(userId) {
  return `plot.premiumFirstWeek.${userId}`;
}

/**
 * Decode a stored value. Anything unreadable is "no card".
 * @param {string | null | undefined} value
 * @returns {PremiumFirstWeekState | null}
 */
export function parsePremiumFirstWeek(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed.startedAt !== 'number' || !Number.isFinite(parsed.startedAt)) return null;
    return {
      startedAt: parsed.startedAt,
      hiddenUntil: typeof parsed.hiddenUntil === 'number' ? parsed.hiddenUntil : undefined,
      closed: parsed.closed === true,
    };
  } catch {
    return null;
  }
}

/** @param {PremiumFirstWeekState} state */
export function serialisePremiumFirstWeek(state) {
  return JSON.stringify(state);
}

/**
 * The state to store when an upgrade is seen. An existing week is kept, so
 * coming back through checkout again (a plan change) does not restart it.
 *
 * @param {PremiumFirstWeekState | null} existing
 * @param {number} [now]
 * @returns {PremiumFirstWeekState}
 */
export function startPremiumFirstWeek(existing, now = Date.now()) {
  return existing || { startedAt: now };
}

/**
 * Mobile's marker that this device has seen the account on the Free plan.
 * The profile carries no "Premium since" date and web keeps its start in the
 * browser, so a phone cannot read when someone upgraded. What it can know is
 * that the account was Free the last time it looked and is Premium now.
 * @param {string} userId
 */
export function premiumSeenFreeKey(userId) {
  return `plot.premiumSeenFree.${userId}`;
}

/** The stored value of the marker above. */
export const PREMIUM_SEEN_FREE = '1';

/**
 * Whether a device with no checkout return to watch for (mobile: the payment
 * is in the browser, and may have been made on web) should start the week
 * now. It starts when the account is Premium, no week is stored, and the
 * upgrade is known to be recent, by either of two signals:
 *
 * - this device saw the account on Free before (it upgraded since), or
 * - the account itself is younger than the week, so the upgrade must be too
 *   (someone who signed up and upgraded on web, then opened the phone).
 *
 * A Premium account with neither is a long-standing member on a new device
 * or a new app version, and gets no "first week" card.
 *
 * @param {{
 *   existing: PremiumFirstWeekState | null,
 *   isPremium: boolean,
 *   seenFree: boolean,
 *   accountCreatedAt?: string | number | null,
 *   now?: number,
 * }} facts
 *   accountCreatedAt: the auth user's created_at (ISO string or ms epoch).
 */
export function premiumFirstWeekShouldStart({ existing, isPremium, seenFree, accountCreatedAt, now = Date.now() }) {
  if (existing || !isPremium) return false;
  if (seenFree) return true;
  const created = typeof accountCreatedAt === 'number' ? accountCreatedAt : Date.parse(accountCreatedAt || '');
  return Number.isFinite(created) && created <= now && now - created <= PREMIUM_FIRST_WEEK_DAYS * DAY_MS;
}

/** @param {PremiumFirstWeekState} state @param {number} [now] */
export function hidePremiumFirstWeek(state, now = Date.now()) {
  return { ...state, hiddenUntil: now + PREMIUM_FIRST_WEEK_HIDE_DAYS * DAY_MS };
}

/**
 * Whether the card shows: a week was started on this device, it is still
 * that week, it is not hidden or closed, and the account is Premium now (a
 * cancelled trial takes the card away with the features).
 *
 * @param {PremiumFirstWeekState | null} state
 * @param {{ isPremium: boolean, now?: number }} options
 */
export function premiumFirstWeekVisible(state, { isPremium, now = Date.now() }) {
  if (!state || !isPremium || state.closed) return false;
  if (now - state.startedAt > PREMIUM_FIRST_WEEK_DAYS * DAY_MS) return false;
  if (state.hiddenUntil && now < state.hiddenUntil) return false;
  return true;
}

/**
 * Each step and whether it is done, from real data only.
 *
 * "Pick a theme" goes while Premium themes are hidden, and "Follow someone"
 * while person alerts or Your people are (features.js). Tests pass
 * showTheme / showPeople to check the full card.
 *
 * @param {{ themeChosen: boolean, peopleCount: number, calendarOn: boolean, smartListCount: number, showTheme?: boolean, showPeople?: boolean }} facts
 * @returns {{ steps: Array<{ id: PremiumFirstWeekId, done: boolean }>, doneCount: number, total: number, allDone: boolean }}
 */
export function derivePremiumFirstWeek({ themeChosen, peopleCount, calendarOn, smartListCount, showTheme = CUSTOM_LOOKS_ENABLED, showPeople = PERSON_ALERTS_ENABLED && FOLLOWS_ENABLED }) {
  const done = {
    theme: !!themeChosen,
    people: peopleCount > 0,
    calendar: !!calendarOn,
    smartList: smartListCount > 0,
  };
  const steps = PREMIUM_FIRST_WEEK_IDS
    .filter(id => (showTheme || id !== 'theme') && (showPeople || id !== 'people'))
    .map(id => ({ id, done: done[id] }));
  const doneCount = steps.filter(step => step.done).length;
  return { steps, doneCount, total: steps.length, allDone: doneCount === steps.length };
}

/** Where each step's button leads. Web routes; mobile maps them to its own. */
export const PREMIUM_FIRST_WEEK_PATHS = Object.freeze({
  theme: '/settings/themes',
  people: '/your-people',
  // all=1: the full section, where the calendar link is (see membership.js).
  calendar: '/settings?section=connections&all=1',
  smartList: '/my-lists',
});

/** @typedef {'theme' | 'appIcon' | 'smartList'} PremiumFirstWeekCardId */

/**
 * Home's top card (homeTopCards.js): three things Premium unlocks that can
 * be opened straight from the card. Themes and app icons go while Premium
 * looks are hidden (features.js). Not a checklist: nothing ticks, so the
 * card reads no extra data.
 *
 * @param {{ showLooks?: boolean }} [options]
 * @returns {PremiumFirstWeekCardId[]}
 */
export function premiumFirstWeekCardSteps({ showLooks = CUSTOM_LOOKS_ENABLED } = {}) {
  return showLooks ? ['theme', 'appIcon', 'smartList'] : ['smartList'];
}
