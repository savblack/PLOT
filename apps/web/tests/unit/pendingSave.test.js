import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePendingSave,
  writePendingSave,
  readPendingSave,
  clearPendingSave,
  skipsSavePreview,
} from '../../src/utils/pendingSave.js';
import { drainPendingSave } from '../../src/utils/drainPendingSave.js';
import { fetchFromTMDBResolved, _resetTmdbCache } from '@plot/core/tmdb.js';
import { configure } from '@plot/core/config.js';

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

test('normalizePendingSave accepts valid movie/tv intents and coerces the id', () => {
  assert.deepEqual(normalizePendingSave({ tmdb_id: '12345', media_type: 'movie' }), { tmdb_id: 12345, media_type: 'movie' });
  assert.deepEqual(normalizePendingSave({ tmdb_id: 7, media_type: 'show' }), { tmdb_id: 7, media_type: 'tv' });
});

test('normalizePendingSave keeps a sanitised source and drops an empty/garbage one', () => {
  assert.deepEqual(normalizePendingSave({ tmdb_id: 1, media_type: 'movie', source: 'Chart' }), { tmdb_id: 1, media_type: 'movie', source: 'chart' });
  assert.deepEqual(normalizePendingSave({ tmdb_id: 1, media_type: 'movie', source: 'news letter!' }), { tmdb_id: 1, media_type: 'movie', source: 'newsletter' });
  // No source key at all when it sanitises to empty.
  assert.deepEqual(normalizePendingSave({ tmdb_id: 1, media_type: 'movie', source: '!!!' }), { tmdb_id: 1, media_type: 'movie' });
});

test('normalizePendingSave rejects bad ids and unknown media types', () => {
  assert.equal(normalizePendingSave({ tmdb_id: 'abc', media_type: 'movie' }), null);
  assert.equal(normalizePendingSave({ tmdb_id: 0, media_type: 'movie' }), null);
  assert.equal(normalizePendingSave({ tmdb_id: -3, media_type: 'movie' }), null);
  assert.equal(normalizePendingSave({ tmdb_id: 12, media_type: 'banana' }), null);
  assert.equal(normalizePendingSave({}), null);
});

test('write then read round-trips a valid intent', () => {
  withFakeStorage(() => {
    const written = writePendingSave({ tmdb_id: '500', media_type: 'tv' });
    assert.deepEqual(written, { tmdb_id: 500, media_type: 'tv' });
    assert.deepEqual(readPendingSave(), { tmdb_id: 500, media_type: 'tv' });
  });
});

test('writePendingSave does not persist invalid intents', () => {
  withFakeStorage((store) => {
    assert.equal(writePendingSave({ tmdb_id: 'x', media_type: 'movie' }), null);
    assert.equal(store.size, 0);
  });
});

test('readPendingSave clears and ignores expired intents', () => {
  withFakeStorage((store) => {
    // Hand-craft a stale entry (older than the 24h TTL).
    const stale = JSON.stringify({ tmdb_id: 9, media_type: 'movie', ts: Date.now() - (25 * 60 * 60 * 1000) });
    store.set('plot_pending_save', stale);
    assert.equal(readPendingSave(), null);
    assert.equal(store.size, 0, 'expired entry should be cleared');
  });
});

test('clearPendingSave removes a stored intent', () => {
  withFakeStorage((store) => {
    writePendingSave({ tmdb_id: 1, media_type: 'movie' });
    assert.equal(store.size, 1);
    clearPendingSave();
    assert.equal(store.size, 0);
  });
});

/* ───────────────────────── drainPendingSave (deep-link processor) ───────────────────────── */

const EVENTS = { WATCHLIST_SAVED: 'watchlist_saved' };

// Build an injected-deps bag with recording spies and a scripted getDetails.
function makeDeps({ getDetails, isInList = () => false, addToList = async () => true } = {}) {
  const calls = { track: [], activated: [], opened: [], prompted: [], results: [], added: [], addedOpts: [] };
  return {
    deps: {
      getDetails,
      isInList,
      addToList: async (item, opts) => { calls.added.push(item); calls.addedOpts.push(opts); return addToList(item); },
      openPanel: (id, mediaType) => calls.opened.push([id, mediaType]),
      openSavePrompt: (id, mediaType, source) => calls.prompted.push([id, mediaType, source]),
      track: (event, props) => calls.track.push([event, props]),
      markActivated: (name, props) => calls.activated.push([name, props]),
      EVENTS,
      onResult: (r) => calls.results.push(r),
    },
    calls,
  };
}

const okDetails = (data) => async () => ({ ok: true, data, retryable: false });

