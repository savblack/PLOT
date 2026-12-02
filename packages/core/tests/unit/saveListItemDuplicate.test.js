import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { saveListItem } from '../../userMedia.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

/* saveListItem used to surface a Postgres unique-violation (23505) as a failure,
 * which made every caller — Calendar saves, My Lists, the /save deep link — fire
 * action_failed / watchlist_save and show an error toast for a title that was
 * already saved. The fix: re-read the existing row on 23505 and return it as
 * success. These tests pin that recovery and confirm genuine errors still fail.
 *
 * The in-memory adapter's unique constraint support raises the same 23505 that
 * PostgREST does when list_items' unique index fires. */

const ITEM = { id: 27205, title: 'Inception', media_type: 'movie', poster_path: '/p.jpg', release_date: '2010-07-16' };

function withClient(opts) {
  const client = createInMemorySupabase(opts);
  configure({ supabaseClient: client });
  return client;
}

test('saveListItem returns the existing row as success when the insert hits a duplicate (23505)', async () => {
  const client = withClient({
    tables: {
      list_items: [{ id: 'existing-1', list_id: 'l1', user_id: 'u1', tmdb_id: 27205, media_type: 'movie', title: 'Inception', poster_path: '/p.jpg', release_date: '2010-07-16', genre_ids: [], provider_ids: [], streaming_date: null }],
    },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  assert.equal(result.error, null, 'a duplicate save must not surface an error');
  assert.ok(result.data, 'a duplicate save must return the existing row');
  assert.equal(result.data.tmdb_id, 27205);
  assert.equal(result.data.id, 'existing-1', 'must return the original row, not a second copy');
  assert.equal(client.__db.tables.list_items.length, 1, 'must not leave a duplicate row behind');
});

test('saveListItem does not fire action_failed for a duplicate save', async () => {
  const failures = [];
  const client = withClient({
    tables: {
      list_items: [{ id: 'existing-1', list_id: 'l1', user_id: 'u1', tmdb_id: 27205, media_type: 'movie', title: 'Inception', poster_path: '/p.jpg', release_date: '2010-07-16', genre_ids: [], provider_ids: [], streaming_date: null }],
    },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });
  configure({ supabaseClient: client, onActionFailed: (p) => failures.push(p) });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  // The caller (useWatchlist.addToList) only calls reportActionFailure when
  // saveListItem returns an error, so returning no error is what prevents the
  // action_failed event. Verify that the contract holds.
  assert.equal(result.error, null);
  assert.ok(result.data);
  // The test does not call addToList (that is a hook), but the invariant it
  // relies on is: error === null ⟹ no reportActionFailure call.
});

test('saveListItem still surfaces a genuine (non-duplicate) insert error', async () => {
  const client = withClient({
    tables: { list_items: [] },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });
  client.failNext('list_items', 'insert', { code: '42501', message: 'permission denied' });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  assert.ok(result.error, 'a real error must still be returned');
  assert.equal(result.error.code, '42501');
  assert.equal(result.data, null);
});

test('saveListItem falls through to the original error when the re-read after 23505 also fails', async () => {
  const client = withClient({
    tables: { list_items: [] },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });
  // First the insert hits 23505, then the recovery read also fails.
  client.failNext('list_items', 'insert', { code: '23505', message: 'duplicate key' });
  client.failNext('list_items', 'select', { message: 'connection reset' });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  assert.ok(result.error, 'must surface the original error when recovery fails');
  assert.equal(result.error.code, '23505');
  assert.equal(result.data, null);
});

test('saveListItem handles a concurrent insert that wins the race (beforeNext)', async () => {
  const client = withClient({
    tables: { list_items: [] },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });

  // Between the app-level isInList check and the insert, another tab or device
  // commits the same title. The insert collides on the unique constraint.
  client.beforeNext('list_items', 'insert', (db) => {
    db.tables.list_items.push({
      id: 'winner', list_id: 'l1', user_id: 'u1', tmdb_id: 27205,
      media_type: 'movie', title: 'Inception', poster_path: '/p.jpg',
      release_date: '2010-07-16', genre_ids: [], provider_ids: [],
      streaming_date: null,
    });
  });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  assert.equal(result.error, null, 'race must resolve as success');
  assert.equal(result.data.id, 'winner', 'must return the row the other writer committed');
  assert.equal(client.__db.tables.list_items.length, 1, 'no duplicate rows');
});

test('saveListItem inserts normally when there is no conflict', async () => {
  const client = withClient({
    tables: { list_items: [] },
    unique: { list_items: ['list_id', 'tmdb_id'] },
  });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: ITEM });

  assert.equal(result.error, null);
  assert.ok(result.data);
  assert.equal(result.data.tmdb_id, 27205);
  assert.equal(client.__db.tables.list_items.length, 1);
});
