import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import {
  TYPE_GROUPS, typeGroupFor, typeAccess, canTrack, loadFreeType, chooseFreeType, isReadOnlyRefusal,
  freePlanAccess, loadFreePlan, forgetFreePlan, planDate, screenReadOnly, hidesTrackControls, premiumExtrasOn, premiumExtrasStatus,
} from '../../freeType.js';
import { on, FREE_PLAN_CHANGED_EVENT, NOTICE_EVENT } from '../../events.js';
import { reportActionFailure, readOnlyRefusalMessage, FAILED_ACTIONS } from '../../actionFailures.js';
import { FREE_PLAN } from '../../copy/freePlan.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

test('every kind belongs to one of the four types', () => {
  assert.deepEqual(TYPE_GROUPS, ['screen', 'books', 'games', 'anime']);
  assert.equal(typeGroupFor('movie'), 'screen');
  assert.equal(typeGroupFor('tv'), 'screen');
  assert.equal(typeGroupFor('book'), 'books');
  assert.equal(typeGroupFor('audiobook'), 'books');
  assert.equal(typeGroupFor('game'), 'games');
  assert.equal(typeGroupFor('anime'), 'anime');
  assert.equal(typeGroupFor('manga'), 'anime');
  assert.equal(typeGroupFor('podcast'), null);
  assert.equal(typeGroupFor('toString'), null);
  assert.equal(typeGroupFor(undefined), null);
});

const EVERYTHING = { screen: 'full', books: 'full', games: 'full', anime: 'full', everything: true, needsChoice: false, freeType: null };

test('Premium and the 14 days open everything, whatever was picked before', () => {
  assert.deepEqual(typeAccess({ isPremium: true }), EVERYTHING);
  assert.deepEqual(typeAccess({ isPremium: true, trialEnded: true, freeType: 'books' }), EVERYTHING);
  assert.deepEqual(typeAccess({ trialActive: true }), EVERYTHING);
  assert.deepEqual(typeAccess({ trialActive: true, freeType: 'games' }), EVERYTHING);
});

test('a picked type stays in full and the others become read-only', () => {
  assert.deepEqual(typeAccess({ trialEnded: true, freeType: 'books' }),
    { screen: 'read_only', books: 'full', games: 'read_only', anime: 'read_only', everything: false, needsChoice: false, freeType: 'books' });
  assert.equal(typeAccess({ freeType: 'screen' }).games, 'read_only');
  assert.equal(typeAccess({ freeType: 'screen' }).screen, 'full');
  assert.equal(typeAccess({ freeType: 'screen' }).anime, 'read_only');
  assert.deepEqual(typeAccess({ trialEnded: true, freeType: 'anime' }),
    { screen: 'read_only', books: 'read_only', games: 'read_only', anime: 'full', everything: false, needsChoice: false, freeType: 'anime' });
});

test('after the 14 days with nothing picked, the person has to choose', () => {
  assert.deepEqual(typeAccess({ trialEnded: true }),
    { screen: 'read_only', books: 'read_only', games: 'read_only', anime: 'read_only', everything: false, needsChoice: true, freeType: null });
  // A stored value that is not a type is no choice at all.
  assert.equal(typeAccess({ trialEnded: true, freeType: 'podcasts' }).needsChoice, true);
});

test('an account that has never had a trial end is not limited', () => {
  assert.deepEqual(typeAccess(), EVERYTHING);
  assert.deepEqual(typeAccess({ isPremium: false, trialActive: false, trialEnded: false, freeType: null }), EVERYTHING);
});

