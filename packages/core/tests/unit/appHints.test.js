import assert from 'node:assert/strict';
import test from 'node:test';

import {
  APP_HINT_IDS, MAKE_PLOT_YOURS_AFTER_DAYS, appHintsKey, countAppHintSession, dismissAppHint, eligibleAppHints, emptyAppHints,
  importedBeforeSignal, inThemeTrial, markAppHintDone, parseAppHints, pickAppHint, reportHintUsed, serialiseAppHints, themesHintShows,
} from '../../appHints.js';
import { configure } from '../../config.js';
import { APP_HINTS } from '../../copy/appHints.js';
import { typeAccess } from '../../freeType.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-23T12:00:00Z');
const SWITCHES = { themesOn: true, catalogOn: true, timezoneOffsetMinutes: 0 };
// A plan inside the 14 days, `day` days in (day 0: the first day).
const trialPlan = (day) => ({
  freeType: null, trialEnded: false, trialStarted: true, premium: false, picked: false, canChange: false, canChangeAt: null,
  trialEndsAt: new Date(NOW + (14 - day) * DAY).toISOString(),
});
const overPlan = { ...trialPlan(15), trialEnded: true, trialEndsAt: new Date(NOW - DAY).toISOString(), freeType: 'screen' };
const returning = { ...emptyAppHints(), sessions: 3 };
// Someone a few days in with everything loaded and nothing left to suggest
// except what a test turns on.
const base = (over = {}) => ({
  platform: /** @type {'web'} */ ('web'), now: NOW, isPremium: false, plan: trialPlan(3), titlesCount: 12,
  history: [{ tmdb_id: 1, media_type: 'movie', title: 'Heat', rating: 4 }], watchingCount: 0, alertsOn: true,
  mediaCount: 3, importedBefore: true, access: typeAccess({ trialActive: true }), setupShowing: false, readOnly: false, otherNotice: false, ...over,
});
const idsOf = (hints) => hints.map(h => h.id);

test('every hint has copy, and no copy uses an em dash or calls media a "type"', () => {
  for (const id of APP_HINT_IDS) {
    const c = APP_HINTS.hints[id];
    assert.ok(c, id);
    const body = typeof c.body === 'function' ? c.body('Heat') : c.body;
    for (const text of [c.title, body, c.action]) {
      assert.ok(text && !text.includes('\u2014'), `${id}: ${text}`);
      // Media is never a "type" (the verb, "Type whatever you feel like", is fine).
      assert.doesNotMatch(text, /\btypes\b|\btype of\b|\bmedia type\b/i);
    }
  }
  assert.ok(!APP_HINTS.tryThemes.includes('\u2014'));
});

test('Make Plot yours: only inside the 14 days, never to Premium, never read-only', () => {
  const show = (over, state = returning) => idsOf(eligibleAppHints(base(over), state, SWITCHES)).includes('make-plot-yours');
  assert.equal(show({}), true);
  assert.equal(show({ isPremium: true }), false);
  assert.equal(show({ isPremium: null }), false, 'never on an unknown Premium answer');
  assert.equal(show({ plan: { ...trialPlan(3), premium: true } }), false);
  assert.equal(show({ plan: overPlan }), false, 'not after the 14 days');
  assert.equal(show({ plan: { ...trialPlan(3), freeType: 'screen' } }), false, 'not once a free pick is kept');
  assert.equal(show({ plan: null }), false);
  assert.equal(show({ readOnly: true }), false);
  assert.equal(idsOf(eligibleAppHints(base(), returning, { ...SWITCHES, themesOn: false })).includes('make-plot-yours'), false);
});

test('Make Plot yours waits for Get set up to finish or two days in, whichever is first', () => {
  const show = (over) => idsOf(eligibleAppHints(base(over), returning, SWITCHES)).includes('make-plot-yours');
  assert.equal(show({ plan: trialPlan(0), setupShowing: true }), false, 'day one with Get set up still up');
  assert.equal(show({ plan: trialPlan(0), setupShowing: false }), true, 'Get set up done on day one');
  assert.equal(show({ plan: trialPlan(1.9), setupShowing: true }), false);
  assert.equal(show({ plan: trialPlan(MAKE_PLOT_YOURS_AFTER_DAYS), setupShowing: true }), true, 'two days in');
  assert.equal(show({ plan: trialPlan(0), setupShowing: undefined }), false, 'unknown set-up waits');
});

