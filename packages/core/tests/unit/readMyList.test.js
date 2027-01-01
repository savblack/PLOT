import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { readMyList } from '../../listReads.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

/* Loading the watchlist was two round trips in a row: find the list, then
 * read its titles. readMyList asks for the titles at the same moment when the
 * caller already knows the list's id. That is only safe if a wrong guess can
 * never put another list's titles, or a half-read, on screen. These hold it
 * to that.
 */

const LIST = { id: 'list-1', user_id: 'u1', name: 'Watchlist' };
const ROWS = [
  { id: 'a', user_id: 'u1', list_id: 'list-1', tmdb_id: 1 },
  { id: 'b', user_id: 'u1', list_id: 'list-1', tmdb_id: 2 },
  { id: 'c', user_id: 'u1', list_id: 'list-old', tmdb_id: 3 },
];

function withClient(tables = { lists: [LIST], list_items: ROWS }) {
  const client = createInMemorySupabase({ tables, unique: { lists: ['user_id', 'name'] } });
  configure({ supabaseClient: client });
  return client;
}

const ids = (items) => items.map((row) => row.id).sort();

test('with no id known it finds the list, then reads its titles', async () => {
  withClient();
  const result = await readMyList({ userId: 'u1' });
  assert.equal(result.listId, 'list-1');
  assert.deepEqual(ids(result.items), ['a', 'b']);
});

test('with the right id known it returns the same titles', async () => {
  withClient();
  const result = await readMyList({ userId: 'u1', knownListId: 'list-1' });
  assert.equal(result.listId, 'list-1');
  assert.deepEqual(ids(result.items), ['a', 'b']);
});

test('a stale id never puts the other list\'s titles on screen', async () => {
  withClient();
  const result = await readMyList({ userId: 'u1', knownListId: 'list-old' });
  assert.equal(result.listId, 'list-1');
  assert.deepEqual(ids(result.items), ['a', 'b']);
});

test('the list id is heard before the titles are in', async () => {
  withClient();
  const heard = [];
  const result = await readMyList({ userId: 'u1', knownListId: 'list-1', onListId: (id) => heard.push(id) });
  assert.deepEqual(heard, ['list-1']);
  assert.equal(result.listId, 'list-1');
});

test('when the early read fails the ordinary read answers', async () => {
  const client = withClient();
  client.__db.failNext('list_items', 'select', { message: 'early read failed' });
  const result = await readMyList({ userId: 'u1', knownListId: 'list-1' });
  assert.deepEqual(ids(result.items), ['a', 'b']);
});

test('when the titles cannot be read at all it throws, and does not return a partial list', async () => {
  const client = withClient();
  client.__db.failNext('list_items', 'select', { message: 'first failed' });
  client.__db.failNext('list_items', 'select', { message: 'second failed' });
  await assert.rejects(() => readMyList({ userId: 'u1', knownListId: 'list-1' }));
});

test('a list that cannot be found or created returns no id and no titles', async () => {
  const client = withClient();
  client.__db.failNext('lists', 'select', { message: 'offline' });
  const heard = [];
  const result = await readMyList({ userId: 'u1', knownListId: 'list-1', onListId: (id) => heard.push(id), });
  assert.deepEqual(result, { listId: null, items: [] });
  assert.deepEqual(heard, [null]);
});

test('a new account gets its list created and an empty watchlist', async () => {
  const client = withClient({ lists: [], list_items: [] });
  const result = await readMyList({ userId: 'u9' });
  assert.ok(result.listId);
  assert.deepEqual(result.items, []);
  assert.equal(client.__db.tables.lists.length, 1);
});
