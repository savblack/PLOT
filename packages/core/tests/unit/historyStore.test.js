import assert from 'node:assert/strict';
import test from 'node:test';

import { createHistoryStore } from '../../historyStore.js';

/* useHistory() is mounted in a dozen places at once. Each used to download the
 * whole table on mount and again on every change signal. These tests hold the
 * store to the behaviour that replaced that: one read shared by everyone, local
 * writes that reach every reader without a read, and exactly one read when
 * something outside this client changed the table.
 */

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server whose reads can be held open, counted and changed. */
function fakeServer(initial = {}) {
  const tables = new Map(Object.entries(initial));
  const pending = [];
  const server = {
    reads: 0,
    hold: false,
    failNext: false,
    set(userId, rows) { tables.set(userId, rows); },
    fetchAll(userId) {
      server.reads += 1;
      if (server.failNext) { server.failNext = false; return Promise.reject(new Error('offline')); }
      const rows = [...(tables.get(userId) || [])];
      if (!server.hold) return Promise.resolve(rows);
      return new Promise((resolve) => pending.push(() => resolve(rows)));
    },
    release() { pending.splice(0).forEach((resolve) => resolve()); },
  };
  return server;
}

function reader(store, userId) {
  const seen = [];
  const stop = store.subscribe(userId, () => seen.push(store.getSnapshot(userId)));
  return { seen, stop, get entries() { return store.getSnapshot(userId).entries; } };
}

const row = (id, extra = {}) => ({ id, tmdb_id: id * 10, media_type: 'movie', watched_at: '2026-01-01', ...extra });

test('two readers mounting together share one read', async () => {
  const server = fakeServer({ u1: [row(1), row(2)] });
  server.hold = true;
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  const a = reader(store, 'u1');
  const b = reader(store, 'u1');

  const first = store.ensureLoaded('u1');
  const second = store.ensureLoaded('u1');
  assert.equal(first, second, 'the second reader awaits the read already in flight');
  assert.equal(store.getSnapshot('u1').loading, true);

  server.release();
  await first;

  assert.equal(server.reads, 1);
  assert.equal(a.entries.length, 2);
  assert.equal(a.entries, b.entries, 'both readers hold the same rows');
  assert.equal(store.getSnapshot('u1').loading, false);
});

test('a reader mounting later reuses the loaded rows without reading', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  await store.ensureLoaded('u1');
  await store.ensureLoaded('u1');
  await store.ensureLoaded('u1');
  assert.equal(server.reads, 1);
});

test('rows older than maxAgeMs are refreshed when a reader mounts, and stay on screen meanwhile', async () => {
  const server = fakeServer({ u1: [row(1)] });
  let clock = 1_000;
  const store = createHistoryStore({ fetchAll: server.fetchAll, maxAgeMs: 100, now: () => clock });
  await store.ensureLoaded('u1');
  clock += 101;
  server.set('u1', [row(1), row(2)]);
  server.hold = true;
  const refresh = store.ensureLoaded('u1');
  assert.equal(store.getSnapshot('u1').loading, false, 'no spinner over rows we already have');
  assert.equal(store.getSnapshot('u1').entries.length, 1);
  server.release();
  await refresh;
  assert.equal(server.reads, 2);
  assert.equal(store.getSnapshot('u1').entries.length, 2);
});

test('a local write reaches every reader at once, with no read', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  const a = reader(store, 'u1');
  const b = reader(store, 'u1');
  await store.ensureLoaded('u1');

  store.mutate('u1', (entries) => entries.map((e) => (e.id === 1 ? { ...e, rating: 4 } : e)));

  assert.equal(a.entries[0].rating, 4);
  assert.equal(b.entries[0].rating, 4);
  assert.equal(a.seen.at(-1), b.seen.at(-1), 'the same snapshot object, so neither re-renders twice');
  assert.equal(server.reads, 1);
});

