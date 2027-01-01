import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import {
  readSnapshot, writeSnapshot, flushSnapshots, hydrateSnapshots, clearSnapshots,
  _resetSnapshotMemory, SNAPSHOT_MAX_AGE_MS, SNAPSHOT_MAX_CHARS,
} from '../../deviceSnapshot.js';

/* The copy of a person's library kept on their device is what a screen draws
 * from before its fetch returns. These hold it to the promises that make that
 * safe: one account never reads another's copy, signing out removes every
 * copy, and a copy that is old, unreadable or too big to store is treated as
 * no copy at all, never shown in place of the truth.
 */

/** Storage that answers at once, like the browser's. */
function syncStorage({ full = false } = {}) {
  const items = new Map();
  return {
    items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { if (full) return false; items.set(key, value); return true; },
    removeItem: (key) => { items.delete(key); },
    keys: () => [...items.keys()],
  };
}

/** Storage that answers later, like the phone's. */
function asyncStorage() {
  const inner = syncStorage();
  return {
    items: inner.items,
    getItem: async (key) => inner.getItem(key),
    setItem: async (key, value) => { inner.setItem(key, value); },
    removeItem: async (key) => { inner.removeItem(key); },
    keys: async () => inner.keys(),
  };
}

function use(storage) {
  _resetSnapshotMemory();
  configure({ snapshotStorage: storage });
  return storage;
}

/** What a fresh start of the app sees: storage as it is, nothing in memory. */
const restart = () => _resetSnapshotMemory();

test.afterEach(() => { _resetSnapshotMemory(); configure({ snapshotStorage: undefined }); });

test('with no storage nothing is kept and nothing is read', () => {
  use(undefined);
  writeSnapshot('ann', 'watchlist', { items: [1] });
  flushSnapshots();
  assert.equal(readSnapshot('ann', 'watchlist'), null);
});

test('a copy written in one session is there on the next open', () => {
  const storage = use(syncStorage());
  writeSnapshot('ann', 'watchlist', { listId: 'l1', items: [{ id: 1 }] });
  // The same session reads it back before it has reached storage.
  assert.deepEqual(readSnapshot('ann', 'watchlist'), { listId: 'l1', items: [{ id: 1 }] });
  assert.equal(storage.items.size, 0, 'the write is gathered, not stored per call');
  flushSnapshots();
  restart();
  assert.deepEqual(readSnapshot('ann', 'watchlist'), { listId: 'l1', items: [{ id: 1 }] });
});

test('one account never reads another account\'s copy', () => {
  use(syncStorage());
  writeSnapshot('ann', 'history', [{ id: 1 }]);
  flushSnapshots();
  restart();
  assert.equal(readSnapshot('bob', 'history'), null);
  assert.equal(readSnapshot(null, 'history'), null);
  assert.deepEqual(readSnapshot('ann', 'history'), [{ id: 1 }]);
});

test('signing out removes every copy, in memory and on the device, and leaves other keys alone', async () => {
  const storage = use(syncStorage());
  storage.items.set('plot-cached-profile', '{}');
  writeSnapshot('ann', 'watchlist', { items: [1] });
  writeSnapshot('ann', 'history', [1]);
  flushSnapshots();
  writeSnapshot('ann', 'watching', [2]); // still waiting to be stored
  await clearSnapshots();
  flushSnapshots();
  assert.deepEqual([...storage.items.keys()], ['plot-cached-profile']);
  for (const name of ['watchlist', 'history', 'watching']) assert.equal(readSnapshot('ann', name), null);
});

test('a copy that is too old, unreadable or from another version is no copy', () => {
  const storage = use(syncStorage());
  const key = (name) => `plot-snapshot:ann:${name}`;
  storage.items.set(key('old'), JSON.stringify({ v: 1, at: Date.now() - SNAPSHOT_MAX_AGE_MS - 1000, value: [1] }));
  storage.items.set(key('future'), JSON.stringify({ v: 1, at: Date.now() + 86_400_000, value: [1] }));
  storage.items.set(key('broken'), '{not json');
  storage.items.set(key('shape'), JSON.stringify({ v: 999, at: Date.now(), value: [1] }));
  storage.items.set(key('good'), JSON.stringify({ v: 1, at: Date.now() - 1000, value: [1] }));
  for (const name of ['old', 'future', 'broken', 'shape', 'missing']) assert.equal(readSnapshot('ann', name), null, name);
  assert.deepEqual(readSnapshot('ann', 'good'), [1]);
});

test('a copy too big to store is dropped, along with the older one it replaces', () => {
  const storage = use(syncStorage());
  writeSnapshot('ann', 'history', [{ id: 1 }]);
  flushSnapshots();
  assert.equal(storage.items.size, 1);
  writeSnapshot('ann', 'history', ['x'.repeat(SNAPSHOT_MAX_CHARS)]);
  flushSnapshots();
  assert.equal(storage.items.size, 0, 'the older, smaller copy must not outlive the newer rows');
  restart();
  assert.equal(readSnapshot('ann', 'history'), null);
});

test('when storage refuses a write the older copy is removed, not left stale', () => {
  const storage = use(syncStorage());
  writeSnapshot('ann', 'watchlist', { items: [1] });
  flushSnapshots();
  const refusing = { ...storage, setItem: () => false };
  configure({ snapshotStorage: refusing });
  writeSnapshot('ann', 'watchlist', { items: [1, 2] });
  flushSnapshots();
  assert.equal(storage.items.size, 0);
  // A storage that throws (a full disk) is treated the same way.
  configure({ snapshotStorage: storage });
  writeSnapshot('ann', 'watchlist', { items: [1] });
  flushSnapshots();
  configure({ snapshotStorage: { ...storage, setItem: () => { throw new Error('QuotaExceededError'); } } });
  writeSnapshot('ann', 'watchlist', { items: [1, 2, 3] });
  flushSnapshots();
  assert.equal(storage.items.size, 0);
});

test('storage that answers later has no copy until it is hydrated', async () => {
  const storage = use(asyncStorage());
  storage.items.set('plot-snapshot:ann:watchlist', JSON.stringify({ v: 1, at: Date.now(), value: { items: [1] } }));
  storage.items.set('plot-snapshot:bob:watchlist', JSON.stringify({ v: 1, at: Date.now(), value: { items: [9] } }));
  assert.equal(readSnapshot('ann', 'watchlist'), null, 'a first render cannot wait for the phone\'s storage');
  await hydrateSnapshots('ann');
  assert.deepEqual(readSnapshot('ann', 'watchlist'), { items: [1] });
  assert.equal(readSnapshot('bob', 'watchlist'), null, 'only the signed-in account is read into memory');
});

test('hydrating does not replace a newer copy written this session', async () => {
  const storage = use(asyncStorage());
  storage.items.set('plot-snapshot:ann:watchlist', JSON.stringify({ v: 1, at: Date.now(), value: { items: [1] } }));
  writeSnapshot('ann', 'watchlist', { items: [1, 2] });
  await hydrateSnapshots('ann');
  assert.deepEqual(readSnapshot('ann', 'watchlist'), { items: [1, 2] });
});

test('storage that fails outright behaves like no storage', async () => {
  use({
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('SecurityError'); },
    removeItem: () => { throw new Error('SecurityError'); },
    keys: () => { throw new Error('SecurityError'); },
  });
  assert.equal(readSnapshot('ann', 'watchlist'), null);
  writeSnapshot('ann', 'watchlist', { items: [1] });
  assert.doesNotThrow(() => flushSnapshots());
  await assert.doesNotReject(() => hydrateSnapshots('ann'));
  await assert.doesNotReject(() => clearSnapshots());
});