test('Make Plot yours goes first, and is gone for good once put away or Themes is opened', () => {
  assert.equal(pickAppHint(base({ watchingCount: 2, alertsOn: false }), returning, SWITCHES)?.id, 'make-plot-yours');
  const dismissed = dismissAppHint(returning, 'make-plot-yours');
  assert.notEqual(pickAppHint(base(), dismissed, SWITCHES)?.id, 'make-plot-yours');
  const opened = markAppHintDone(returning, 'make-plot-yours');
  assert.notEqual(pickAppHint(base(), opened, SWITCHES)?.id, 'make-plot-yours');
});

test('a hint is hidden once the thing is done, from data the app already has', () => {
  const ids = (over) => idsOf(eligibleAppHints(base({ plan: overPlan, ...over }), returning, SWITCHES));
  // Rate: only with a finished title and no rating anywhere yet.
  assert.ok(!ids({}).includes('rate'));
  assert.ok(ids({ history: [{ tmdb_id: 7, media_type: 'tv', title: 'Severance', rating: null }] }).includes('rate'));
  assert.ok(!ids({ history: [] }).includes('rate'));
  assert.ok(!ids({ history: undefined }).includes('rate'), 'history not loaded');
  // Reminders: watching something and alerts known to be off.
  assert.ok(ids({ watchingCount: 1, alertsOn: false }).includes('reminders'));
  assert.ok(!ids({ watchingCount: 1, alertsOn: true }).includes('reminders'));
  assert.ok(!ids({ watchingCount: 0, alertsOn: false }).includes('reminders'));
  assert.ok(!ids({ watchingCount: 1, alertsOn: undefined }).includes('reminders'));
  // Library: only with the count known to be zero, and the catalog on.
  assert.ok(ids({ mediaCount: 0 }).includes('library'));
  assert.ok(!ids({ mediaCount: 2 }).includes('library'));
  assert.ok(!ids({ mediaCount: undefined }).includes('library'));
  assert.ok(!idsOf(eligibleAppHints(base({ plan: overPlan, mediaCount: 0 }), returning, { ...SWITCHES, catalogOn: false })).includes('library'));
  // Import: only when known not to have imported.
  assert.ok(ids({ importedBefore: false }).includes('import'));
  assert.ok(!ids({ importedBefore: true }).includes('import'));
  assert.ok(!ids({ importedBefore: undefined }).includes('import'));
  // Search stays until its action is used.
  assert.ok(ids({}).includes('search'));
  assert.ok(!idsOf(eligibleAppHints(base({ plan: overPlan }), markAppHintDone(returning, 'search'), SWITCHES)).includes('search'));
});

test('the rate hint is about the newest finished title without a rating', () => {
  const history = [
    { tmdb_id: 9, media_type: 'tv', title: 'Slow Horses', rating: null },
    { tmdb_id: 3, media_type: 'movie', title: 'Heat', rating: null },
  ];
  const rate = eligibleAppHints(base({ plan: overPlan, history }), returning, SWITCHES).find(h => h.id === 'rate');
  assert.deepEqual(rate?.subject, { tmdb_id: 9, media_type: 'tv', title: 'Slow Horses' });
  assert.equal(rate?.target, 'title');
});

test('platforms: Describe search is iPhone only', () => {
  assert.ok(!idsOf(eligibleAppHints(base(), returning, SWITCHES)).includes('describe-search'));
  assert.ok(idsOf(eligibleAppHints(base({ platform: 'ios' }), returning, SWITCHES)).includes('describe-search'));
});

