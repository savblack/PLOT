import assert from 'node:assert/strict';
import test from 'node:test';
import { createCustomListRecord, createdListRevert, deleteCustomListRecord, customListCreationError, customListRenameError, customListRenameMessage, isListRenameRefusal, sharedListCreationRefusal, isListCreationRefusal, isCustomListCeilingError, isCustomListLimitError, isSmartListPremiumError, CUSTOM_LIST_CEILING_CODE, CUSTOM_LIST_LIMIT_CODE, SMART_LIST_PREMIUM_CODE } from '../../customListCreation.js';
import { CUSTOM_LISTS } from '../../copy/customLists.js';
import { MODERATION } from '../../copy/moderation.js';
import { readFileSync } from 'node:fs';


function client(result, permission = { data: false, error: null }) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push(table);
      return { insert(row) {
        calls.push(row);
        return { select: () => ({ single: async () => result }) };
      } };
    },
    async rpc(name) { calls.push(name); return permission; },
  };
}

test('successful creation trims the name and preserves the owner', async () => {
  const db = client({ data: { id: 'new-list' }, error: null });
  assert.deepEqual(await createCustomListRecord(db, 'owner', '  Weekend  '), { id: 'new-list' });
  assert.deepEqual(db.calls, ['user_custom_lists', { user_id: 'owner', name: 'Weekend' }]);
});

test('a concurrent insert rejected by the cap produces the shared coming-soon message', async () => {
  const db = client({ error: { code: 'P0001', message: CUSTOM_LIST_LIMIT_CODE } });
  await assert.rejects(createCustomListRecord(db, 'owner', 'Sixth'), error => {
    assert.equal(error.code, CUSTOM_LIST_LIMIT_CODE);
    assert.equal(customListCreationError(error, 'fallback'), CUSTOM_LISTS.limitMessage);
    assert.equal(isCustomListLimitError(error), true);
    assert.match(error.message, /5 custom lists.*Plot Premium has unlimited custom lists/);
    return true;
  });
  assert.equal(db.calls.length, 2);
});

test('older RLS cap rejection checks the current server allowance', async () => {
  const db = client({ error: { code: '42501' } });
  await assert.rejects(createCustomListRecord(db, 'owner', 'Sixth'), { code: CUSTOM_LIST_LIMIT_CODE });
  assert.equal(db.calls.at(-1), 'can_create_custom_list');
});

test('unrelated permission failures and failed entitlement checks are not called a cap', async () => {
  for (const permission of [{ data: true }, { data: false, error: { message: 'offline' } }]) {
    const failure = { code: '42501', message: 'access denied' };
    await assert.rejects(createCustomListRecord(client({ error: failure }, permission), 'owner', 'List'), error => error === failure);
    assert.equal(customListCreationError(failure, 'Could not create'), 'Could not create');
  }
});

test('network/database failures are preserved', async () => {
  const failure = { code: 'NETWORK_ERROR', message: 'offline' };
  const db = client({ error: failure });
  await assert.rejects(createCustomListRecord(db, 'owner', 'List'), error => error === failure);
  assert.equal(db.calls.length, 2);
});

test('only the cap code counts as a list-limit error', () => {
  assert.equal(isCustomListLimitError({ code: CUSTOM_LIST_LIMIT_CODE }), true);
  assert.equal(isCustomListLimitError({ code: '42501' }), false);
  assert.equal(isCustomListLimitError(new Error('network')), false);
  assert.equal(isCustomListLimitError(null), false);
});

test('a smart list sends its rules with the insert', async () => {
  const db = client({ data: { id: 'smart' }, error: null });
  const rules = { v: 1, source: 'discover', mediaType: 'movie', genreIds: [] };
  await createCustomListRecord(db, 'owner', ' Friday ', { rules });
  assert.deepEqual(db.calls, ['user_custom_lists', { user_id: 'owner', name: 'Friday', rules }]);
});

test('the database refusing smart list rules becomes the Premium gate', async () => {
  const db = client({ error: { code: 'P0001', message: SMART_LIST_PREMIUM_CODE } });
  await assert.rejects(createCustomListRecord(db, 'owner', 'Smart', { rules: { v: 1 } }), error => {
    assert.equal(isSmartListPremiumError(error), true);
    assert.equal(isCustomListLimitError(error), false);
    return true;
  });
});

/* ── Deleting, for Delete list and for undoing a create ── */

