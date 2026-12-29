import test from 'node:test';
import assert from 'node:assert/strict';
import { accountDeletedNoticePending, clearAccountDeletedNotice, markAccountDeleted } from '../../accountDeletedNotice.js';

const memory = () => {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
};

test('the account-deleted notice is shown once', () => {
  const store = memory();
  assert.equal(accountDeletedNoticePending(store), false);
  markAccountDeleted(store);
  assert.equal(accountDeletedNoticePending(store), true);
  clearAccountDeletedNotice(store);
  assert.equal(accountDeletedNoticePending(store), false);
});

test('storage that throws or is missing never breaks the delete or the sign-in page', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.doesNotThrow(() => markAccountDeleted(broken));
  assert.equal(accountDeletedNoticePending(broken), false);
  assert.doesNotThrow(() => clearAccountDeletedNotice(broken));
  assert.equal(accountDeletedNoticePending(undefined), false);
});