test('canTrack follows the access for the kind\'s type', () => {
  const access = typeAccess({ trialEnded: true, freeType: 'books' });
  assert.equal(canTrack(access, 'book'), true);
  assert.equal(canTrack(access, 'audiobook'), true);
  assert.equal(canTrack(access, 'movie'), false);
  assert.equal(canTrack(access, 'game'), false);
  assert.equal(canTrack(access, 'anime'), false);
  assert.equal(canTrack(access, 'manga'), false);
  const animeAccess = typeAccess({ trialEnded: true, freeType: 'anime' });
  assert.equal(canTrack(animeAccess, 'anime'), true);
  assert.equal(canTrack(animeAccess, 'manga'), true);
  assert.equal(canTrack(animeAccess, 'tv'), false);
  assert.equal(canTrack(access, 'podcast'), false);
  assert.equal(canTrack(typeAccess({ trialEnded: true }), 'movie'), false);
  assert.equal(canTrack(typeAccess(), 'game'), true);
  assert.equal(canTrack(null, 'movie'), false);
});

/** A client whose choose_free_type behaves like the database's: a change needs a 30-day-old choice (`oldEnough`). */
function setup(rows = [], { rpcError = null, raceTo = null, readError = null, oldEnough = false } = {}) {
  const chosen = [];
  const failures = [];
  const calls = [];
  const client = createInMemorySupabase({ tables: { account_free_type: rows } });
  client.rpc = async (name, args) => {
    calls.push([name, args]);
    if (rpcError) return { data: null, error: rpcError };
    const table = client.__db.tables.account_free_type;
    if (raceTo) table.push({ free_type: raceTo });
    if (table.length && table[0].free_type !== args.p_type) {
      // A change: saved once the current choice is 30 days old.
      if (!oldEnough) return { data: null, error: { message: 'free_type_already_chosen', code: 'P0001' } };
      table[0].free_type = args.p_type;
      return { data: true, error: null };
    }
    const made = !table.length;
    if (made) table.push({ free_type: args.p_type });
    return { data: made, error: null };
  };
  if (readError) {
    const from = client.from.bind(client);
    client.from = (table) => (table === 'account_free_type'
      ? { select: () => ({ maybeSingle: async () => ({ data: null, error: readError }) }) }
      : from(table));
  }
  configure({
    supabaseClient: client,
    onFreeTypeChosen: (payload) => chosen.push(payload),
    onActionFailed: (payload) => failures.push(payload),
    onLoadFailed: () => {},
  });
  return { client, chosen, failures, calls };
}

test('loadFreeType returns the choice, or null when there is none', async () => {
  setup();
  assert.deepEqual(await loadFreeType(), { freeType: null, error: null });
  setup([{ free_type: 'games' }]);
  assert.deepEqual(await loadFreeType(), { freeType: 'games', error: null });
  setup([{ free_type: 'nonsense' }]);
  assert.equal((await loadFreeType()).freeType, null);
});

test('a first choice is saved and counted once', async () => {
  const { chosen, failures, calls } = setup();
  assert.deepEqual(await chooseFreeType('books', { source: 'trial_end' }),
    { ok: true, freeType: 'books', alreadyChosen: false, error: null });
  assert.deepEqual(calls, [['choose_free_type', { p_type: 'books' }]]);
  assert.deepEqual(chosen, [{ type: 'books', changed: false }]);
  assert.equal(failures.length, 0);
});

test('the same choice again succeeds without saving or counting twice', async () => {
  const { chosen, calls } = setup([{ free_type: 'books' }]);
  assert.deepEqual(await chooseFreeType('books'), { ok: true, freeType: 'books', alreadyChosen: false, error: null });
  assert.equal(calls.length, 0);
  assert.equal(chosen.length, 0);
});

test('answering the question again with something else changes nothing', async () => {
  const { client, chosen, failures, calls } = setup([{ free_type: 'books' }]);
  assert.deepEqual(await chooseFreeType('games'), { ok: false, freeType: 'books', alreadyChosen: true, error: null });
  assert.equal(client.__db.tables.account_free_type[0].free_type, 'books');
  assert.equal(calls.length + chosen.length + failures.length, 0);
});

test('a choice made elsewhere in the meantime is reported as already chosen, not as a failure', async () => {
  const { chosen, failures } = setup([], { raceTo: 'screen' });
  assert.deepEqual(await chooseFreeType('games'), { ok: false, freeType: 'screen', alreadyChosen: true, error: null });
  assert.equal(chosen.length + failures.length, 0);
});

