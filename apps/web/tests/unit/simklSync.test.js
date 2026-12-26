import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSimklHistory, parseSimklNeverWatched, parseSimklWatchlist, simklAutoSyncDue, simklHistoryRowWasMisimported,
  SIMKL_AUTO_SYNC_MIN_MS, SIMKL_STATUS_FIX_AT,
} from '../../../../supabase/functions/_shared/simklSync.js';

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

test('parseSimklNeverWatched: planned or dropped, with no watch of any kind', () => {
  const never = parseSimklNeverWatched({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'dropped', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 4, { status: 'completed', last_watched_at: null }),
  ] }, { shows: [
    listed('show', 5, { status: 'plantowatch', last_watched_at: null, watched_episodes_count: 0 }),
    listed('show', 6, { status: 'dropped', last_watched_at: null, watched_episodes_count: 3 }),
    listed('show', 7, { status: 'watching', last_watched_at: null }),
    listed('show', 8, {}),
  ] });
  assert.deepEqual(never.map(item => `${item.media_type}:${item.tmdb_id}`), ['movie:-1', 'movie:-2', 'tv:-5']);
});

test('a history row is only called a mis-import when every mark of the old import is there', () => {
  const connected = '2026-11-09T22:54:00Z';
  const old = { created_at: '2026-11-09T23:19:05.123Z', watched_at: '2026-11-09', rating: null, note: null, mood: null, dnf: false };
  const wrong = (row, connectedAt = connected) => simklHistoryRowWasMisimported(row, connectedAt);
  assert.equal(wrong(old), true);
  assert.equal(wrong({ ...old, note: '  ' }), true);
  // The shape Postgres returns for a timestamptz.
  assert.equal(wrong({ ...old, created_at: '2026-11-09T23:19:05.123456+00:00', watched_at: '2026-11-09T00:00:00+00:00' }), true);
  // Anything that marks the row as the person's own keeps it.
  assert.equal(wrong({ ...old, rating: 7 }), false);
  assert.equal(wrong({ ...old, note: 'loved it' }), false);
  assert.equal(wrong({ ...old, mood: 'cozy' }), false);
  assert.equal(wrong({ ...old, dnf: true }), false);
  // A real Simkl watch date, or a watch logged for another day.
  assert.equal(wrong({ ...old, watched_at: '2024-03-02' }), false);
  assert.equal(wrong({ ...old, watched_at: null }), false);
  // Nothing made after the fix, and nothing without a creation time.
  assert.equal(wrong({ ...old, created_at: SIMKL_STATUS_FIX_AT, watched_at: '2026-12-26' }), false);
  assert.equal(wrong({ ...old, created_at: '2027-01-02T10:00:00Z', watched_at: '2027-01-02' }), false);
  assert.equal(wrong({ ...old, created_at: null }), false);
});

test('a quick watched-today log is never mistaken for the old import', () => {
  // Logged in Plot with one tap: dated today, nothing added. Same marks as the old import.
  const quickLog = { created_at: '2026-10-03T19:00:00Z', watched_at: '2026-10-03', rating: null, note: null, mood: null, dnf: false };
  // Made before Simkl was connected, so the old import cannot have made it.
  assert.equal(simklHistoryRowWasMisimported(quickLog, '2026-11-09T22:54:00Z'), false);
  // An account that connected Simkl after the fix never had the old import.
  assert.equal(simklHistoryRowWasMisimported(quickLog, '2027-01-15T10:00:00Z'), false);
  assert.equal(simklHistoryRowWasMisimported(quickLog, SIMKL_STATUS_FIX_AT), false);
  // No connection date known: keep everything.
  assert.equal(simklHistoryRowWasMisimported(quickLog, null), false);
  assert.equal(simklHistoryRowWasMisimported(quickLog, undefined), false);
});
