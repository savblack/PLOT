import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSimklHistory, parseSimklWatchlist, simklAutoSyncDue, SIMKL_AUTO_SYNC_MIN_MS } from '../../../../supabase/functions/_shared/simklSync.js';

test('parseSimklHistory reads completed movies and shows with TMDB ids', () => {
  assert.deepEqual(parseSimklHistory({ movies: [{
    movie: { title: 'Arrival', ids: { simkl: 1, tmdb: 329865 } },
    last_watched_at: '2026-09-20T12:00:00Z', user_rating: 9,
  }] }, { shows: [{
    show: { title: 'Severance', ids: { simkl: 2, tmdb: 95396 } },
    last_watched_at: '2026-09-21T12:00:00Z',
  }] }), [
    { tmdb_id: 329865, media_type: 'movie', title: 'Arrival', watched_at: '2026-09-20', rating: 9 },
    { tmdb_id: 95396, media_type: 'tv', title: 'Severance', watched_at: '2026-09-21', rating: null },
  ]);
});

test('parseSimklHistory skips entries Plot cannot identify safely', () => {
  assert.deepEqual(parseSimklHistory({ movies: [
    { movie: { title: 'No TMDB id', ids: { simkl: 1 } } },
    { movie: { ids: { tmdb: 2 } } },
  ] }, {}), []);
});

// Simkl's all-items answer lists every title on the person's lists with a
// status. The ids are negative on purpose: no real TMDB title has one, so none
// of these can be mistaken for a looked-up title.
const listed = (key, n, extra) => ({ [key]: { title: `Title ${n}`, ids: { simkl: n, tmdb: -n } }, ...extra });

test('parseSimklHistory leaves out titles the person has not watched', () => {
  const parsed = parseSimklHistory({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'dropped', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 4, { status: 'completed', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 5, { status: 'completed', last_watched_at: null }),
  ] }, { shows: [
    listed('show', 6, { status: 'plantowatch', last_watched_at: null }),
    listed('show', 7, { status: 'watching', last_watched_at: null }),
    listed('show', 8, { status: 'watching', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 9, { status: 'hold', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 10, { status: 'hold', last_watched_at: null }),
    listed('show', 11, { status: 'dropped', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 12, { status: 'completed', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 13, { last_watched_at: null }),
  ] });
  assert.deepEqual(parsed.map(item => item.tmdb_id), [-4, -5, -8, -9, -12]);
  // An undated completed title stays undated here; the sync function dates it.
  assert.equal(parsed.find(item => item.tmdb_id === -5).watched_at, null);
});

test('an automatic sync waits out the window since the last sync', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(simklAutoSyncDue(null, now), true);
  assert.equal(simklAutoSyncDue('not a date', now), true);
  assert.equal(simklAutoSyncDue(new Date(now - SIMKL_AUTO_SYNC_MIN_MS + 1000).toISOString(), now), false);
  assert.equal(simklAutoSyncDue(new Date(now - SIMKL_AUTO_SYNC_MIN_MS).toISOString(), now), true);
});

test('parseSimklWatchlist takes only plan-to-watch titles, once each', () => {
  const parsed = parseSimklWatchlist({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'completed', last_watched_at: '2026-05-14T06:49:56Z' }),
    { movie: { title: 'No TMDB id', ids: { simkl: 4 } }, status: 'plantowatch' },
  ] }, { shows: [
    listed('show', 5, { status: 'PlanToWatch', last_watched_at: null }),
    listed('show', 6, { status: 'watching', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 7, { status: 'hold', last_watched_at: null }),
    listed('show', 8, {}),
  ] });
  assert.deepEqual(parsed, [
    { tmdb_id: -1, media_type: 'movie', title: 'Title 1' },
    { tmdb_id: -5, media_type: 'tv', title: 'Title 5' },
  ]);
});

test('no title is both watched and planned from one Simkl answer', () => {
  const answer = { movies: ['plantowatch', 'dropped', 'completed'].map((status, n) => listed('movie', n + 1, { status, last_watched_at: null })) };
  const watched = parseSimklHistory(answer, {}).map(item => item.tmdb_id);
  const planned = parseSimklWatchlist(answer, {}).map(item => item.tmdb_id);
  assert.deepEqual(watched, [-3]);
  assert.deepEqual(planned, [-1]);
});