test('the same choice made elsewhere a moment earlier succeeds without being counted again', async () => {
  const { chosen, failures, calls } = setup([], { raceTo: 'games' });
  assert.deepEqual(await chooseFreeType('games'), { ok: true, freeType: 'games', alreadyChosen: false, error: null });
  assert.equal(calls.length, 1);
  assert.equal(chosen.length + failures.length, 0);
});

test('when the current choice cannot be read, nothing is saved or counted', async () => {
  const { chosen, calls } = setup([], { readError: { message: 'timeout', code: '57014' } });
  const result = await chooseFreeType('books');
  assert.equal(result.ok, false);
  assert.equal(result.alreadyChosen, false);
  assert.ok(result.error);
  assert.equal(calls.length + chosen.length, 0);
});

test('a failed save reports action_failed and no choice', async () => {
  const { chosen, failures } = setup([], { rpcError: { message: 'connection reset', code: '08006' } });
  const result = await chooseFreeType('screen', { source: 'trial_end' });
  assert.equal(result.ok, false);
  assert.equal(result.alreadyChosen, false);
  assert.equal(chosen.length, 0);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].action, 'free_type_choose');
});

test('something that is not a type is refused before any request', async () => {
  const { calls, failures } = setup();
  assert.equal((await chooseFreeType('podcasts')).ok, false);
  assert.equal(calls.length + failures.length, 0);
});

test('isReadOnlyRefusal recognises the database refusing a read-only type, and nothing else', () => {
  assert.equal(isReadOnlyRefusal({ code: '42501', message: 'screen_read_only' }), true);
  assert.equal(isReadOnlyRefusal({ code: '42501', message: 'new row violates row-level security policy for table "media_library"' }), true);
  // An import or a pull refused by an edge function.
  assert.equal(isReadOnlyRefusal({ error: 'Movies and TV are read-only', code: 'screen_read_only' }), true);
  // Another table's refusal, another error, or no error at all.
  assert.equal(isReadOnlyRefusal({ code: '42501', message: 'new row violates row-level security policy for table "profiles"' }), false);
  assert.equal(isReadOnlyRefusal({ code: '23505', message: 'screen_read_only' }), false);
  assert.equal(isReadOnlyRefusal({ message: 'screen_read_only' }), false);
  assert.equal(isReadOnlyRefusal(null), false);
});

// ── The 14 days (my_free_plan, 20261213100000) ──────────────────────────────

const SOON = '2027-02-01T00:00:00+00:00';
const PAST = '2027-01-01T00:00:00+00:00';

test('while the rule is off, or before the plan is read, everything is open', () => {
  for (const plan of [null, undefined, { freeType: null, trialEndsAt: null, trialEnded: false }]) {
    const access = freePlanAccess(plan);
    assert.equal(access.everything, true);
    assert.equal(access.needsChoice, false);
  }
});

test('inside the 14 days everything is open and nobody is asked', () => {
  const access = freePlanAccess({ freeType: null, trialEndsAt: SOON, trialEnded: false });
  assert.equal(access.everything, true);
  assert.equal(access.needsChoice, false);
});

test('the database says when the 14 days are over, not the date on the phone', () => {
  const access = freePlanAccess({ freeType: null, trialEndsAt: PAST, trialEnded: true });
  assert.equal(access.needsChoice, true);
  assert.equal(canTrack(access, 'movie') || canTrack(access, 'book') || canTrack(access, 'game'), false);
  // A date in the past with the database still saying "not over": not asked.
  assert.equal(freePlanAccess({ freeType: null, trialEndsAt: '2020-01-01T00:00:00+00:00', trialEnded: false }).needsChoice, false);
});

test('a choice limits the account whatever else the plan says, as the database does', () => {
  for (const rest of [{ trialEndsAt: PAST, trialEnded: true }, { trialEndsAt: SOON, trialEnded: false }, { trialEndsAt: null, trialEnded: false }]) {
    const access = freePlanAccess({ freeType: 'games', ...rest });
    assert.equal(access.freeType, 'games');
    assert.equal(canTrack(access, 'game'), true);
    assert.equal(canTrack(access, 'movie'), false);
    assert.equal(access.needsChoice, false);
  }
});

