import assert from 'node:assert/strict';
import test from 'node:test';

import { matchPercent, sharedTopGenreId, tasteOverlap } from '../../tasteOverlap.js';

// Negative fixture IDs distinguish titles without claiming real TMDB IDs.
const title = (index, rating, genreIds) => ({
  tmdb_id: -index,
  media_type: 'movie',
  title: `Fixture title ${index}`,
  rating,
  genre_ids: genreIds,
  release_date: '2021-01-01',
});

test('For You retains overlap from shared ratings and a shared top genre', () => {
  const mine = [
    title(1, 9, [18]), title(2, 8, [18]), title(3, 7, [18]),
    title(4, 10, [35]), title(5, 6, [35]), title(6, 8, [18]),
  ];
  const theirs = [
    title(1, 8, [18]), title(2, 8, [18]), title(3, 6, [18]),
    title(4, 9, [35]), title(5, 7, [35]), title(7, 8, [18]),
  ];
  const overlap = tasteOverlap(mine, theirs);

  assert.equal(overlap.sharedRated, 5);
  assert.equal(overlap.match, matchPercent([
    { mine: 9, theirs: 8 }, { mine: 8, theirs: 8 }, { mine: 7, theirs: 6 },
    { mine: 10, theirs: 9 }, { mine: 6, theirs: 7 },
  ]));
  assert.equal(overlap.match, 91);
  assert.equal(overlap.sharedGenreId, 18);
  assert.equal(sharedTopGenreId(overlap.genres), 18);
});

test('For You has a usable result when histories have no overlap', () => {
  const overlap = tasteOverlap([title(1, 8, [18])], [title(2, 7, [35])]);
  assert.equal(overlap.watched.both, 0);
  assert.equal(overlap.sharedRated, 0);
  assert.equal(overlap.match, null);
  assert.equal(overlap.sharedGenreId, null);
  assert.deepEqual(overlap.loved, []);
});
