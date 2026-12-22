// "Rate Plot on the App Store": when Home may ask, and what it remembers.
//
// The rule follows Apple's guidance for asking for a rating: ask only after
// someone has really used the app, never while they are setting up, never
// straight after something went wrong, never more than a few times, and never
// make anything depend on the answer. The card links to the App Store's own
// write-a-review page. Nothing in Plot is held back from someone who does
// not rate, and the card never asks "are you enjoying Plot?" first.
//
// Pure, so web could ask the same way later. Like finishingTouches.js, this
// module owns only the key, the encoding and the rules; the app reads and
// writes the stored value (AsyncStorage on the phone). Per account, per
// device: there is no table for it.

import { EVENTS } from './analyticsEvents.js';

/** Plot's App Store listing (apps/mobile/eas.json, submit.production.ios.ascAppId). */
export const APP_STORE_ID = '6797167864';

/** Opens the App Store on Plot's page with the review sheet up. */
export const APP_STORE_REVIEW_URL = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;

/** The account has to be at least this old. */
export const RATE_PLOT_MIN_ACCOUNT_DAYS = 7;
/** Titles saved, being watched or logged before the card may ask. Twice what set-up asks for. */
export const RATE_PLOT_MIN_TITLES = 10;
/** No second ask sooner than this after the last one. */
export const RATE_PLOT_REST_DAYS = 120;
/** An ask nobody answers is taken off Home after this long. */
export const RATE_PLOT_OPEN_DAYS = 14;
/** The most the card ever asks one account on one device. */
export const RATE_PLOT_MAX_ASKS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @typedef {object} RatePlotState
 * @property {number} [askedAt]    ms epoch, when the latest ask first showed
 * @property {number} asks         how many times the card has asked
 * @property {boolean} [dismissed] "Not now" on the latest ask
 * @property {boolean} [opened]    the person opened the App Store from the card: never ask again
 */

/** @param {string} userId */
export function ratePlotKey(userId) {
  return `plot.ratePlot.${userId}`;
}

/**
 * Decode a stored value. Anything unreadable is "never asked".
 * @param {string | null | undefined} value
 * @returns {RatePlotState}
 */
export function parseRatePlot(value) {
  if (!value) return { asks: 0 };
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return { asks: 0 };
    const asks = Number.isInteger(parsed.asks) && parsed.asks > 0 ? parsed.asks : 0;
    return {
      asks,
      ...(typeof parsed.askedAt === 'number' && Number.isFinite(parsed.askedAt) ? { askedAt: parsed.askedAt } : {}),
      ...(parsed.dismissed === true ? { dismissed: true } : {}),
      ...(parsed.opened === true ? { opened: true } : {}),
    };
  } catch {
    return { asks: 0 };
  }
}

/** @param {RatePlotState} state */
export function serialiseRatePlot(state) {
  return JSON.stringify(state);
}

/** Whether the latest ask is still on Home: shown, not answered, not too old. */
function askOpen(state, now) {
  return state.askedAt != null && !state.dismissed && now - state.askedAt < RATE_PLOT_OPEN_DAYS * DAY_MS;
}

/**
 * Whether Home may show the card now.
 *
 * @param {{
 *   state: RatePlotState | null,
 *   accountCreatedAt?: string | number | null,
 *   titlesCount?: number,
 *   setupDone?: boolean,
 *   sessionTrouble?: boolean,
 *   now?: number,
 * }} facts
 *   state: null until the stored value has been read (no card).
 *   accountCreatedAt: the auth user's created_at (ISO string or ms epoch).
 *   titlesCount: titles saved, being watched or logged (countOwnTitles).
 *   setupDone: "Get set up" is finished, so the person is past onboarding.
 *   sessionTrouble: a save failed or a plan limit was met since the app
 *   opened (ratePlotSessionTrouble).
 */
export function ratePlotDue({ state, accountCreatedAt, titlesCount = 0, setupDone = false, sessionTrouble = false, now = Date.now() }) {
  if (!state || state.opened) return false;
  if (!setupDone || sessionTrouble) return false;
  const created = typeof accountCreatedAt === 'number' ? accountCreatedAt : Date.parse(accountCreatedAt || '');
  if (!Number.isFinite(created) || now - created < RATE_PLOT_MIN_ACCOUNT_DAYS * DAY_MS) return false;
  if (!(Number(titlesCount) >= RATE_PLOT_MIN_TITLES)) return false;
  if (askOpen(state, now)) return true;
  if (state.asks >= RATE_PLOT_MAX_ASKS) return false;
  return state.askedAt == null || now - state.askedAt >= RATE_PLOT_REST_DAYS * DAY_MS;
}

/**
 * The card is on screen. The first time in an ask this starts the clock and
 * counts it; while that ask is still open it changes nothing.
 * @param {RatePlotState} state
 * @param {number} [now]
 * @returns {RatePlotState}
 */
export function noteRatePlotShown(state, now = Date.now()) {
  if (state.opened || askOpen(state, now)) return state;
  return { asks: state.asks + 1, askedAt: now };
}

/** "Not now": this ask is over. @param {RatePlotState} state @returns {RatePlotState} */
export function dismissRatePlot(state) {
  return { ...state, dismissed: true };
}

/** The App Store was opened from the card: never ask again. @param {RatePlotState} state @returns {RatePlotState} */
export function noteRatePlotOpened(state) {
  return { ...state, opened: true };
}

/* ── Trouble this session ──
 * A failed save, a screen that would not load, or a Free plan limit, since
 * the app opened. Kept in memory only: a new session starts clean. The apps
 * pass every analytics event name through noteRatePlotEvent, so nothing has
 * to remember to report trouble separately. */

const TROUBLE_EVENTS = new Set([EVENTS.ACTION_FAILED, EVENTS.LOAD_FAILED, EVENTS.PREMIUM_GATE_HIT]);
let trouble = false;
const listeners = new Set();

/** Mark this session as one not to ask in. */
export function noteRatePlotTrouble() {
  if (trouble) return;
  trouble = true;
  for (const listener of listeners) listener();
}

/**
 * Called by each app's track() with the event name it is sending.
 * @param {string} event
 */
export function noteRatePlotEvent(event) {
  if (TROUBLE_EVENTS.has(event)) noteRatePlotTrouble();
}

export function ratePlotSessionTrouble() {
  return trouble;
}

/** For useSyncExternalStore. @param {() => void} listener */
export function subscribeRatePlotTrouble(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Tests only. */
export function resetRatePlotSession() {
  trouble = false;
}