test('first session with nothing saved: only the basic Search hint', () => {
  const first = countAppHintSession(emptyAppHints());
  const fresh = base({ titlesCount: 0, history: [], watchingCount: 0, importedBefore: false, mediaCount: 0, plan: trialPlan(0), setupShowing: false });
  assert.deepEqual(idsOf(eligibleAppHints(fresh, first, SWITCHES)), ['search']);
  // Once something is saved, or from the second session, the rest can show.
  assert.ok(eligibleAppHints({ ...fresh, titlesCount: 1 }, first, SWITCHES).length > 1);
  assert.ok(eligibleAppHints(fresh, countAppHintSession(first), SWITCHES).length > 1);
});

test('read-only: hints whose action saves are left out', () => {
  const ids = idsOf(eligibleAppHints(base({ plan: overPlan, readOnly: true, importedBefore: false, history: [{ tmdb_id: 7, media_type: 'tv', title: 'X', rating: null }] }), returning, SWITCHES));
  assert.ok(!ids.includes('import'));
  assert.ok(!ids.includes('rate'));
});

test('rotation: one hint at a time, a new one each local day, nothing beside another note', () => {
  const s = base({ plan: overPlan, importedBefore: false, mediaCount: 0, watchingCount: 1, alertsOn: false });
  const all = idsOf(eligibleAppHints(s, returning, SWITCHES));
  assert.deepEqual(all, ['search', 'import', 'library', 'reminders']);
  const seen = [];
  for (let d = 0; d < all.length; d += 1) seen.push(pickAppHint({ ...s, now: NOW + d * DAY }, returning, SWITCHES)?.id);
  assert.deepEqual([...seen].sort(), [...all].sort(), 'each takes a turn');
  // Stable within a day.
  assert.equal(pickAppHint({ ...s, now: NOW + 60 * 1000 }, returning, SWITCHES)?.id, pickAppHint(s, returning, SWITCHES)?.id);
  // The day turns at local midnight: 23:30 and 00:30 local differ.
  const lateLocal = Date.parse('2026-12-23T23:30:00Z');
  assert.notEqual(
    pickAppHint({ ...s, now: lateLocal }, returning, { ...SWITCHES, timezoneOffsetMinutes: 0 })?.id,
    pickAppHint({ ...s, now: lateLocal + 60 * 60 * 1000 }, returning, { ...SWITCHES, timezoneOffsetMinutes: 0 })?.id,
  );
  // A dismissed hint drops out of the turn.
  const after = dismissAppHint(returning, 'import');
  assert.ok(!idsOf(eligibleAppHints(s, after, SWITCHES)).includes('import'));
  assert.equal(pickAppHint({ ...s, otherNotice: true }, returning, SWITCHES), null);
  assert.equal(pickAppHint(base({ plan: overPlan }), markAppHintDone(returning, 'search'), SWITCHES), null, 'nothing left');
});

test('state: per account, survives a reload, ignores junk', () => {
  assert.equal(appHintsKey('u1'), 'plot.appHints.u1');
  assert.deepEqual(parseAppHints(null), emptyAppHints());
  assert.deepEqual(parseAppHints('{oops'), emptyAppHints());
  assert.deepEqual(parseAppHints(JSON.stringify({ dismissed: ['rate', 'nope'], done: 'x', sessions: -2, restDay: 'x' })), { dismissed: ['rate'], done: [], sessions: 0, restDay: null });
  const state = countAppHintSession(markAppHintDone(dismissAppHint(emptyAppHints(), 'search'), 'make-plot-yours'));
  assert.deepEqual(parseAppHints(serialiseAppHints(state)), state);
  assert.equal(dismissAppHint(state, 'search'), state, 'putting away twice changes nothing');
});

test('Settings "Try themes": inside the 14 days until Themes is opened', () => {
  assert.equal(themesHintShows({ isPremium: false, plan: trialPlan(5) }, emptyAppHints(), true), true);
  assert.equal(themesHintShows({ isPremium: false, plan: trialPlan(5) }, markAppHintDone(emptyAppHints(), 'make-plot-yours'), true), false);
  // Putting the Home hint away does not hide the Settings note.
  assert.equal(themesHintShows({ isPremium: false, plan: trialPlan(5) }, dismissAppHint(emptyAppHints(), 'make-plot-yours'), true), true);
  assert.equal(themesHintShows({ isPremium: true, plan: trialPlan(5) }, emptyAppHints(), true), false);
  assert.equal(themesHintShows({ isPremium: false, plan: overPlan }, emptyAppHints(), true), false);
  assert.equal(themesHintShows({ isPremium: false, plan: trialPlan(5) }, emptyAppHints(), false), false);
  assert.equal(inThemeTrial(null, trialPlan(5), true), false);
});