test('Premium is never asked and never limited', () => {
  for (const plan of [{ freeType: 'books', trialEndsAt: PAST, trialEnded: true }, { freeType: null, trialEndsAt: PAST, trialEnded: true }]) {
    for (const access of [
      freePlanAccess(plan, { isPremium: true }),
      // The database's answer is enough when the app's own copy says no.
      freePlanAccess({ ...plan, premium: true }, { isPremium: false }),
    ]) {
      assert.equal(access.everything, true);
      assert.equal(access.needsChoice, false);
    }
  }
});

function planSetup(answer) {
  const client = createInMemorySupabase({});
  let calls = 0;
  client.rpc = async (name) => { assert.equal(name, 'my_free_plan'); calls += 1; return answer(); };
  const loadFailures = [];
  configure({ supabaseClient: client, onLoadFailed: (p) => loadFailures.push(p) });
  forgetFreePlan();
  return { loadFailures, calls: () => calls };
}

test('the plan is read once per person and shared', async () => {
  const { calls } = planSetup(() => ({ data: { free_type: 'books', trial_ends_at: '2027-01-01T00:00:00+00:00', trial_ended: true, can_change: true, can_change_at: '2027-02-14T00:00:00+00:00', premium: false }, error: null }));
  const [a, b] = await Promise.all([loadFreePlan('user-a'), loadFreePlan('user-a')]);
  assert.deepEqual(a, { freeType: 'books', trialStartsAt: null, trialStarted: false, trialEndsAt: '2027-01-01T00:00:00+00:00', trialEnded: true, canChange: true, canChangeAt: '2027-02-14T00:00:00+00:00', premium: false, picked: true, error: null });
  assert.equal(a, b);
  assert.equal(calls(), 1);
  // Somebody else signs in: their own read.
  await loadFreePlan('user-b');
  assert.equal(calls(), 2);
});

test('an answer that is not a plan is read as no plan', async () => {
  planSetup(() => ({ data: { free_type: 'podcasts', trial_ends_at: 12, trial_ended: 'yes', can_change: 1, can_change_at: 3 }, error: null }));
  assert.deepEqual(await loadFreePlan('user-a'), { freeType: null, trialStartsAt: null, trialStarted: false, trialEndsAt: null, trialEnded: false, canChange: false, canChangeAt: null, premium: false, picked: true, error: null });
  planSetup(() => ({ data: null, error: null }));
  assert.deepEqual(await loadFreePlan('user-a'), { freeType: null, trialStartsAt: null, trialStarted: false, trialEndsAt: null, trialEnded: false, canChange: false, canChangeAt: null, premium: false, picked: true, error: null });
});

test('a failed read is reported, not kept, and asked again next time', async () => {
  let fail = true;
  const { loadFailures, calls } = planSetup(() => (fail
    ? { data: null, error: { message: 'timeout', code: '57014' } }
    : { data: { free_type: null, trial_ends_at: null }, error: null }));
  const first = await loadFreePlan('user-a');
  assert.ok(first.error);
  assert.equal(first.freeType, null);
  assert.equal(loadFailures.length, 1);
  assert.equal(loadFailures[0].resource, 'free_type');
  fail = false;
  assert.equal((await loadFreePlan('user-a')).error, null);
  assert.equal(calls(), 2);
});

test('making the choice tells every screen to read the plan again', async () => {
  setup();
  let told = 0;
  const stop = on(FREE_PLAN_CHANGED_EVENT, () => { told += 1; });
  try {
    assert.equal((await chooseFreeType('books')).ok, true);
    assert.equal(told, 1);
    // Refused before any request: nothing changed, nobody is told.
    assert.equal((await chooseFreeType('podcasts')).ok, false);
    assert.equal(told, 1);
  } finally { stop(); }
});

// ── A refused save explains itself ──────────────────────────────────────────

