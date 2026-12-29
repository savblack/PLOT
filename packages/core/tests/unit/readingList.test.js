import assert from 'node:assert/strict';
import test from 'node:test';
import { configure } from '../../config.js';
import { readingListFrom } from '../../news.js';
import { resetReadingListForTests, toggleReadingListPost } from '../../useReadingList.js';

// Ids are small made-up numbers: they are not TMDB ids (AGENTS.md: never guess
// one) and nothing here looks them up.

const post = (over = {}) => ({
  id: 1, source_id: 'example', source_name: 'Example Trade', url: 'https://example.com/a/',
  headline: 'A headline', published_at: '2026-12-28T10:00:00.000Z',
  tmdb_id: 1, media_type: 'tv', media_title: 'Harbor', poster_path: null, backdrop_path: null, release_date: '2026-03-01',
  ...over,
});

/** A stand-in for the Supabase client: records each write and answers with `errors[op]`. */
function fakeClient(errors = {}) {
  const calls = [];
  const client = {
    from(table) {
      return {
        insert(row) { calls.push({ table, op: 'insert', row }); return Promise.resolve({ error: errors.insert ?? null }); },
        delete() {
          const filters = {};
          const chain = {
            eq(column, value) { filters[column] = value; return chain; },
            then(resolve) { calls.push({ table, op: 'delete', filters }); return resolve({ error: errors.delete ?? null }); },
          };
          return chain;
        },
      };
    },
  };
  return { client, calls };
}

let events;
let failures;
test.beforeEach(() => {
  resetReadingListForTests();
  events = [];
  failures = [];
});
const use = (client) => configure({
  supabaseClient: client,
  onNewsSave: (payload) => events.push(payload),
  onActionFailed: (payload) => failures.push(payload),
});

test('the reading list is newest save first and keeps two stories about one title', () => {
  const rows = [
    { created_at: '2026-12-28T08:00:00.000Z', post: post({ id: 1 }) },
    { created_at: '2026-12-29T08:00:00.000Z', post: post({ id: 2 }) },
  ];
  assert.deepEqual(readingListFrom(rows).map(p => p.id), [2, 1]);
});

test('a save whose story cannot be read, or whose link is not https, is left out', () => {
  const rows = [
    { created_at: '2026-12-29T08:00:00.000Z', post: null },
    { created_at: '2026-12-29T09:00:00.000Z', post: post({ id: 2, url: 'http://example.com/a/' }) },
    { created_at: '2026-12-29T10:00:00.000Z', post: post({ id: 3 }) },
  ];
  assert.deepEqual(readingListFrom(rows).map(p => p.id), [3]);
  assert.deepEqual(readingListFrom(null), []);
});

test('saving writes only the person and the story, and is counted once it is kept', async () => {
  const { client, calls } = fakeClient();
  use(client);
  assert.equal(await toggleReadingListPost('user-1', post({ id: 7 })), true);
  assert.deepEqual(calls, [{ table: 'news_saves', op: 'insert', row: { user_id: 'user-1', post_id: 7 } }]);
  assert.deepEqual(events, [{ source_id: 'example', tmdb_id: 1, media_type: 'tv', saved: true }]);
  assert.deepEqual(failures, []);
});

test('a second tap takes the story off, for that person and that story only', async () => {
  const { client, calls } = fakeClient();
  use(client);
  await toggleReadingListPost('user-1', post({ id: 7 }));
  assert.equal(await toggleReadingListPost('user-1', post({ id: 7 })), true);
  assert.deepEqual(calls[1], { table: 'news_saves', op: 'delete', filters: { user_id: 'user-1', post_id: 7 } });
  assert.equal(events[1].saved, false);
});

test('a second tap while the first is on its way is ignored, so the two cannot land out of order', async () => {
  const { client, calls } = fakeClient();
  use(client);
  const first = toggleReadingListPost('user-1', post({ id: 7 }));
  assert.equal(await toggleReadingListPost('user-1', post({ id: 7 })), false);
  assert.equal(await first, true);
  assert.deepEqual(calls.map(c => c.op), ['insert']);
  assert.equal(events.length, 1);
});

test('a story already saved on another device is a success, not a failure', async () => {
  const { client } = fakeClient({ insert: { code: '23505' } });
  use(client);
  assert.equal(await toggleReadingListPost('user-1', post({ id: 7 })), true);
  assert.deepEqual(failures, []);
});

test('a refused save is reported, not counted, and the next tap tries to save again', async () => {
  const refusing = fakeClient({ insert: { code: '42501' } });
  use(refusing.client);
  assert.equal(await toggleReadingListPost('user-1', post({ id: 7 })), false);
  assert.deepEqual(events, []);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].action, 'news_post_save');
  // The story was put back to "not saved": the next tap is an insert, not a delete.
  const working = fakeClient();
  use(working.client);
  await toggleReadingListPost('user-1', post({ id: 7 }));
  assert.equal(working.calls[0].op, 'insert');
});