test('import signal: a finished import says yes, a small library says no, otherwise unknown', () => {
  assert.equal(importedBeforeSignal({ importDone: true, titlesCount: 0, historyCount: 0 }), true);
  assert.equal(importedBeforeSignal({ titlesCount: 3, historyCount: 2 }), false);
  assert.equal(importedBeforeSignal({ titlesCount: 40, historyCount: 200 }), undefined);
  assert.equal(importedBeforeSignal({}), undefined);
});

test('using a hint reports one event through the config seam', () => {
  const sent = [];
  configure({ onAppHintUsed: (p) => sent.push(p) });
  reportHintUsed('make-plot-yours', 'web');
  assert.deepEqual(sent, [{ hint: 'make-plot-yours', platform: 'web' }]);
  configure({ onAppHintUsed: () => { throw new Error('analytics down'); } });
  assert.doesNotThrow(() => reportHintUsed('search', 'ios'));
  configure({ onAppHintUsed: undefined });
});

test('library: only for someone whose plan lets them save a book or a game', () => {
  const ids = (access) => idsOf(eligibleAppHints(base({ plan: overPlan, mediaCount: 0, access }), returning, SWITCHES));
  assert.ok(ids(typeAccess({ trialActive: true })).includes('library'), 'the 14 days open everything');
  assert.ok(ids(typeAccess({ isPremium: true })).includes('library'));
  assert.ok(ids(typeAccess({ freeType: 'books', trialEnded: true })).includes('library'));
  assert.ok(ids(typeAccess({ freeType: 'games', trialEnded: true })).includes('library'));
  // Kept Movies and TV, or anime, for free: the database refuses a book.
  assert.ok(!ids(typeAccess({ freeType: 'screen', trialEnded: true })).includes('library'));
  assert.ok(!ids(typeAccess({ freeType: 'anime', trialEnded: true })).includes('library'));
  assert.ok(!ids(undefined).includes('library'), 'plan not known');
});

test('library: the action is the find-a-book-or-game target, not the Library page', () => {
  const hint = eligibleAppHints(base({ plan: overPlan, mediaCount: 0 }), returning, SWITCHES).find(h => h.id === 'library');
  assert.equal(hint?.target, 'library');
});

test('at most one tip a day: once today\'s is put away or used, nothing until the next local day', () => {
  const s = base({ plan: overPlan, importedBefore: false, mediaCount: 0, watchingCount: 1, alertsOn: false });
  const today = pickAppHint(s, returning, SWITCHES);
  assert.ok(today);
  const at = { now: NOW, timezoneOffsetMinutes: 0 };
  // Put away: no other tip the rest of the day, even though others qualify.
  const closed = dismissAppHint(returning, today.id, at);
  assert.ok(eligibleAppHints(s, closed, SWITCHES).length > 0);
  assert.equal(pickAppHint(s, closed, SWITCHES), null);
  assert.equal(pickAppHint({ ...s, now: NOW + 6 * 60 * 60 * 1000 }, closed, SWITCHES), null, 'later that day');
  // Used: the same.
  const used = markAppHintDone(returning, today.id, at);
  assert.equal(pickAppHint(s, used, SWITCHES), null);
  // The next local day, the next tip.
  const tomorrow = { ...s, now: NOW + DAY };
  assert.ok(pickAppHint(tomorrow, closed, SWITCHES));
  assert.notEqual(pickAppHint(tomorrow, closed, SWITCHES)?.id, today.id);
  // Done somewhere else (no `now`) does not use up the day.
  const elsewhere = markAppHintDone(returning, 'make-plot-yours');
  assert.ok(pickAppHint(s, elsewhere, SWITCHES));
  // Survives a reload.
  assert.equal(pickAppHint(s, parseAppHints(serialiseAppHints(closed)), SWITCHES), null);
});