test('a save refused as read-only shows the reason once, and other failures show nothing', () => {
  configure({ onActionFailed: () => {} });
  const notices = [];
  const stop = on(NOTICE_EVENT, (payload) => notices.push(payload.message));
  try {
    reportActionFailure(FAILED_ACTIONS.WATCH_PROGRESS, { code: '42501', message: 'screen_read_only' });
    reportActionFailure(FAILED_ACTIONS.MEDIA_ITEM_SAVE, { code: '42501', message: 'new row violates row-level security policy for table "media_library"' });
    reportActionFailure(FAILED_ACTIONS.WATCHLIST_SAVE, { code: '42501', message: 'new row violates row-level security policy for table "list_items"' });
    reportActionFailure(FAILED_ACTIONS.MARK_WATCHED, { code: '23505', message: 'duplicate key' });
    reportActionFailure(FAILED_ACTIONS.MARK_WATCHED, null);
  } finally { stop(); }
  // Only movies and TV are announced: the books and games library refuses a
  // missing item with the same error as a read-only plan.
  assert.deepEqual(notices, [FREE_PLAN.readOnly.screen]);
  assert.equal(readOnlyRefusalMessage({ code: 'screen_read_only' }), FREE_PLAN.readOnly.screen);
  assert.equal(readOnlyRefusalMessage({ code: '57014', message: 'timeout' }), null);
});

test('the notice is still shown when nothing listens for the failure event', () => {
  configure({ onActionFailed: () => { throw new Error('analytics down'); } });
  const notices = [];
  const stop = on(NOTICE_EVENT, (payload) => notices.push(payload.message));
  try { reportActionFailure(FAILED_ACTIONS.RATING_SET, { code: '42501', message: 'screen_read_only' }); } finally { stop(); }
  assert.deepEqual(notices, [FREE_PLAN.readOnly.screen]);
});

// ── Changing the choice, once every 30 days ─────────────────────────────────

test('a change from Settings is saved when the choice is old enough, and counted as a change', async () => {
  const { client, chosen, failures, calls } = setup([{ free_type: 'books' }], { oldEnough: true });
  assert.deepEqual(await chooseFreeType('games', { source: 'settings', change: true }),
    { ok: true, freeType: 'games', alreadyChosen: false, error: null });
  assert.deepEqual(calls, [['choose_free_type', { p_type: 'games' }]]);
  assert.equal(client.__db.tables.account_free_type[0].free_type, 'games');
  assert.deepEqual(chosen, [{ type: 'games', changed: true }]);
  assert.equal(failures.length, 0);
});

test('a change too soon is refused by the database, keeps the choice and is not a failure', async () => {
  const { client, chosen, failures, calls } = setup([{ free_type: 'books' }]);
  assert.deepEqual(await chooseFreeType('games', { change: true }),
    { ok: false, freeType: 'books', alreadyChosen: true, error: null });
  assert.equal(calls.length, 1);
  assert.equal(client.__db.tables.account_free_type[0].free_type, 'books');
  assert.equal(chosen.length + failures.length, 0);
});

test('changing to what is already kept saves nothing', async () => {
  const { chosen, calls } = setup([{ free_type: 'books' }], { oldEnough: true });
  assert.equal((await chooseFreeType('books', { change: true })).ok, true);
  assert.equal(calls.length + chosen.length, 0);
});

test('a plan date reads as a US date, and nothing for something that is not a date', () => {
  assert.equal(planDate('2027-01-12T12:00:00+00:00'), 'January 12');
  assert.equal(planDate(null), '');
  assert.equal(planDate('soon'), '');
});

test('movie and TV controls hide only for someone who picked something else', () => {
  assert.equal(screenReadOnly(typeAccess({ trialEnded: true, freeType: 'books' })), true);
  assert.equal(screenReadOnly(typeAccess({ trialEnded: true, freeType: 'games' })), true);
  assert.equal(screenReadOnly(typeAccess({ trialEnded: true, freeType: 'screen' })), false);
  // Premium, whatever they picked before.
  assert.equal(screenReadOnly(typeAccess({ isPremium: true, freeType: 'books' })), false);
  // Not answered yet: the database does not limit them, so nothing hides.
  assert.equal(screenReadOnly(typeAccess({ trialEnded: true })), false);
  assert.equal(screenReadOnly(typeAccess({})), false);
  assert.equal(screenReadOnly(null), false);
});