test('drainPendingSave: editorial CTA opens the title without silently choosing the watchlist', async () => {
  let fetched = false;
  const { deps, calls } = makeDeps({
    getDetails: async () => { fetched = true; return { ok: true, data: {}, retryable: false }; },
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 270476, media_type: 'tv', source: 'whats_on_article' } }, deps);
  assert.deepEqual(out, { terminal: true, status: 'opened' });
  assert.equal(fetched, false, 'the title panel owns its own detail fetch');
  assert.equal(calls.added.length, 0, 'the default watchlist must remain untouched');
  assert.deepEqual(calls.prompted[0], [270476, 'tv', 'whats_on_article']);
  assert.equal(calls.opened.length, 0, 'the full title panel is deferred until the viewer chooses another list');
  assert.equal(calls.results.length, 0, 'opening a choice is not a save confirmation');
});

test('drainPendingSave: a title picked from the homepage search opens it and saves nothing', async () => {
  const { deps, calls } = makeDeps({ getDetails: okDetails({}) });
  const out = await drainPendingSave({ intent: { tmdb_id: 4242, media_type: 'movie', source: 'hero_search' } }, deps);
  assert.deepEqual(out, { terminal: true, status: 'opened' });
  assert.equal(calls.added.length, 0, 'picking a result is not a request to save it');
  assert.deepEqual(calls.prompted[0], [4242, 'movie', 'hero_search']);
});

test('drainPendingSave: a lifecycle email opens the title without adding it again', async () => {
  let fetched = false;
  const { deps, calls } = makeDeps({
    getDetails: async () => { fetched = true; return { ok: true, data: {}, retryable: false }; },
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 11, media_type: 'tv', source: 'lifecycle' } }, deps);
  assert.deepEqual(out, { terminal: true, status: 'opened' });
  assert.equal(fetched, false, 'the title panel owns its own detail fetch');
  assert.equal(calls.added.length, 0, 'the email link must not save the title a second time');
  assert.deepEqual(calls.prompted[0], [11, 'tv', 'lifecycle']);
});

test('drainPendingSave: transient 429 → not terminal, intent preserved, no error toast', async () => {
  const { deps, calls } = makeDeps({
    getDetails: async () => ({ ok: false, data: null, retryable: true }),
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 99, media_type: 'movie' } }, deps);
  assert.equal(out.terminal, false, 'transient failure must NOT be terminal');
  assert.equal(out.status, 'retry');
  assert.equal(calls.added.length, 0, 'nothing added on a transient failure');
  assert.equal(calls.results.length, 0, 'no scary error toast on a 429 — silent retry-later');
});

test('drainPendingSave: 429 then success (caller retries) → terminal success, saved + tracked', async () => {
  // First load: 429 (retryable, not terminal). Intent would be preserved.
  let attempt = 0;
  const getDetails = async () => {
    attempt += 1;
    return attempt === 1
      ? { ok: false, data: null, retryable: true }
      : { ok: true, data: { id: 603, title: 'The Matrix', genres: [{ id: 28 }] }, retryable: false };
  };
  const { deps, calls } = makeDeps({ getDetails });

  const first = await drainPendingSave({ intent: { tmdb_id: 603, media_type: 'movie' } }, deps);
  assert.equal(first.terminal, false, 'first pass (429) preserves the intent');

  const second = await drainPendingSave({ intent: { tmdb_id: 603, media_type: 'movie' } }, deps);
  assert.equal(second.terminal, true);
  assert.equal(second.status, 'success');
  assert.equal(calls.added.length, 1);
  assert.deepEqual(calls.added[0].genre_ids, [28], 'genres objects flattened to genre_ids');
  assert.equal(calls.addedOpts[0]?.source, 'deep_link', 'source threaded into addToList so core tags the event');
  // A NEW save's watchlist_saved + first_save activation are now emitted by
  // watchlist.addToList (the core onWatchlistSave seam), NOT by the drain — so the
  // drain fires neither here. This avoids double-counting the deep-link save.
  assert.equal(calls.track.length, 0, 'drain does not emit watchlist_saved for a new save');
  assert.equal(calls.activated.length, 0, 'drain does not mark activation for a new save');
  assert.deepEqual(calls.opened[0], [603, 'movie']);
  assert.equal(calls.results[0].status, 'success');
});

test('drainPendingSave: non-retryable (unknown id) → terminal error toast, nothing saved', async () => {
  const { deps, calls } = makeDeps({
    getDetails: async () => ({ ok: false, data: null, retryable: false }),
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 1, media_type: 'movie' } }, deps);
  assert.equal(out.terminal, true, 'a definitively bad id is terminal (cleared by caller)');
  assert.equal(out.status, 'error');
  assert.equal(calls.added.length, 0);
  assert.equal(calls.results[0].status, 'error');
  assert.match(calls.results[0].message, /Couldn't save/);
});

