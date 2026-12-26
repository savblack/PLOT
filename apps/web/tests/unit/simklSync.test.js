import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSimklHistoryBody, parseSimklHistory } from '../../../../supabase/functions/_shared/simklSync.js';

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

test('buildSimklHistoryBody separates movies and shows without inventing ids', () => {
  const body = buildSimklHistoryBody([
    { tmdb_id: 329865, media_type: 'movie', watched_at: '2026-09-20' },
    { tmdb_id: 95396, media_type: 'tv', watched_at: '2026-09-21' },
    { tmdb_id: null, media_type: 'movie' },
  ]);
  assert.equal(body.movies[0].ids.tmdb, 329865);
  assert.equal(body.shows[0].ids.tmdb, 95396);
  assert.equal(body.movies.length, 1);
  assert.equal(body.shows.length, 1);
});
