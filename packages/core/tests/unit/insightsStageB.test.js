import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insightFinishRate, insightKindBars, insightPeriodFor, insightTasteGenres, insightTiles, insightWeekdayBars, insightsSummary,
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

test('tiles: Free gets the best streak, Premium the average and the change on last year', () => {
  const details = new Map([['movie:-1', { runtime: 100 }], ['movie:-5', { runtime: 45 }]]);
  const rows = ROWS.slice(0, 5);
  const free = insightTiles({ rows, details, now: NOW, compare: { titles: 4, stars: 0.5 } });
  assert.deepEqual(free, [
    { id: 'watched', value: 5, delta: null },
    { id: 'movies', value: '2h 25m', delta: null },
    { id: 'night', value: 'Friday', delta: null },
    { id: 'streak', value: 2, delta: null },
  ]);
  const paid = insightTiles({ rows, details, premium: true, now: NOW, compare: { titles: 4, stars: 0.5 } });
  assert.deepEqual([paid[0], paid[3]], [{ id: 'watched', value: 5, delta: 4 }, { id: 'stars', value: 3.5, delta: 0.5 }]);
  // Too little to say: the figure is null, not a zero.
  assert.deepEqual(insightTiles({ rows: [], now: NOW }).map(t => t.value), [0, null, null, null]);
});

test('a Free viewer never sits on All time', () => {
  assert.equal(insightPeriodFor('all', false), 'year');
  assert.equal(insightPeriodFor('all', true), 'all');
  assert.equal(insightPeriodFor('month', false), 'month');
});

test('the summary keeps Premium cards for Premium', () => {
  const details = new Map([['movie:-1', { vote_average: 6 }], ['tv:-2', { vote_average: 8 }]]);
  const free = insightsSummary({ entries: ROWS, period: 'year', now: NOW, details, genreName });
  assert.equal(free.count, 5);
  assert.deepEqual([free.weekdayBars, free.shifts, free.takes], [null, null, []]);
  assert.equal(free.taste.finishRate, 8);
  const paid = insightsSummary({ entries: ROWS, period: 'year', premium: true, now: NOW, details, genreName });
  assert.equal(paid.weekdayBars.length, 7);
  assert.deepEqual(paid.takes.map(t => [t.tmdbId, t.mediaType, t.you, t.crowd]), [[-1, 'movie', 5, 3], [-2, 'tv', 2, 4]]);
  // All time reaches last year's row; this month does not reach November.
  assert.equal(insightsSummary({ entries: ROWS, period: 'all', premium: true, now: NOW }).count, 6);
  assert.equal(insightsSummary({ entries: ROWS, period: 'month', now: NOW }).count, 3);
});