test('drainPendingSave: already-saved → terminal success confirmation, no fetch, no add', async () => {
  let fetched = false;
  const { deps, calls } = makeDeps({
    isInList: () => true,
    getDetails: async () => { fetched = true; return { ok: true, data: {}, retryable: false }; },
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 550, media_type: 'movie' } }, deps);
  assert.equal(out.terminal, true);
  assert.equal(out.status, 'already_saved');
  assert.equal(fetched, false, 'already-saved short-circuits before any proxy fetch');
  assert.equal(calls.added.length, 0);
  assert.equal(calls.track[0][1].already_saved, true);
  assert.equal(calls.activated.length, 0, 'already-saved is not a new activation');
  assert.equal(calls.results[0].status, 'success');
  assert.match(calls.results[0].message, /already on your watchlist/);
});

test('drainPendingSave: tv intent resolves via the tv path and uses name as title', async () => {
  const { deps, calls } = makeDeps({
    getDetails: async (mediaType) => {
      assert.equal(mediaType, 'tv');
      return { ok: true, data: { id: 1399, name: 'Game of Thrones' }, retryable: false };
    },
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 1399, media_type: 'tv' } }, deps);
  assert.equal(out.status, 'success');
  assert.match(calls.results[0].message, /Game of Thrones/);
  assert.deepEqual(calls.added[0].genre_ids, [], 'no genres → empty genre_ids');
});

test('drainPendingSave: addToList fails with no transient signal → terminal error', async () => {
  const { deps, calls } = makeDeps({
    getDetails: okDetails({ id: 7, title: 'X' }),
    addToList: async () => false,
    isInList: () => false,
  });
  const out = await drainPendingSave({ intent: { tmdb_id: 7, media_type: 'movie' } }, deps);
  assert.equal(out.terminal, true);
  assert.equal(out.status, 'error');
  assert.equal(calls.results[0].status, 'error');
});

/* ───────────────────────── fetchFromTMDBResolved (proxy retry helper) ───────────────────────── */

function withFakeFetch(responses, fn) {
  const realFetch = globalThis.fetch;
  let i = 0;
  globalThis.fetch = async () => {
    const r = responses[Math.min(i, responses.length - 1)];
    i += 1;
    if (r instanceof Error) throw r;
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.headers),
      json: async () => r.body ?? {},
    };
  };
  configure({ tmdbProxyUrl: 'https://proxy.test', supabaseAnonKey: 'anon' });
  // These tests are about the network layer, so the module's response cache
  // must not answer for it — without this, one test's successful /movie/5
  // silently satisfies the next test's 429 case.
  _resetTmdbCache();
  return Promise.resolve(fn(() => i)).finally(() => { globalThis.fetch = realFetch; });
}

test('fetchFromTMDBResolved: 200 → ok with data, no retry', async () => {
  await withFakeFetch([{ status: 200, body: { id: 42 } }], async (count) => {
    const res = await fetchFromTMDBResolved('/movie/42', {}, { retryDelays: [1, 1] });
    assert.deepEqual(res, { ok: true, data: { id: 42 }, status: 200, retryable: false });
    assert.equal(count(), 1, 'a clean 200 does not retry');
  });
});

test('fetchFromTMDBResolved: 429 then 200 → retried, resolves ok', async () => {
  await withFakeFetch([{ status: 429 }, { status: 200, body: { id: 5 } }], async (count) => {
    const res = await fetchFromTMDBResolved('/movie/5', {}, { retryDelays: [1, 1] });
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { id: 5 });
    assert.equal(count(), 2, 'one retry after the 429');
  });
});

test('fetchFromTMDBResolved: honours the proxy Retry-After window', async () => {
  await withFakeFetch([
    { status: 429, headers: { 'Retry-After': '2' } },
    { status: 200, body: { id: 6 } },
  ], async () => {
    const waits = [];
    const res = await fetchFromTMDBResolved('/movie/6', {}, {
      retryDelays: [1],
      sleepFn: async ms => { waits.push(ms); },
      jitterFn: ms => ms,
    });
    assert.equal(res.ok, true);
    assert.deepEqual(waits, [2000]);
  });
});

test('fetchFromTMDBResolved: persistent 429 → ok:false, retryable:true after exhausting retries', async () => {
  await withFakeFetch([{ status: 429 }], async (count) => {
    const res = await fetchFromTMDBResolved('/movie/5', {}, { retryDelays: [1, 1] });
    assert.equal(res.ok, false);
    assert.equal(res.retryable, true, '429 is transient → caller may retry');
    assert.equal(res.status, 429);
    assert.equal(count(), 3, 'initial attempt + 2 retries');
  });
});

