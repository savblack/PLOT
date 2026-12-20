import test from 'node:test';
import assert from 'node:assert/strict';
import { needsRegionalMovieDates } from '../../useWatchlist.js';

const SINCE = '2026-08-17';

test('a movie from a grid with a coming or recent primary date is looked up', () => {
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2026-12-15' }, SINCE), true);
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2026-09-01' }, SINCE), true);
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: null }, SINCE), true);
});

test('an old movie, a show, and a title from a details page are left alone', () => {
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2018-05-31' }, SINCE), false);
  assert.equal(needsRegionalMovieDates({ media_type: 'tv', first_air_date: '2026-12-11' }, SINCE), false);
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2026-12-17', release_dates: { results: [] } }, SINCE), false);
  assert.equal(needsRegionalMovieDates(null, SINCE), false);
  // Rails that searched by region already hold this region's date (digital on the streaming rail).
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2026-11-17', _cinema: false }, SINCE), false);
  assert.equal(needsRegionalMovieDates({ media_type: 'movie', release_date: '2026-12-18', _cinema: true }, SINCE), false);
});
