import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_PENDING_PICKS,
  normalizePendingPicks,
  parsePicksParam,
  writePendingPicks,
  readPendingPicks,
  keepPendingPicks,
  clearPendingPicks,
} from '../../src/utils/pendingPicks.js';
import { drainPendingPicks } from '../../src/utils/drainPendingPicks.js';

// The ids in this file are arbitrary integers that exercise parsing and
// storage. None is looked up, shown, or claimed to be a particular title.

function withFakeStorage(fn) {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: k => { store.delete(k); },
    },
  };
  globalThis.document = {};
  try { return fn(store); }
  finally { delete globalThis.window; delete globalThis.document; }
}

const EVENTS = { WATCHLIST_SAVED: 'watchlist_saved' };

/** Collaborators for drainPendingPicks, with a watchlist that really fills up. */
function makeDeps({ details = {}, refuse = [] } = {}) {
  const list = new Set();
  const calls = { added: [], tracked: [] };
  return {
    calls,
    list,
    deps: {
      getDetails: async (type, id) => details[id] ?? { ok: true, data: { id, title: `Title ${id}`, genres: [{ id: 9 }] }, retryable: false },
      isInList: id => list.has(id),
      addToList: async (item, opts) => {
        calls.added.push({ item, opts });
        if (refuse.includes(item.id)) return null;
        list.add(item.id);
        return { tmdb_id: item.id };
      },
      track: (event, props) => calls.tracked.push({ event, props }),
      EVENTS,
    },
  };
}

test('parsePicksParam reads kind-id pairs in order', () => {
  assert.deepEqual(parsePicksParam('movie-11,tv-22'), [
    { tmdb_id: 11, media_type: 'movie' },
    { tmdb_id: 22, media_type: 'tv' },
  ]);
});

test('parsePicksParam drops malformed parts and keeps the rest', () => {
  assert.deepEqual(parsePicksParam('movie-11,banana-2,tv-,movie-0,tv-abc,<script>,tv-22'), [
    { tmdb_id: 11, media_type: 'movie' },
    { tmdb_id: 22, media_type: 'tv' },
  ]);
  assert.deepEqual(parsePicksParam(''), []);
  assert.deepEqual(parsePicksParam(null), []);
  assert.deepEqual(parsePicksParam('movie-11;drop'), []);
});

test('a visitor holds at most five picks, whatever the link says', () => {
  const picks = parsePicksParam('movie-1,movie-2,movie-3,movie-4,movie-5,movie-6,movie-7');
  assert.equal(picks.length, MAX_PENDING_PICKS);
  assert.deepEqual(picks.map(p => p.tmdb_id), [1, 2, 3, 4, 5]);
});

test('one pick per TMDB id, because the watchlist is keyed by id alone', () => {
  assert.deepEqual(parsePicksParam('movie-11,tv-11,movie-11'), [{ tmdb_id: 11, media_type: 'movie' }]);
});

test('normalizePendingPicks rejects non-arrays and bad entries', () => {
  assert.deepEqual(normalizePendingPicks(null), []);
  assert.deepEqual(normalizePendingPicks('movie-1'), []);
  assert.deepEqual(normalizePendingPicks([null, {}, { tmdb_id: 1.5, media_type: 'movie' }, { tmdb_id: 3, media_type: 'show' }]), [
    { tmdb_id: 3, media_type: 'tv' },
  ]);
});

test('picks round-trip through storage with an empty tally', () => {
  withFakeStorage(() => {
    assert.equal(readPendingPicks(), null);
    assert.deepEqual(writePendingPicks(parsePicksParam('movie-11,tv-22')), [
      { tmdb_id: 11, media_type: 'movie' },
      { tmdb_id: 22, media_type: 'tv' },
    ]);
    assert.deepEqual(readPendingPicks(), {
      picks: [{ tmdb_id: 11, media_type: 'movie' }, { tmdb_id: 22, media_type: 'tv' }],
      tally: { saved: 0, already_saved: 0, failed: 0 },
    });
    clearPendingPicks();
    assert.equal(readPendingPicks(), null);
  });
});

test('an empty list is not stored', () => {
  withFakeStorage((store) => {
    assert.equal(writePendingPicks([]), null);
    assert.equal(store.size, 0);
  });
});

