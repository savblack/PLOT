import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberSearch } from '../../useRecentSearches.js';

test('recent searches are trimmed, unique, newest first and capped at five', () => {
  const items = ['Alien', 'Heat', 'Titanic', 'Up', 'Clue'];
  assert.deepEqual(rememberSearch(items, ' heat '), ['heat', 'Alien', 'Titanic', 'Up', 'Clue']);
  assert.deepEqual(rememberSearch(items, 'Dune'), ['Dune', ...items.slice(0, 4)]);
  assert.equal(rememberSearch(items, ' '), items);
});