test('save controls hide for every kind the free plan does not keep, and only those', () => {
  const books = typeAccess({ trialEnded: true, freeType: 'books' });
  // Kept: shown. Everything else: hidden.
  assert.equal(hidesTrackControls(books, 'book'), false);
  assert.equal(hidesTrackControls(books, 'audiobook'), false);
  for (const kind of ['movie', 'tv', 'game', 'anime', 'manga']) assert.equal(hidesTrackControls(books, kind), true, kind);
  const screen = typeAccess({ trialEnded: true, freeType: 'screen' });
  assert.equal(hidesTrackControls(screen, 'movie'), false);
  assert.equal(hidesTrackControls(screen, 'tv'), false);
  for (const kind of ['book', 'audiobook', 'game', 'anime', 'manga']) assert.equal(hidesTrackControls(screen, kind), true, kind);
  // Premium and the 14 days: nothing hides, whatever was picked before.
  for (const kind of ['movie', 'tv', 'book', 'audiobook', 'game', 'anime', 'manga']) {
    assert.equal(hidesTrackControls(typeAccess({ isPremium: true, freeType: 'games' }), kind), false, kind);
    assert.equal(hidesTrackControls(typeAccess({ trialActive: true }), kind), false, kind);
    // Not answered yet, the plan still loading, or no plan at all: never hidden on a guess.
    assert.equal(hidesTrackControls(typeAccess({ trialEnded: true }), kind), false, kind);
    assert.equal(hidesTrackControls(typeAccess({}), kind), false, kind);
    assert.equal(hidesTrackControls(null, kind), false, kind);
  }
  // A kind Plot does not have has no controls to hide.
  assert.equal(hidesTrackControls(books, 'podcast'), false);
  // The whole-surface answer for movies and TV is the same function.
  assert.equal(screenReadOnly(books), hidesTrackControls(books, 'movie'));
  assert.equal(screenReadOnly(screen), hidesTrackControls(screen, 'tv'));
});

test('Premium extras are on for members and inside the 14 days, and off quietly after', async () => {
  const { canUseFamily, effectiveFamily } = await import('../../themes.js');
  const trial = { freeType: null, trialStarted: true, trialEndsAt: '2099-01-01T00:00:00Z', trialEnded: false, premium: false, picked: false };
  // Before the window opens (1 Jan 2027 for anyone who signed up before then).
  const notYet = { ...trial, trialStarted: false };
  const over = { freeType: null, trialEndsAt: '2000-01-01T00:00:00Z', trialEnded: true, premium: false, picked: false };
  const picked = { ...over, freeType: 'books', picked: true };
  const ruleOff = { freeType: null, trialEndsAt: null, trialEnded: false, premium: false, picked: true };
  // A member, by the app's answer or the database's.
  assert.equal(premiumExtrasOn(true, null), true);
  assert.equal(premiumExtrasOn(false, { ...over, premium: true }), true);
  // "Premium is on for 14 days": the trial opens them.
  assert.equal(premiumExtrasOn(false, trial), true);
  assert.equal(premiumExtrasOn(null, trial), true);
  // Not before the 14 days begin: locked, and not unknown.
  assert.equal(premiumExtrasOn(false, notYet), false);
  assert.equal(premiumExtrasOn(false, { ...trial, trialStarted: undefined }), false);
  // After the 14 days without Premium, picked or not, and with the rule off: off.
  assert.equal(premiumExtrasOn(false, over), false);
  assert.equal(premiumExtrasOn(false, picked), false);
  assert.equal(premiumExtrasOn(false, ruleOff), false);
  assert.equal(premiumExtrasOn(false, null), false);
  // Not known yet: never taken away on a guess.
  assert.equal(premiumExtrasOn(null, null), null);
  assert.equal(premiumExtrasOn(undefined, null), null);
  assert.equal(premiumExtrasOn(false, null, { planPending: true }), null);
  // Through the themes gate: a Premium family can be picked in the 14 days, and
  // after them shows as the default without the stored pick being touched.
  assert.equal(canUseFamily('sage', premiumExtrasOn(false, trial), true), true);
  assert.equal(effectiveFamily('sage', premiumExtrasOn(false, trial), true), 'sage');
  assert.equal(canUseFamily('sage', premiumExtrasOn(false, over), true), false);
  assert.equal(effectiveFamily('sage', premiumExtrasOn(false, over), true), 'default');
  assert.equal(effectiveFamily('sage', premiumExtrasOn(false, null, { planPending: true }), true), 'sage');
});

