import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insightFinishRate, insightKindBars, insightTasteGenres, insightTiles, insightWeekdayBars, insightsSummary,
} from '../../insightsStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const entry = (id, watched_at, extra = {}) => ({ id: `h${id}`, tmdb_id: id, media_type: 'movie', title: `T${id}`, watched_at, ...extra });
const NOW = new Date(2026, 11, 15);
const GENRES = { 18: 'Drama', 9648: 'Mystery' };
const genreName = (id) => GENRES[id] ?? null;
const ROWS = [
  entry(-1, '2026-12-04', { rating: 10, genre_ids: [18, 9648] }),
  entry(-2, '2026-12-05', { rating: 4, genre_ids: [18], media_type: 'tv' }),
  entry(-3, '2026-12-11', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
  entry(-4, '2026-11-06', { media_type: 'tv', dnf: true, genre_ids: [99999] }),
  entry(-5, '2026-11-13', { rating: 8 }),
  entry(-6, '2025-03-01', { rating: 6 }),
];

test('kind bars count titles per kind, most first, against the longest bar', () => {
  assert.deepEqual(insightKindBars(ROWS), [
    { id: 'movie', count: 3, share: 1 },
    { id: 'tv', count: 2, share: 2 / 3 },
    { id: 'anime', count: 1, share: 1 / 3 },
  ]);
  assert.deepEqual(insightKindBars([]).map(b => [b.id, b.count, b.share]), [['tv', 0, 0], ['movie', 0, 0], ['anime', 0, 0]]);
});

test('weekday bars run Sunday first', () => {
  const week = insightWeekdayBars(ROWS.slice(0, 5));
  assert.deepEqual(week.map(b => b.count), [0, 0, 0, 0, 0, 4, 1]);
  assert.equal(week[5].share, 1);
});

test('taste names the genres watched most and skips ones TMDB does not name', () => {
  assert.deepEqual(insightTasteGenres(ROWS, genreName), [{ id: 18, name: 'Drama' }, { id: 9648, name: 'Mystery' }]);
  assert.deepEqual(insightTasteGenres(ROWS, genreName, 1), [{ id: 18, name: 'Drama' }]);
});

test('finish rate is out of ten and waits for enough titles', () => {
  assert.equal(insightFinishRate(ROWS.slice(0, 5)), 8);
  assert.equal(insightFinishRate(ROWS.slice(0, 4)), null);
});

test('tiles: every account gets the average, the change on last year and the best streak', () => {
  const details = new Map([['movie:-1', { runtime: 100 }], ['movie:-5', { runtime: 45 }]]);
  const rows = ROWS.slice(0, 5);
  assert.deepEqual(insightTiles({ rows, details, now: NOW, compare: { titles: 4, stars: 0.5 } }), [
    { id: 'watched', value: 5, delta: 4 },
    { id: 'movies', value: '2h 25m', delta: null },
    { id: 'night', value: 'Friday', delta: null },
    { id: 'stars', value: 3.5, delta: 0.5 },
    { id: 'streak', value: 2, delta: null, kind: 'best' },
  ]);
  // Too little to say: the figure is null, not a zero.
  assert.deepEqual(insightTiles({ rows: [], now: NOW }).map(t => t.value), [0, null, null, null, null]);
});

test('the summary draws every card for every account', () => {
  const details = new Map([['movie:-1', { vote_average: 6 }], ['tv:-2', { vote_average: 8 }]]);
  const year = insightsSummary({ entries: ROWS, period: 'year', now: NOW, details, genreName });
  assert.equal(year.count, 5);
  assert.equal(year.taste.finishRate, 8);
  assert.equal(year.weekdayBars.length, 7);
  assert.deepEqual(year.takes.map(t => [t.tmdbId, t.mediaType, t.you, t.crowd]), [[-1, 'movie', 5, 3], [-2, 'tv', 2, 4]]);
  // All time reaches last year's row; this month does not reach November.
  assert.equal(insightsSummary({ entries: ROWS, period: 'all', now: NOW }).count, 6);
  assert.equal(insightsSummary({ entries: ROWS, period: 'month', now: NOW }).count, 3);
});

test('the streak tile shows the running streak, counted across all history', () => {
  const day = (d) => ({ watched_at: new Date(2026, 11, d, 20).toISOString(), media_type: 'movie', tmdb_id: d, title: `T${d}` });
  const all = [day(13), day(14), day(15)];
  const tile = (rows, now) => insightTiles({ rows, allEntries: all, now }).find(t => t.id === 'streak');
  assert.deepEqual(tile(all.slice(2), new Date(2026, 11, 15, 21)), { id: 'streak', value: 3, delta: null, kind: 'current' });
  assert.deepEqual(tile(all, new Date(2026, 11, 20)), { id: 'streak', value: 3, delta: null, kind: 'best' });
});