test('picks older than 24 hours are cleared instead of saved', () => {
  withFakeStorage((store) => {
    writePendingPicks(parsePicksParam('movie-11'));
    const entry = JSON.parse(store.get('plot_pending_picks'));
    store.set('plot_pending_picks', JSON.stringify({ ...entry, ts: Date.now() - 25 * 60 * 60 * 1000 }));
    assert.equal(readPendingPicks(), null);
    assert.equal(store.has('plot_pending_picks'), false);
  });
});

test('corrupt storage is cleared', () => {
  withFakeStorage((store) => {
    store.set('plot_pending_picks', '{not json');
    assert.equal(readPendingPicks(), null);
    assert.equal(store.has('plot_pending_picks'), false);
  });
});

test('keepPendingPicks keeps the leftovers, the tally and the original clock', () => {
  withFakeStorage((store) => {
    writePendingPicks(parsePicksParam('movie-11,tv-22,movie-33'));
    const started = Date.now() - 60 * 60 * 1000;
    store.set('plot_pending_picks', JSON.stringify({ ...JSON.parse(store.get('plot_pending_picks')), ts: started }));

    keepPendingPicks([{ tmdb_id: 33, media_type: 'movie' }], { saved: 2, already_saved: 0, failed: 0 });
    assert.deepEqual(readPendingPicks(), {
      picks: [{ tmdb_id: 33, media_type: 'movie' }],
      tally: { saved: 2, already_saved: 0, failed: 0 },
    });
    assert.equal(JSON.parse(store.get('plot_pending_picks')).ts, started);

    keepPendingPicks([], { saved: 3, already_saved: 0, failed: 0 });
    assert.equal(store.has('plot_pending_picks'), false);
  });
});

test('drainPendingPicks saves every pick through addToList with the source', async () => {
  const { deps, calls, list } = makeDeps();
  const result = await drainPendingPicks({ picks: parsePicksParam('movie-11,tv-22'), source: 'homepage_try' }, deps);
  assert.deepEqual(result, { remaining: [], saved: 2, already_saved: 0, failed: 0 });
  assert.deepEqual([...list], [11, 22]);
  assert.deepEqual(calls.added.map(c => c.opts), [{ source: 'homepage_try' }, { source: 'homepage_try' }]);
  // The kind comes from the pick, and genres become genre_ids for the add path.
  assert.equal(calls.added[1].item.media_type, 'tv');
  assert.deepEqual(calls.added[0].item.genre_ids, [9]);
  // New saves are reported by addToList's own seam, never from here.
  assert.deepEqual(calls.tracked, []);
});

test('a title already on the watchlist is counted, not fetched or added again', async () => {
  const { deps, calls, list } = makeDeps();
  list.add(11);
  const result = await drainPendingPicks({ picks: parsePicksParam('movie-11,tv-22'), source: 'homepage_try' }, deps);
  assert.deepEqual(result, { remaining: [], saved: 1, already_saved: 1, failed: 0 });
  assert.equal(calls.added.length, 1);
  assert.deepEqual(calls.tracked, [{
    event: 'watchlist_saved',
    props: { tmdb_id: 11, media_type: 'movie', source: 'homepage_try', already_saved: true },
  }]);
});

test('a rate-limited lookup keeps that pick for the next load and carries on', async () => {
  const { deps, list } = makeDeps({ details: { 22: { ok: false, data: null, retryable: true } } });
  const result = await drainPendingPicks({ picks: parsePicksParam('movie-11,tv-22,movie-33'), source: 'homepage_try' }, deps);
  assert.deepEqual(result, { remaining: [{ tmdb_id: 22, media_type: 'tv' }], saved: 2, already_saved: 0, failed: 0 });
  assert.deepEqual([...list], [11, 33]);
});

test('an unknown id or a refused save counts as failed and is not retried', async () => {
  const { deps } = makeDeps({ details: { 22: { ok: false, data: null, retryable: false } }, refuse: [33] });
  const result = await drainPendingPicks({ picks: parsePicksParam('movie-11,tv-22,movie-33'), source: 'homepage_try' }, deps);
  assert.deepEqual(result, { remaining: [], saved: 1, already_saved: 0, failed: 2 });
});
