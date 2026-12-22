import assert from 'node:assert/strict';
import test from 'node:test';
import {
  finishingTouchesCard, finishingTouchesVisible, parseFinishingTouches, serialiseFinishingTouches, startFinishingTouches,
} from '../../finishingTouches.js';
import { FINISHING_TOUCHES } from '../../copy/finishingTouches.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 22);
const state = startFinishingTouches(T0);
/** The steps the app shows today: follows and person alerts are switched off. */
const base = { savedCount: 0, followingCount: 0, importDone: false, peopleCount: 0, progressDone: false, showProgress: true, showFriends: false, showPeople: false };

test('the card lists only the steps not done yet', () => {
  assert.deepEqual(finishingTouchesCard({ state, setupDone: true, signals: base, now: T0 }), { steps: ['watchlist', 'progress', 'import'], doneCount: 0, total: 3 });
  assert.deepEqual(
    finishingTouchesCard({ state, setupDone: true, signals: { ...base, savedCount: 4, progressDone: true }, now: T0 }),
    { steps: ['import'], doneCount: 2, total: 3 },
  );
});

test('it goes when the last step is done', () => {
  assert.equal(finishingTouchesCard({ state, setupDone: true, signals: { ...base, savedCount: 4, progressDone: true, importDone: true }, now: T0 }), null);
});

test('it waits for Get set up, and never shows to an account that did not start it here', () => {
  assert.equal(finishingTouchesCard({ state, setupDone: false, signals: base, now: T0 }), null);
  assert.equal(finishingTouchesCard({ state: null, setupDone: true, signals: base, now: T0 }), null);
});

test('it stops after 30 days, and the X closes it for good', () => {
  assert.equal(finishingTouchesCard({ state, setupDone: true, signals: base, now: T0 + 31 * DAY }), null);
  // What the card's X stores (apps/mobile/lib/finishingTouches.ts).
  const closed = { ...state, closed: true };
  assert.equal(finishingTouchesCard({ state: closed, setupDone: true, signals: base, now: T0 + DAY }), null);
  assert.equal(finishingTouchesVisible(parseFinishingTouches(serialiseFinishingTouches(closed)), T0 + DAY), false);
});

test('the progress step is left out when the watchlist has no show', () => {
  assert.deepEqual(finishingTouchesCard({ state, setupDone: true, signals: { ...base, showProgress: false }, now: T0 }).steps, ['watchlist', 'import']);
});

test('every step the card can list has words', () => {
  const C = FINISHING_TOUCHES.card;
  assert.equal(C.left(1), 'One thing left to make Plot yours.');
  assert.equal(C.left(3), '3 things left to make Plot yours.');
  assert.ok(C.steps.watchlist.title && C.steps.watchlist.sub);
  assert.equal(C.steps.progress.title('Severance'), 'Mark where you’re up to in Severance');
  assert.ok(FINISHING_TOUCHES.steps.import.title && C.steps.import.sub);
  assert.doesNotMatch(JSON.stringify(C) + C.left(2), /—|journal|\btype\b/i);
});