test('fetchFromTMDBResolved: 404 → ok:false, retryable:false (terminal, not retried)', async () => {
  await withFakeFetch([{ status: 404 }], async (count) => {
    const res = await fetchFromTMDBResolved('/movie/0', {}, { retryDelays: [1, 1] });
    assert.equal(res.ok, false);
    assert.equal(res.retryable, false, '404 is a clean not-found → terminal');
    assert.equal(res.status, 404);
    assert.equal(count(), 1, '404 is not retried');
  });
});

test('fetchFromTMDBResolved: network error → retried, then retryable:true', async () => {
  await withFakeFetch([new Error('network down')], async (count) => {
    const res = await fetchFromTMDBResolved('/movie/5', {}, { retryDelays: [1, 1] });
    assert.equal(res.ok, false);
    assert.equal(res.retryable, true);
    assert.equal(res.status, null);
    assert.equal(count(), 3, 'network error retried to exhaustion');
  });
});

/* Coalescing + cache. One /home load issues ~30 proxy reads against a Worker
 * that allows 100 per 10s per IP, and leaving Home and coming back re-issued
 * all of them. These pin the two behaviours that stop that, and the two limits
 * that keep them honest: failures are never remembered, and distinct params
 * stay distinct. */

test('concurrent reads of the same endpoint share one request', async () => {
  await withFakeFetch([{ status: 200, body: { id: 7 } }], async (count) => {
    const [a, b, c] = await Promise.all([
      fetchFromTMDBResolved('/movie/7'),
      fetchFromTMDBResolved('/movie/7'),
      fetchFromTMDBResolved('/movie/7'),
    ]);
    assert.equal(count(), 1, 'three callers, one network read');
    assert.deepEqual(a.data, { id: 7 });
    assert.equal(a, b, 'callers share the resolved result');
    assert.equal(b, c);
  });
});

test('a repeat read inside the TTL is served without touching the network', async () => {
  await withFakeFetch([{ status: 200, body: { id: 8 } }], async (count) => {
    await fetchFromTMDBResolved('/movie/8');
    const again = await fetchFromTMDBResolved('/movie/8');
    assert.equal(count(), 1, 'the second read is cached');
    assert.deepEqual(again.data, { id: 8 });
  });
});

test('a failed read is not remembered, so the next attempt still goes out', async () => {
  // A rate-limited or broken read must stay retryable; caching it would turn a
  // momentary 429 into minutes of empty rails.
  await withFakeFetch([{ status: 500 }], async (count) => {
    const first = await fetchFromTMDBResolved('/movie/9', {}, { retryDelays: [] });
    assert.equal(first.ok, false);
    const before = count();
    await fetchFromTMDBResolved('/movie/9', {}, { retryDelays: [] });
    assert.ok(count() > before, 'the failure was not cached');
  });
});

test('different params are different cache entries', async () => {
  await withFakeFetch([{ status: 200, body: { page: 1 } }], async (count) => {
    await fetchFromTMDBResolved('/trending/all/day', { page: 1 });
    await fetchFromTMDBResolved('/trending/all/day', { page: 2 });
    assert.equal(count(), 2, 'page 2 is not served page 1');
  });
});

test('different TMDB reads share an eight-request concurrency ceiling', async () => {
  const realFetch = globalThis.fetch;
  const releases = [];
  let active = 0;
  let maximum = 0;
  configure({ tmdbProxyUrl: 'https://proxy.test', supabaseAnonKey: 'anon' });
  _resetTmdbCache();
  globalThis.fetch = async () => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => { releases.push(resolve); });
    active -= 1;
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({}) };
  };

  try {
    const pending = Array.from({ length: 12 }, (_, i) => fetchFromTMDBResolved(`/movie/${100 + i}`));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(releases.length, 8, 'only eight network reads start together');
    releases.slice(0, 8).forEach(resolve => resolve());
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(releases.length, 12, 'queued reads start as slots become available');
    releases.slice(8).forEach(resolve => resolve());
    await Promise.all(pending);
    assert.equal(maximum, 8);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('skipsSavePreview is true only for sources that just showed the title', () => {
  assert.equal(skipsSavePreview('title_page'), true);
  assert.equal(skipsSavePreview('Title_Page'), true);
  assert.equal(skipsSavePreview('hero_search'), true);
  assert.equal(skipsSavePreview('newsletter'), false);
  assert.equal(skipsSavePreview('chart'), false);
  assert.equal(skipsSavePreview('whats_on_article'), false);
  assert.equal(skipsSavePreview(undefined), false);
  assert.equal(skipsSavePreview(null), false);
});
