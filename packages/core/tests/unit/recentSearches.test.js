import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECENT_SEARCHES_LIMIT,
  mergeRecentSearches,
  parseRecentSearches,
  recentSearchesKey,
  rememberSearch,
} from '../../useRecentSearches.js';

test('recent searches are trimmed, unique, newest first and capped at ten', () => {
  const items = ['Alien', 'Heat', 'Titanic', 'Up', 'Clue', 'Jaws', 'Big', 'Fargo', 'Rocky', 'Psycho'];
  assert.equal(RECENT_SEARCHES_LIMIT, 10);
  assert.deepEqual(rememberSearch(items, ' heat '), ['heat', 'Alien', 'Titanic', 'Up', 'Clue', 'Jaws', 'Big', 'Fargo', 'Rocky', 'Psycho']);
  assert.deepEqual(rememberSearch(items, 'Dune'), ['Dune', ...items.slice(0, 9)]);
  assert.equal(rememberSearch(items, ' '), items);
});

test('each account has its own stored list', () => {
  assert.notEqual(recentSearchesKey('a'), recentSearchesKey('b'));
});

test('a stored list is read safely', () => {
  assert.deepEqual(parseRecentSearches(null), []);
  assert.deepEqual(parseRecentSearches('not json'), []);
  assert.deepEqual(parseRecentSearches('{"a":1}'), []);
  assert.deepEqual(parseRecentSearches('["Heat", 3, "", "  ", null, "Up"]'), ['Heat', 'Up']);
  const long = JSON.stringify(Array.from({ length: 15 }, (_, i) => `Film ${i}`));
  assert.equal(parseRecentSearches(long).length, 10);
});

test('searches made before the stored list loaded go first, without repeats', () => {
  assert.deepEqual(mergeRecentSearches(['Dune', 'Heat'], ['heat', 'Alien']), ['Dune', 'Heat', 'Alien']);
  assert.deepEqual(mergeRecentSearches([], ['Alien']), ['Alien']);
});
