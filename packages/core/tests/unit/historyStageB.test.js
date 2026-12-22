import test from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_KINDS, HISTORY_UNDATED_KEY, historyMonths, historyRow, historyStarFills, watchedDay } from '../../historyStageB.js';
import { HISTORY_STAGE_B } from '../../copy/historyStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const entry = (id, watched_at, extra = {}) => ({ id: `h${id}`, tmdb_id: id, media_type: 'movie', title: `T${id}`, poster_path: null, watched_at, ...extra });

test('watchedDay reads the day off the string, with or without a time', () => {
  assert.equal(watchedDay('2026-12-02'), 'Dec 2');
  assert.equal(watchedDay('2026-01-01T00:00:00+00:00'), 'Jan 1');
  assert.equal(watchedDay(null), '');
});

test('historyRow reads a stored row and refuses one without an id', () => {
  const row = historyRow(entry(-1, '2026-11-20', { rating: 8, dnf: true }));
  assert.deepEqual([row.key, row.tmdbId, row.mediaType, row.kind, row.day, row.rating, row.dnf], ['h-1', -1, 'movie', 'movie', 'Nov 20', 8, true]);
  assert.equal(historyRow({ title: 'No id' }), null);
  assert.equal(historyRow(entry(-2, '2026-11-20', { media_type: 'tv', genre_ids: [16], original_language: 'ja' })).kind, 'anime');
  assert.equal(historyRow(entry(-3, '2026-11-20', { rating: null })).rating, 0);
});

test('months come newest first, count what was finished, and drop months a kind empties', () => {
  const entries = [
    entry(-1, '2026-12-02'),
    entry(-2, '2026-12-01', { media_type: 'tv' }),
    entry(-3, '2026-11-28', { dnf: true }),
    entry(-4, '2026-11-20'),
  ];
  const all = historyMonths(entries);
  assert.deepEqual(all.map(m => [m.key, m.label, m.finished, m.rows.length]), [
    ['2026-12', 'December 2026', 2, 2],
    ['2026-11', 'November 2026', 1, 2],
  ]);
  const tv = historyMonths(entries, 'tv');
  assert.deepEqual(tv.map(m => [m.key, m.rows.map(r => r.tmdbId)]), [['2026-12', [-2]]]);
  assert.deepEqual(historyMonths(entries, 'anime'), []);
  assert.deepEqual(historyMonths([]), []);
  assert.deepEqual(HISTORY_KINDS, ['all', 'movie', 'tv', 'anime']);
});

test('historyStarFills draws halves from the stored ten-point rating', () => {
  assert.deepEqual(historyStarFills(10), [100, 100, 100, 100, 100]);
  assert.deepEqual(historyStarFills(7), [100, 100, 100, 50, 0]);
  assert.deepEqual(historyStarFills(0), [0, 0, 0, 0, 0]);
});

test('titles with no watch date are listed in one last card, never given a date', () => {
  // What a Letterboxd ratings file saves: watched, date unknown.
  const entries = [
    entry(-1, null, { rating: 6 }),
    entry(-2, '2026-12-01'),
    entry(-3, undefined, { media_type: 'tv', dnf: true }),
    entry(-4, '2026-11-20'),
  ];
  const all = historyMonths(entries);
  assert.deepEqual(all.map(m => [m.key, m.label, m.finished, m.rows.map(r => r.title)]), [
    ['2026-12', 'December 2026', 1, ['T-2']],
    ['2026-11', 'November 2026', 1, ['T-4']],
    [HISTORY_UNDATED_KEY, HISTORY_STAGE_B.undated, 1, ['T-1', 'T-3']],
  ]);
  assert.deepEqual(all.at(-1).rows.map(r => r.day), ['', '']);
  assert.equal(HISTORY_STAGE_B.watchedOn(all.at(-1).rows[0].day), 'Watched');
  assert.equal(HISTORY_STAGE_B.watchedOn('Dec 2'), 'Watched Dec 2');
  assert.equal(HISTORY_STAGE_B.monthHeading(all.at(-1).label, all.at(-1).finished), 'No watch date · 1 finished');

  // A history of nothing but undated titles is not empty (the page said "No matches").
  assert.deepEqual(historyMonths([entry(-1, null), entry(-5, null)]).map(m => [m.key, m.rows.length]), [[HISTORY_UNDATED_KEY, 2]]);
  // The kind chip narrows that card too, and drops it when it empties.
  assert.deepEqual(historyMonths(entries, 'tv').map(m => [m.key, m.rows.length]), [[HISTORY_UNDATED_KEY, 1]]);
  assert.deepEqual(historyMonths([entry(-1, null)], 'tv'), []);
});