test('the snapshot is the same object until something changes', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  await store.ensureLoaded('u1');
  assert.equal(store.getSnapshot('u1'), store.getSnapshot('u1'));
  assert.equal(store.getSnapshot(null), store.getSnapshot(undefined));
  assert.deepEqual(store.getSnapshot(null), { entries: [], loading: false, loadError: false });
});

test('a change from outside this client causes exactly one read, however many signals arrive', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll, reloadDelayMs: 1 });
  const a = reader(store, 'u1');
  const b = reader(store, 'u1');
  await store.ensureLoaded('u1');

  server.set('u1', [row(1), row(2), row(3)]); // an import landed
  store.noteChanged();
  store.noteChanged();
  store.noteChanged();
  await tick(10);

  assert.equal(server.reads, 2, 'one read for the first load, one for the change');
  assert.equal(a.entries.length, 3);
  assert.equal(b.entries.length, 3);
});

test('a writer that patched the rows itself takes its own signal back', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll, reloadDelayMs: 1 });
  reader(store, 'u1');
  await store.ensureLoaded('u1');

  store.noteChanged(); // the write signals itself...
  store.claimLocalWrite(); // ...and the hook that made it has the row already
  store.mutate('u1', (entries) => [row(2), ...entries]);
  await tick(10);

  assert.equal(server.reads, 1);
  assert.equal(store.getSnapshot('u1').entries.length, 2);
});

test('someone else\'s signal in the same window still causes a read', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll, reloadDelayMs: 1 });
  reader(store, 'u1');
  await store.ensureLoaded('u1');

  store.noteChanged(); // an import batch
  store.noteChanged(); // our own write
  store.claimLocalWrite();
  await tick(10);

  assert.equal(server.reads, 2);
});

test('a change while a read is in flight is followed by one more read', async () => {
  const server = fakeServer({ u1: [row(1)] });
  server.hold = true;
  const store = createHistoryStore({ fetchAll: server.fetchAll, reloadDelayMs: 1 });
  reader(store, 'u1');
  const loading = store.ensureLoaded('u1');

  store.noteChanged();
  await tick(10);
  server.set('u1', [row(1), row(2)]);
  server.hold = false;
  server.release();
  await loading;

  assert.equal(server.reads, 2);
  assert.equal(store.getSnapshot('u1').entries.length, 2);
});

test('a read that started before a local write never undoes it on screen', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  const a = reader(store, 'u1');
  await store.ensureLoaded('u1');

  server.hold = true;
  const refresh = store.reload('u1'); // reads the table as it was...
  server.set('u1', [row(1, { rating: 5 })]); // ...then the rating is saved
  store.mutate('u1', (entries) => entries.map((e) => ({ ...e, rating: 5 })));
  server.hold = false;
  server.release();
  await refresh;

  assert.ok(a.seen.some((snapshot) => snapshot.entries[0]?.rating === 5));
  const afterWrite = a.seen.slice(a.seen.findIndex((snapshot) => snapshot.entries[0]?.rating === 5));
  assert.ok(afterWrite.every((snapshot) => snapshot.entries[0]?.rating === 5), 'the rating never flickers back');
  assert.equal(server.reads, 3, 'the overtaken read is discarded and read again');
});

test('a signal with nobody reading marks the rows stale: the next reader refreshes', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll, reloadDelayMs: 1 });
  await store.ensureLoaded('u1');

  store.noteChanged();
  await tick(10);
  assert.equal(server.reads, 1, 'nothing is read for a list nobody is looking at');

  server.set('u1', []);
  await store.ensureLoaded('u1');
  assert.equal(server.reads, 2);
  assert.equal(store.getSnapshot('u1').entries.length, 0);
});

