import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { TYPE_GROUPS, typeGroupFor, typeAccess, canTrack, loadFreeType, chooseFreeType, isReadOnlyRefusal } from '../../freeType.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

test('every kind belongs to one of the three types', () => {
  assert.deepEqual(TYPE_GROUPS, ['screen', 'books', 'games']);
  assert.equal(typeGroupFor('movie'), 'screen');
  assert.equal(typeGroupFor('tv'), 'screen');
  assert.equal(typeGroupFor('book'), 'books');
  assert.equal(typeGroupFor('audiobook'), 'books');
  assert.equal(typeGroupFor('game'), 'games');
  assert.equal(typeGroupFor('podcast'), null);
  assert.equal(typeGroupFor('toString'), null);
  assert.equal(typeGroupFor(undefined), null);
});

const EVERYTHING = { screen: 'full', books: 'full', games: 'full', everything: true, needsChoice: false, freeType: null };

test('Premium and the 14 days open everything, whatever was picked before', () => {
  assert.deepEqual(typeAccess({ isPremium: true }), EVERYTHING);
  assert.deepEqual(typeAccess({ isPremium: true, trialEnded: true, freeType: 'books' }), EVERYTHING);
  assert.deepEqual(typeAccess({ trialActive: true }), EVERYTHING);
  assert.deepEqual(typeAccess({ trialActive: true, freeType: 'games' }), EVERYTHING);
});

test('a picked type stays in full and the others become read-only', () => {
  assert.deepEqual(typeAccess({ trialEnded: true, freeType: 'books' }),
    { screen: 'read_only', books: 'full', games: 'read_only', everything: false, needsChoice: false, freeType: 'books' });
  assert.equal(typeAccess({ freeType: 'screen' }).games, 'read_only');
  assert.equal(typeAccess({ freeType: 'screen' }).screen, 'full');
});

test('after the 14 days with nothing picked, the person has to choose', () => {
  assert.deepEqual(typeAccess({ trialEnded: true }),
    { screen: 'read_only', books: 'read_only', games: 'read_only', everything: false, needsChoice: true, freeType: null });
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
  assert.equal(canTrack(access, 'podcast'), false);
  assert.equal(canTrack(typeAccess({ trialEnded: true }), 'movie'), false);
  assert.equal(canTrack(typeAccess(), 'game'), true);
  assert.equal(canTrack(null, 'movie'), false);
});

/** A client whose choose_free_type behaves like the database's: the first choice stands. */
function setup(rows = [], { rpcError = null, raceTo = null, readError = null } = {}) {
  const chosen = [];
  const failures = [];
  const calls = [];
  const client = createInMemorySupabase({ tables: { account_free_type: rows } });
  client.rpc = async (name, args) => {
    calls.push([name, args]);
    if (rpcError) return { data: null, error: rpcError };
    const table = client.__db.tables.account_free_type;
    if (raceTo) table.push({ free_type: raceTo });
    if (table.length && table[0].free_type !== args.p_type) return { data: null, error: { message: 'free_type_already_chosen', code: 'P0001' } };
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
  assert.deepEqual(chosen, [{ type: 'books' }]);
  assert.equal(failures.length, 0);
});

test('the same choice again succeeds without saving or counting twice', async () => {
  const { chosen, calls } = setup([{ free_type: 'books' }]);
  assert.deepEqual(await chooseFreeType('books'), { ok: true, freeType: 'books', alreadyChosen: false, error: null });
  assert.equal(calls.length, 0);
  assert.equal(chosen.length, 0);
});

test('a different choice later changes nothing', async () => {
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