function deleteClient(error = null) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        delete() {
          const filters = [];
          const chain = {
            eq(column, value) { filters.push([column, value]); return chain; },
            then(resolve, reject) { calls.push({ table, filters }); return Promise.resolve({ error }).then(resolve, reject); },
          };
          return chain;
        },
      };
    },
  };
}

test('deleteCustomListRecord deletes only the owner\'s list, by id', async () => {
  const db = deleteClient();
  await deleteCustomListRecord(db, 'owner', 'list-1');
  assert.deepEqual(db.calls, [{ table: 'user_custom_lists', filters: [['id', 'list-1'], ['user_id', 'owner']] }]);
});

test('deleteCustomListRecord surfaces a refused delete', async () => {
  const db = deleteClient({ code: '42501', message: 'rls' });
  await assert.rejects(deleteCustomListRecord(db, 'owner', 'list-1'), error => error.code === '42501');
});

test('createdListRevert deletes first, then puts the screen back; a failed delete leaves it', async () => {
  const order = [];
  const ok = deleteClient();
  await createdListRevert({ client: ok, userId: 'owner', listId: 'l1', onReverted: () => order.push('reverted') })();
  assert.equal(ok.calls.length, 1);
  assert.deepEqual(order, ['reverted']);

  const refused = deleteClient({ code: '42501', message: 'rls' });
  await assert.rejects(createdListRevert({ client: refused, userId: 'owner', listId: 'l1', onReverted: () => order.push('again') })());
  assert.deepEqual(order, ['reverted'], 'the list is still there, so the screen keeps it');
});

test('a refused list name gets its own message, not the generic one', () => {
  assert.equal(
    customListCreationError({ code: 'PLT01', message: 'list_name_not_allowed' }, 'Could not create'),
    'That isn’t allowed on Plot. Please change it and try again.',
  );
});

test('the 1,000-list ceiling has its own message, never the Free cap or a Premium offer', async () => {
  const db = client({ error: { code: 'P0001', message: CUSTOM_LIST_CEILING_CODE } });
  await assert.rejects(createCustomListRecord(db, 'owner', 'One more'), error => {
    assert.equal(error.code, CUSTOM_LIST_CEILING_CODE);
    assert.equal(error.message, CUSTOM_LISTS.ceilingMessage);
    assert.equal(isCustomListCeilingError(error), true);
    assert.equal(isCustomListLimitError(error), false);
    assert.equal(customListCreationError(error, 'fallback'), CUSTOM_LISTS.ceilingMessage);
    return true;
  });
  // No can_create_custom_list follow-up: the trigger already said why.
  assert.equal(db.calls.length, 2);
});

test('the ceiling message reads plainly', () => {
  assert.equal(CUSTOM_LISTS.ceilingMessage, 'You have reached 1,000 lists, the most Plot can hold.');
  assert.doesNotMatch(CUSTOM_LISTS.ceilingMessage, /Premium|\u2014/);
});

test('the raw database ceiling error maps to the ceiling message too', () => {
  const raw = { code: 'P0001', message: CUSTOM_LIST_CEILING_CODE };
  assert.equal(isCustomListCeilingError(raw), true);
  assert.equal(customListCreationError(raw, 'fallback'), CUSTOM_LISTS.ceilingMessage);
  assert.equal(isCustomListCeilingError({ code: 'P0001', message: CUSTOM_LIST_LIMIT_CODE }), false);
  assert.equal(isCustomListCeilingError(null), false);
});

test('a refused list name reaches the caller as a refusal, not a fault', async () => {
  const refused = { code: 'PLT01', message: 'list_name_not_allowed' };
  const db = client({ error: refused });
  await assert.rejects(createCustomListRecord(db, 'owner', 'Refused'), error => {
    assert.equal(error, refused);
    assert.equal(isListCreationRefusal(error), true);
    assert.equal(isListCreationRefusal(error, { smart: true }), true);
    assert.equal(customListCreationError(error, 'fallback'), 'That isn’t allowed on Plot. Please change it and try again.');
    return true;
  });
});

