import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listHasTitle, listTitleRow, listItemsWithout, listHoldsOtherTitle,
} from '../../customLists.js';

// TMDB numbers movies and shows separately: movie 1234 and tv 1234 are
// unrelated titles. The ids here are arbitrary stand-ins for the rule, not
// real titles.
const movie = { id: 'a', tmdb_id: 1234, media_type: 'movie', title: 'Alpha Movie' };
const show = { id: 'b', tmdb_id: 1234, media_type: 'tv', title: 'Bravo Show' };

test('membership is (media type, number): a movie on the list is not the show', () => {
  const list = { items: [movie] };
  assert.equal(listHasTitle(list, 1234, { media_type: 'movie', title: 'Alpha Movie' }), true);
  assert.equal(listHasTitle(list, 1234, { media_type: 'tv', title: 'Bravo Show' }), false);
  assert.equal(listHasTitle(list, 1234, 'tv'), true, 'a type with no name keeps the old "saved" answer');
  assert.equal(listHasTitle(list, 1234), true, 'no ref matches on the number alone');
});

test('with both on the list, each is found as itself', () => {
  const list = { items: [movie, show] };
  assert.equal(listTitleRow(list, 1234, { media_type: 'tv', title: 'Bravo Show' }), show);
  assert.equal(listTitleRow(list, 1234, { media_type: 'movie', title: 'Alpha Movie' }), movie);
});

test('removing the show leaves the movie with the same number', () => {
  const list = { items: [movie, show] };
  assert.deepEqual(listItemsWithout(list, 1234, { media_type: 'tv', title: 'Bravo Show' }), [movie]);
  assert.deepEqual(listItemsWithout(list, 1234, { media_type: 'movie', title: 'Alpha Movie' }), [show]);
});

test('removing a title that is only there as the other type removes nothing', () => {
  const list = { items: [movie] };
  assert.equal(listHoldsOtherTitle(list, 1234, { media_type: 'tv', title: 'Bravo Show' }), true);
  assert.equal(listItemsWithout(list, 1234, { media_type: 'tv', title: 'Bravo Show' }).length, 1);
});

test('a remove aimed at the other type finds nothing; both types on one list are each found', () => {
  assert.equal(listHoldsOtherTitle({ items: [movie] }, 1234, { media_type: 'tv', title: 'Bravo Show' }), true);
  assert.equal(listHoldsOtherTitle({ items: [movie] }, 1234, { media_type: 'movie', title: 'Alpha Movie' }), false, 'same title is held');
  assert.equal(listHoldsOtherTitle({ items: [movie, show] }, 1234, { media_type: 'tv', title: 'Bravo Show' }), false, 'both are on the list');
  assert.equal(listHoldsOtherTitle({ items: [] }, 1234, { media_type: 'tv', title: 'Bravo Show' }), false);
});

test('a row saved with the wrong type is still the same title when the names agree', () => {
  const mistyped = { id: 'c', tmdb_id: 77, media_type: 'movie', title: 'Charlie Show' };
  const list = { items: [mistyped] };
  assert.equal(listHoldsOtherTitle(list, 77, { media_type: 'tv', title: 'Charlie Show' }), false);
  assert.equal(listHasTitle(list, 77, { media_type: 'tv', title: 'Charlie Show' }), true);
});

test('an empty or missing list holds nothing', () => {
  assert.equal(listHasTitle(undefined, 1, 'movie'), false);
  assert.deepEqual(listItemsWithout(null, 1, 'movie'), []);
});