test('premiumExtrasStatus: "ended" only when the database says the 14 days are over and nobody says Premium', () => {
  const trial = { freeType: null, trialStarted: true, trialEndsAt: '2027-01-01T00:00:00Z', trialEnded: false, premium: false, picked: false };
  const over = { ...trial, trialEnded: true, freeType: 'screen' };
  const overNoPick = { ...trial, trialEnded: true };
  const pickedEarly = { ...trial, freeType: 'books', picked: true };
  const ruleOff = { freeType: null, trialEndsAt: null, trialEnded: false, premium: false, picked: true };
  assert.equal(premiumExtrasStatus(true, null), 'on');
  assert.equal(premiumExtrasStatus(false, trial), 'on');
  // Before 1 Jan: off, never "ended", so a saved Premium theme is kept for then.
  assert.equal(premiumExtrasStatus(false, { ...trial, trialStarted: false }), 'off');
  assert.equal(premiumExtrasStatus(false, { ...over, premium: true }), 'on');
  assert.equal(premiumExtrasStatus(false, over), 'ended');
  assert.equal(premiumExtrasStatus(false, overNoPick), 'ended');
  assert.equal(premiumExtrasStatus(false, pickedEarly), 'ended');
  // Not known, or nothing says the days ran out: never "ended".
  assert.equal(premiumExtrasStatus(null, over), 'unknown');
  assert.equal(premiumExtrasStatus(false, null, { planPending: true }), 'unknown');
  assert.equal(premiumExtrasStatus(false, null), 'off', 'no plan (rule off, or not read) clears nothing');
  assert.equal(premiumExtrasStatus(false, ruleOff), 'off');
});

test('the day-15 question is asked once, until it is answered or put away', async () => {
  const { shouldAskFreeType } = await import('../../freeType.js');
  const over = { freeType: 'screen', trialEndsAt: PAST, trialEnded: true, premium: false, picked: false };
  // Over, not Premium, no answer of its own: asked, although the database reports Movies and TV.
  assert.equal(shouldAskFreeType(over), true);
  // Answered (a row of its own), even if the answer is Movies and TV.
  assert.equal(shouldAskFreeType({ ...over, picked: true }), false);
  // Put away on this device.
  assert.equal(shouldAskFreeType(over, { dismissed: true }), false);
  // Premium, by the database or by the app's own copy.
  assert.equal(shouldAskFreeType({ ...over, premium: true }), false);
  assert.equal(shouldAskFreeType(over, { isPremium: true }), false);
  // Inside the 14 days, with no plan, or from a server that does not send `picked`: never asked.
  assert.equal(shouldAskFreeType({ ...over, trialEnded: false }), false);
  assert.equal(shouldAskFreeType(null), false);
  assert.equal(shouldAskFreeType({ ...over, picked: true, freeType: null }), false);
});

test('putting the question away leaves movies and TV in full and the rest read-only', () => {
  const access = freePlanAccess({ freeType: 'screen', trialEndsAt: PAST, trialEnded: true, premium: false, picked: false });
  assert.equal(access.screen, 'full');
  assert.deepEqual([access.books, access.games, access.anime], ['read_only', 'read_only', 'read_only']);
  assert.equal(screenReadOnly(access), false);
});
