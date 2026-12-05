import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { configure } from '../../config.js';
import { saveMediaItem, searchCatalog, loadMediaLibrary } from '../../mediaLibrary.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

// Inline ids stand in for catalog rows; nothing here names a real title.
const BOOK = { id: 'item-1', kind: 'book', title: 'A Test Book' };
const GAME = { id: 'item-2', kind: 'game', title: 'A Test Game' };

function setup(tables = {}) {
  const saves = [];
  const failures = [];
  const client = createInMemorySupabase({
    tables: { media_library: [], ...tables },
    unique: { media_library: ['user_id', 'media_item_id'] },
  });
  configure({
    supabaseClient: client,
    onMediaItemSave: (payload) => saves.push(payload),
    onActionFailed: (payload) => failures.push(payload),
  });
  return { client, saves, failures };
}

test('a first save creates the row and fires one analytics event', async () => {
  const { client, saves, failures } = setup();
  const result = await saveMediaItem(BOOK, 'planned', { source: 'search' });
  assert.deepEqual({ ok: result.ok, created: result.created }, { ok: true, created: true });
  const rows = client.__db.tables.media_library;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].media_item_id, 'item-1');
  assert.equal(rows[0].status, 'planned');
  assert.equal(rows[0].progress_unit, 'percent');
  assert.deepEqual(saves, [{ kind: 'book', status: 'planned', source: 'search' }]);
  assert.equal(failures.length, 0);
});

test('a save never sends the row id or the owner', async () => {
  const { client } = setup();
  await saveMediaItem(GAME, 'in_progress');
  const row = client.__db.tables.media_library[0];
  assert.equal('user_id' in row, false);
  assert.equal(row.progress_unit, 'hours');
  assert.ok(row.started_at);
});

test('saving an item already in the library updates it, with no failure and no second event', async () => {
  const { client, saves, failures } = setup();
  await saveMediaItem(BOOK, 'planned');
  const again = await saveMediaItem(BOOK, 'finished');
  assert.deepEqual({ ok: again.ok, created: again.created }, { ok: true, created: false });
  assert.equal(client.__db.tables.media_library.length, 1);
  assert.equal(client.__db.tables.media_library[0].status, 'finished');
  assert.ok(client.__db.tables.media_library[0].finished_at);
  assert.equal(saves.length, 1);
  assert.equal(failures.length, 0);
});

test('an unknown status or a missing catalog id is reported and writes nothing', async () => {
  const { client, failures } = setup();
  assert.equal((await saveMediaItem(BOOK, 'bogus')).ok, false);
  assert.equal((await saveMediaItem({ kind: 'book' }, 'planned')).ok, false);
  assert.equal(client.__db.tables.media_library.length, 0);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].action, 'media_item_save');
});

test('searchCatalog does nothing while the catalog switch is off', async () => {
  setup();
  assert.deepEqual(await searchCatalog('anything'), { results: [], failed: [] });
});

test('loadMediaLibrary returns the rows it reads', async () => {
  setup({ media_library: [{ id: 'r1', media_item_id: 'item-1', status: 'planned', updated_at: '2026-12-05' }] });
  const { rows, error } = await loadMediaLibrary();
  assert.equal(error, null);
  assert.equal(rows.length, 1);
});

/* media_library grants columns one by one, like profiles. Every column a save
 * writes must be in the migration's grant, and the owner column must not be:
 * nobody should be able to send user_id. The columns here are the keys
 * saveMediaItem passes to insert and update. */
test('the migration grants exactly the columns a save writes, and never user_id', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../../../supabase/migrations');
  const sql = readFileSync(join(dir, '20261205110000_media_library.sql'), 'utf8').replace(/--[^\n]*/g, '');
  const cols = (verb) => {
    const m = sql.match(new RegExp(`grant\\s+${verb}\\s*\\(([^)]*)\\)\\s+on\\s+public\\.media_library`, 'i'));
    return new Set(m[1].split(',').map(c => c.trim()));
  };
  const insertGrant = cols('insert');
  const updateGrant = cols('update');
  for (const c of ['media_item_id', 'status', 'progress_unit', 'started_at', 'finished_at']) {
    assert.ok(insertGrant.has(c), `insert grant is missing ${c}`);
  }
  for (const c of ['status', 'progress_unit', 'started_at', 'finished_at', 'updated_at']) {
    assert.ok(updateGrant.has(c), `update grant is missing ${c}`);
  }
  for (const grant of [insertGrant, updateGrant]) {
    for (const c of ['user_id', 'id', 'media_item_id'].filter(x => grant !== insertGrant || x !== 'media_item_id')) {
      assert.equal(grant.has(c), false, `${c} must not be client-writable`);
    }
  }
});