test('isListCreationRefusal covers the cap, the ceiling and the smart gate, never a fault', () => {
  assert.equal(isListCreationRefusal({ code: CUSTOM_LIST_LIMIT_CODE }), true);
  assert.equal(isListCreationRefusal({ code: CUSTOM_LIST_CEILING_CODE }), true);
  assert.equal(isListCreationRefusal({ code: SMART_LIST_PREMIUM_CODE }), false, 'plain lists never hit the smart gate');
  assert.equal(isListCreationRefusal({ code: SMART_LIST_PREMIUM_CODE }, { smart: true }), true);
  assert.equal(isListCreationRefusal({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isListCreationRefusal(new Error('network')), false);
  assert.equal(isListCreationRefusal(null), false);
});

test('useCustomLists rethrows refusals from both create paths instead of swallowing them', () => {
  const source = readFileSync(new URL('../../useCustomLists.js', import.meta.url), 'utf8');
  assert.match(source, /const createList = [\s\S]*?if \(isListCreationRefusal\(error\)\) throw error;/);
  assert.match(source, /const createSmartList = [\s\S]*?if \(isListCreationRefusal\(error, \{ smart: true \}\)\) throw error;/);
});

/* ── Renaming a list ── */

test('a refused new name gets the moderation message; any other failure the generic one', () => {
  const refused = { code: 'PLT01', message: 'list_name_not_allowed' };
  assert.equal(isListRenameRefusal(refused), true);
  assert.equal(customListRenameError(refused), MODERATION.textNotAllowed);
  assert.equal(isListRenameRefusal({ code: '42501', message: 'permission denied' }), false);
  assert.equal(customListRenameError({ code: '42501', message: 'permission denied' }), CUSTOM_LISTS.renameFailed);
  assert.equal(customListRenameError(null), CUSTOM_LISTS.renameFailed);
  assert.doesNotMatch(CUSTOM_LISTS.renameFailed, /\u2014/);
});

test('customListRenameMessage: null when saved, a message for a refusal or a fault', async () => {
  assert.equal(await customListRenameMessage(async () => ({ id: 'l1', name: 'New' }), 'l1', 'New'), null);
  assert.equal(await customListRenameMessage(async () => null, 'l1', 'New'), CUSTOM_LISTS.renameFailed);
  const refused = async () => { throw { code: 'PLT01', message: 'list_name_not_allowed' }; };
  assert.equal(await customListRenameMessage(refused, 'l1', 'Admin'), MODERATION.textNotAllowed);
  const calls = [];
  await customListRenameMessage(async (...args) => { calls.push(args); return {}; }, 'l1', 'Name');
  assert.deepEqual(calls, [['l1', 'Name']]);
});

test('useCustomLists rethrows a refused rename on both paths and never reports it as action_failed', () => {
  const source = readFileSync(new URL('../../useCustomLists.js', import.meta.url), 'utf8');
  const rename = source.match(/const renameList = [\s\S]*?\n {2}\}, \[userId, isShared\]\);/)[0];
  assert.equal(rename.match(/if \(isListRenameRefusal\(error\)\) throw error;/g)?.length, 2);
  // The refusal is rethrown before the action_failed report, so it never reaches it.
  assert.ok(rename.lastIndexOf('isListRenameRefusal') < rename.indexOf('reportActionFailure'));
});

/* ── Shared lists (create_shared_list) ── */

test('a shared list at the 1,000-list ceiling gets the ceiling message', () => {
  const refusal = sharedListCreationRefusal({ code: 'P0001', message: CUSTOM_LIST_CEILING_CODE });
  assert.equal(refusal.code, CUSTOM_LIST_CEILING_CODE);
  assert.equal(isListCreationRefusal(refusal), true);
  assert.equal(customListCreationError(refusal, 'fallback'), CUSTOM_LISTS.ceilingMessage);
});

test('a shared list refused by the Free cap or the name screen keeps its message', () => {
  const cap = sharedListCreationRefusal({ code: 'P0001', message: CUSTOM_LIST_LIMIT_CODE });
  assert.equal(cap.code, CUSTOM_LIST_LIMIT_CODE);
  assert.equal(customListCreationError(cap, 'fallback'), CUSTOM_LISTS.limitMessage);
  const name = { code: 'PLT01', message: 'list_name_not_allowed' };
  assert.equal(sharedListCreationRefusal(name), name);
  assert.equal(customListCreationError(sharedListCreationRefusal(name), 'fallback'), MODERATION.textNotAllowed);
});

test('other shared list failures are faults, not refusals', () => {
  for (const failure of [{ code: 'P0001', message: 'premium_required' }, { code: 'P0001', message: 'not_allowed' }, new Error('offline'), null]) {
    assert.equal(sharedListCreationRefusal(failure), null);
  }
});

test('useCustomLists rethrows shared list refusals instead of returning null', () => {
  const source = readFileSync(new URL('../../useCustomLists.js', import.meta.url), 'utf8');
  assert.match(source, /const createSharedList = [\s\S]*?const refusal = sharedListCreationRefusal\(error\);\s*if \(refusal\) throw refusal;/);
});
