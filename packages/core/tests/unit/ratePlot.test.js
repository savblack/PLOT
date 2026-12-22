import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APP_STORE_REVIEW_URL, RATE_PLOT_MAX_ASKS, RATE_PLOT_MIN_TITLES, dismissRatePlot, noteRatePlotEvent, noteRatePlotOpened,
  noteRatePlotShown, parseRatePlot, ratePlotDue, ratePlotKey, ratePlotSessionTrouble, resetRatePlotSession,
  serialiseRatePlot, subscribeRatePlotTrouble,
} from '../../ratePlot.js';
import { EVENTS } from '../../analyticsEvents.js';
import { RATE_PLOT } from '../../copy/ratePlot.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 22);
/** Someone the card may ask: set up, a month in, twelve titles, a quiet session. */
const ok = { state: { asks: 0 }, accountCreatedAt: T0 - 30 * DAY, titlesCount: 12, setupDone: true, sessionTrouble: false, now: T0 };

test('asks someone who is set up, a week in, with ten titles and no trouble this session', () => {
  assert.equal(ratePlotDue(ok), true);
  assert.equal(ratePlotDue({ ...ok, accountCreatedAt: new Date(T0 - 30 * DAY).toISOString() }), true);
});

test('never during set-up, in the first week, or before ten titles', () => {
  assert.equal(ratePlotDue({ ...ok, setupDone: false }), false);
  assert.equal(ratePlotDue({ ...ok, accountCreatedAt: T0 - 6 * DAY }), false);
  assert.equal(ratePlotDue({ ...ok, accountCreatedAt: T0 - 7 * DAY }), true);
  assert.equal(ratePlotDue({ ...ok, titlesCount: RATE_PLOT_MIN_TITLES - 1 }), false);
  assert.equal(ratePlotDue({ ...ok, titlesCount: RATE_PLOT_MIN_TITLES }), true);
  // No sign-up date to go on: do not ask.
  assert.equal(ratePlotDue({ ...ok, accountCreatedAt: null }), false);
  // The stored value has not been read yet.
  assert.equal(ratePlotDue({ ...ok, state: null }), false);
});

test('never in a session where a save failed or a plan limit was met', () => {
  assert.equal(ratePlotDue({ ...ok, sessionTrouble: true }), false);
  // Even an ask that is already open steps aside for the rest of the session.
  assert.equal(ratePlotDue({ ...ok, state: { asks: 1, askedAt: T0 - DAY }, sessionTrouble: true }), false);
});

test('an open ask stays for 14 days, then rests for 120 days from when it began', () => {
  const asked = noteRatePlotShown({ asks: 0 }, T0);
  assert.deepEqual(asked, { asks: 1, askedAt: T0 });
  // Seeing it again inside the same ask counts nothing more.
  assert.equal(noteRatePlotShown(asked, T0 + 3 * DAY), asked);
  assert.equal(ratePlotDue({ ...ok, state: asked, now: T0 + 13 * DAY }), true);
  assert.equal(ratePlotDue({ ...ok, state: asked, now: T0 + 15 * DAY }), false);
  assert.equal(ratePlotDue({ ...ok, state: asked, now: T0 + 119 * DAY }), false);
  assert.equal(ratePlotDue({ ...ok, state: asked, now: T0 + 120 * DAY }), true);
  assert.deepEqual(noteRatePlotShown(asked, T0 + 120 * DAY), { asks: 2, askedAt: T0 + 120 * DAY });
});

test('"Not now" stays dismissed for 120 days', () => {
  const dismissed = dismissRatePlot(noteRatePlotShown({ asks: 0 }, T0));
  assert.equal(ratePlotDue({ ...ok, state: dismissed, now: T0 + DAY }), false);
  assert.equal(ratePlotDue({ ...ok, state: dismissed, now: T0 + 119 * DAY }), false);
  assert.equal(ratePlotDue({ ...ok, state: dismissed, now: T0 + 121 * DAY }), true);
});

test('three asks at most, and never again once the App Store was opened', () => {
  const spent = { asks: RATE_PLOT_MAX_ASKS, askedAt: T0 - 400 * DAY, dismissed: true };
  assert.equal(ratePlotDue({ ...ok, state: spent }), false);
  const opened = noteRatePlotOpened(noteRatePlotShown({ asks: 0 }, T0));
  assert.equal(ratePlotDue({ ...ok, state: opened, now: T0 + DAY }), false);
  assert.equal(ratePlotDue({ ...ok, state: opened, now: T0 + 500 * DAY }), false);
  assert.equal(noteRatePlotShown(opened, T0 + 500 * DAY), opened);
});

test('the stored value round-trips, and an unreadable one is "never asked"', () => {
  assert.equal(ratePlotKey('u1'), 'plot.ratePlot.u1');
  const state = { asks: 2, askedAt: T0, dismissed: true };
  assert.deepEqual(parseRatePlot(serialiseRatePlot(state)), state);
  assert.deepEqual(parseRatePlot(serialiseRatePlot({ asks: 1, askedAt: T0, opened: true })), { asks: 1, askedAt: T0, opened: true });
  assert.deepEqual(parseRatePlot(null), { asks: 0 });
  assert.deepEqual(parseRatePlot('{nope'), { asks: 0 });
  assert.deepEqual(parseRatePlot('{"asks":-4,"askedAt":"soon"}'), { asks: 0 });
});

test('a failed save, a failed load or a plan limit marks the session; other events do not', () => {
  resetRatePlotSession();
  let told = 0;
  const stop = subscribeRatePlotTrouble(() => { told += 1; });
  noteRatePlotEvent(EVENTS.WATCHLIST_SAVED);
  assert.equal(ratePlotSessionTrouble(), false);
  noteRatePlotEvent(EVENTS.PREMIUM_GATE_HIT);
  assert.equal(ratePlotSessionTrouble(), true);
  noteRatePlotEvent(EVENTS.ACTION_FAILED);
  assert.equal(told, 1);
  stop();
  resetRatePlotSession();
  noteRatePlotEvent(EVENTS.ACTION_FAILED);
  assert.equal(ratePlotSessionTrouble(), true);
  resetRatePlotSession();
  noteRatePlotEvent(EVENTS.LOAD_FAILED);
  assert.equal(ratePlotSessionTrouble(), true);
  resetRatePlotSession();
});

test('the link is the App Store review page, and the card asks outright', () => {
  assert.equal(APP_STORE_REVIEW_URL, 'https://apps.apple.com/app/id6797167864?action=write-review');
  for (const line of [RATE_PLOT.title, RATE_PLOT.body, RATE_PLOT.cta]) {
    assert.doesNotMatch(line, /enjoy|love|happy|—/i);
  }
});