test('one account never sees another account\'s rows', async () => {
  const server = fakeServer({ u1: [row(1)], u2: [row(2), row(3)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  const first = reader(store, 'u1');
  await store.ensureLoaded('u1');

  // The account changes: the old reader goes, the new one arrives.
  first.stop();
  store.release('u1');
  assert.deepEqual(store.getSnapshot('u2'), { entries: [], loading: true, loadError: false });
  reader(store, 'u2');
  await store.ensureLoaded('u2');

  assert.deepEqual(store.getSnapshot('u2').entries.map((e) => e.id), [2, 3]);
  assert.deepEqual(store.getSnapshot('u1'), { entries: [], loading: true, loadError: false }, 'the old rows are gone');
});

test('release keeps the rows while another reader is still mounted', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  reader(store, 'u1');
  await store.ensureLoaded('u1');
  store.release('u1');
  assert.equal(store.getSnapshot('u1').entries.length, 1);
});

test('reset clears every account and discards a read still in flight', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll });
  await store.ensureLoaded('u1');

  server.hold = true;
  const late = store.reload('u1');
  store.reset();
  assert.deepEqual(store.getSnapshot('u1'), { entries: [], loading: true, loadError: false });
  server.release();
  await late;
  await tick();
  assert.equal(store.getSnapshot('u1').entries.length, 0, 'the late read does not bring the rows back');
});

test('a failed read keeps the rows on screen, reports once and is retried by the next reader', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const errors = [];
  const store = createHistoryStore({ fetchAll: server.fetchAll, onLoadError: (e) => errors.push(e) });
  await store.ensureLoaded('u1');

  server.failNext = true;
  await store.reload('u1');
  assert.equal(errors.length, 1);
  assert.deepEqual(
    { ...store.getSnapshot('u1'), entries: store.getSnapshot('u1').entries.length },
    { entries: 1, loading: false, loadError: true },
  );

  await store.reload('u1');
  assert.equal(store.getSnapshot('u1').loadError, false);
});

test('a first read that fails stops loading and is tried again on the next mount', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const store = createHistoryStore({ fetchAll: server.fetchAll, onLoadError: () => {} });
  server.failNext = true;
  await store.ensureLoaded('u1');
  assert.deepEqual(store.getSnapshot('u1'), { entries: [], loading: false, loadError: true });
  await store.ensureLoaded('u1');
  assert.equal(store.getSnapshot('u1').entries.length, 1);
});

/* Coming back to the app: something logged on another device should be here. */

function visibleStore(server) {
  const clock = { at: 1_000 };
  const store = createHistoryStore({ fetchAll: server.fetchAll, foregroundMaxAgeMs: 30_000, now: () => clock.at });
  return { store, clock };
}

test('becoming visible with fresh rows reads nothing', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const { store, clock } = visibleStore(server);
  reader(store, 'u1');
  await store.ensureLoaded('u1');
  clock.at += 30_000; // exactly at the limit is still fresh
  store.appBecameVisible();
  await tick();
  assert.equal(server.reads, 1);
});

test('becoming visible with stale rows reads exactly once, for any number of readers and signals', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const { store, clock } = visibleStore(server);
  const a = reader(store, 'u1');
  reader(store, 'u1');
  reader(store, 'u1');
  await store.ensureLoaded('u1');

  clock.at += 30_001;
  server.set('u1', [row(1), row(2)]); // logged on the phone meanwhile
  server.hold = true;
  store.appBecameVisible(); // shown...
  store.appBecameVisible(); // ...and focused, in the same moment
  store.appBecameVisible();
  assert.equal(store.getSnapshot('u1').loading, false, 'the rows already here stay on screen');
  assert.equal(a.entries.length, 1);
  server.hold = false;
  server.release();
  await tick();

  assert.equal(server.reads, 2);
  assert.equal(a.entries.length, 2);
  store.appBecameVisible(); // fresh again: nothing more
  await tick();
  assert.equal(server.reads, 2);
});

test('nothing is read on becoming visible when nobody is reading, or before the first load', async () => {
  const server = fakeServer({ u1: [row(1)] });
  const { store, clock } = visibleStore(server);
  await store.ensureLoaded('u1'); // loaded, but no reader mounted
  clock.at += 60_000;
  store.appBecameVisible();
  await tick();
  assert.equal(server.reads, 1);

  const empty = visibleStore(fakeServer());
  empty.store.appBecameVisible();
  assert.deepEqual(empty.store.getSnapshot('u1'), { entries: [], loading: true, loadError: false });
});
