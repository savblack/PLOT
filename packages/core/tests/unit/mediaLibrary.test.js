import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { forceCatalogSwitch } from '../support/catalogSwitch.js';

// Books and games are switched off on main (MEDIA_CATALOG_ENABLED). These tests
// describe the switched-on behaviour, so they force the switch on before core
// loads. The switched-off behaviour is pinned in catalogSwitchedOff.test.js.
forceCatalogSwitch(true);
const { configure } = await import('../../config.js');
const {
  saveMediaItem, searchCatalog, loadMediaLibrary, lookupCatalogIsbns, updateMediaItem, removeMediaItem, loadCatalogItem,
  loadAlsoAs, reportAlsoAsOpen, loadMediaLibraryStats, loadLibraryRow, LIBRARY_SELECT, loadMediaLibraryShared, forgetMediaLibrary, loadCatalogPicks,
  saveMediaItemNote,
} = await import('../../mediaLibrary.js');
const { progressPercent } = await import('../../mediaShelves.js');
const { createInMemorySupabase } = await import('../support/inMemorySupabase.js');

// Inline ids stand in for catalog rows; nothing here names a real title.
const BOOK = { id: 'item-1', kind: 'book', title: 'A Test Book' };
const GAME = { id: 'item-2', kind: 'game', title: 'A Test Game' };

function setup(tables = {}) {
  const saves = [];
  const updates = [];
  const failures = [];
  const client = createInMemorySupabase({
    tables: { media_library: [], ...tables },
    unique: { media_library: ['user_id', 'media_item_id'] },
  });
  configure({
    supabaseClient: client,
    onMediaItemSave: (payload) => saves.push(payload),
    onMediaItemUpdate: (payload) => updates.push(payload),
    onActionFailed: (payload) => failures.push(payload),
  });
  return { client, saves, updates, failures };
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

test('changing the status of a saved item never tries a second insert (no 409 in the console)', async () => {
  const { client } = setup();
  await saveMediaItem(BOOK, 'planned');
  const from = client.from.bind(client);
  const inserts = [];
  client.from = (table) => {
    const query = from(table);
    const insert = query.insert?.bind(query);
    if (insert) query.insert = (values) => { inserts.push({ table, values }); return insert(values); };
    return query;
  };
  const changed = await saveMediaItem(BOOK, 'in_progress');
  client.from = from;
  assert.equal(changed.ok, true);
  assert.deepEqual(inserts, []);
  assert.equal(client.__db.tables.media_library[0].status, 'in_progress');
});

test('an unknown status or a missing catalog id is reported and writes nothing', async () => {
  const { client, failures } = setup();
  assert.equal((await saveMediaItem(BOOK, 'bogus')).ok, false);
  assert.equal((await saveMediaItem({ kind: 'book' }, 'planned')).ok, false);
  assert.equal(client.__db.tables.media_library.length, 0);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].action, 'media_item_save');
});

/** Stand in for the catalog-search function and record what it was sent. */
function stubCatalog(client, answer) {
  const bodies = [];
  client.functions = { invoke: async (name, { body }) => { bodies.push([name, body]); return answer; } };
  return bodies;
}

test('loadCatalogPicks asks the picks mode once and never throws', async () => {
  const { client } = setup();
  const request = { games: ['1'], anime: [], authors: [], screen: [], popular: ['book'] };
  const bodies = stubCatalog(client, { data: { picks: [{ item: BOOK, from: 'popular', seed: null }], failed: ['game'] }, error: null });
  const answer = await loadCatalogPicks(request);
  assert.deepEqual(bodies, [['catalog-search', { picks: request }]]);
  assert.deepEqual(answer, { picks: [{ item: BOOK, from: 'popular', seed: null }], failed: ['game'] });
  stubCatalog(client, { data: { picks: [], failed: [], rateLimited: true }, error: null });
  assert.equal((await loadCatalogPicks(request)).rateLimited, true);
  stubCatalog(client, { data: null, error: { message: 'down' } });
  assert.deepEqual(await loadCatalogPicks(request), { picks: [], failed: [], error: true });
  client.functions = { invoke: async () => { throw new Error('network'); } };
  assert.equal((await loadCatalogPicks(request)).error, true);
});

test('searchCatalog asks the function, and skips a term that is too short', async () => {
  const { client } = setup();
  const bodies = stubCatalog(client, { data: { results: [GAME], failed: ['book'] }, error: null });
  assert.deepEqual(await searchCatalog(' a '), { results: [], failed: [] });
  assert.deepEqual(bodies, []);
  assert.deepEqual(await searchCatalog(' a test ', { kinds: ['game'] }), { results: [GAME], failed: ['book'] });
  assert.deepEqual(bodies, [['catalog-search', { q: 'a test', kinds: ['game'] }]]);
});

test('searchCatalog names every source as failed when the function cannot be reached', async () => {
  const { client } = setup();
  stubCatalog(client, { data: null, error: { message: 'down' } });
  assert.deepEqual(await searchCatalog('anything'), { results: [], failed: ['book', 'audiobook', 'game', 'anime', 'manga'] });
  client.functions = { invoke: async () => { throw new Error('network'); } };
  assert.deepEqual(await searchCatalog('anything', { kinds: ['game'] }), { results: [], failed: ['game'] });
});

test('loadMediaLibrary returns the rows it reads', async () => {
  setup({ media_library: [{ id: 'r1', media_item_id: 'item-1', status: 'planned', updated_at: '2026-12-05' }] });
  const { rows, error } = await loadMediaLibrary();
  assert.equal(error, null);
  assert.equal(rows.length, 1);
});

test('the shared library read is one request for Home then the Library, and a save forgets it', async () => {
  const { client } = setup({ media_library: [{ id: 'r1', media_item_id: 'item-1', status: 'planned', updated_at: '2026-12-05' }] });
  forgetMediaLibrary();
  const from = client.from.bind(client);
  let reads = 0;
  client.from = (table) => { if (table === 'media_library') reads += 1; return from(table); };
  const first = await loadMediaLibraryShared('user-a', { now: 1000 });
  const second = await loadMediaLibraryShared('user-a', { now: 2000 });
  assert.equal(reads, 1);
  assert.equal(first, second);
  // Somebody else signed in: their own read.
  await loadMediaLibraryShared('user-b', { now: 2000 });
  assert.equal(reads, 2);
  // A save through this module forgets it (the save itself reads and writes too).
  await saveMediaItem(GAME, 'planned');
  const before = reads;
  const after = await loadMediaLibraryShared('user-b', { now: 3000 });
  assert.equal(reads, before + 1);
  assert.equal(after.rows.length, 2);
  // And it is not kept for long.
  await loadMediaLibraryShared('user-b', { now: 3000 + 3 * 60 * 1000 });
  assert.equal(reads, before + 2);
});

test('a failed shared read is not kept', async () => {
  const { client } = setup();
  forgetMediaLibrary();
  const from = client.from.bind(client);
  let fail = true;
  client.from = (table) => (table === 'media_library' && fail
    ? { select: () => ({ order: async () => ({ data: null, error: { message: 'down' } }) }) }
    : from(table));
  const bad = await loadMediaLibraryShared('user-a', { now: 1 });
  assert.ok(bad.error);
  fail = false;
  const good = await loadMediaLibraryShared('user-a', { now: 2 });
  assert.equal(good.error, null);
});

// Found on the simulator, 13 Dec 2026: the read left these out, so a poster's
// progress bar could only ever appear for a book.
test('the library read brings what a progress bar needs for an audiobook and a game', () => {
  assert.match(LIBRARY_SELECT, /media_audiobook\(length_min\)/);
  assert.match(LIBRARY_SELECT, /media_game\(time_to_beat_main_min\)/);
  const row = (unit, value, detail) => ({ status: 'in_progress', progress_unit: unit, progress_value: value, media_items: detail });
  assert.equal(progressPercent(row('minutes', 90, { media_audiobook: { length_min: 900 } })), 10);
  assert.equal(progressPercent(row('hours', 11, { media_game: { time_to_beat_main_min: 1320 } })), 50);
});

test('lookupCatalogIsbns sends each ISBN once and asks nothing for an empty list', async () => {
  const { client } = setup();
  const bodies = stubCatalog(client, { data: { results: [BOOK], matches: { '9780000000002': 'item-1' }, failed: [] }, error: null });
  assert.deepEqual(await lookupCatalogIsbns([]), { results: [], matches: {}, failed: [] });
  assert.deepEqual(bodies, []);
  assert.deepEqual(await lookupCatalogIsbns(['9780000000002', '9780000000002']), { results: [BOOK], matches: { '9780000000002': 'item-1' }, failed: [] });
  assert.deepEqual(bodies, [['catalog-search', { isbns: ['9780000000002'] }]]);
});

test('loadCatalogItem returns a recently fetched item as stored, and nothing for an unknown id', async () => {
  const stored = { id: 'item-1', kind: 'book', title: 'A Test Book', details_fetched_at: new Date().toISOString() };
  const { client } = setup({ media_items: [stored] });
  const bodies = stubCatalog(client, { data: null, error: { message: 'should not be asked' } });
  const found = await loadCatalogItem('item-1');
  assert.deepEqual({ id: found.item.id, detailsPending: found.detailsPending, error: found.error }, { id: 'item-1', detailsPending: false, error: null });
  assert.deepEqual(await loadCatalogItem('item-missing'), { item: null, detailsPending: false, error: null });
  assert.deepEqual(await loadCatalogItem(''), { item: null, detailsPending: false, error: null });
  assert.deepEqual(bodies, []);
});

test('loadCatalogItem keeps the stored item when the details cannot be fetched', async () => {
  const { client } = setup({ media_items: [{ id: 'item-2', kind: 'game', title: 'A Test Game', details_fetched_at: null }] });
  const bodies = stubCatalog(client, { data: null, error: { message: 'down' } });
  const found = await loadCatalogItem('item-2');
  assert.deepEqual({ id: found.item.id, detailsPending: found.detailsPending, error: found.error }, { id: 'item-2', detailsPending: true, error: null });
  assert.deepEqual(bodies, [['catalog-search', { detail: 'item-2' }]]);
});

test('loadMediaLibraryStats leaves out what is only planned', async () => {
  setup({ media_library: [
    { id: 'r1', status: 'finished', media_item_id: 'item-1' },
    { id: 'r2', status: 'planned', media_item_id: 'item-2' },
  ] });
  const { rows, error } = await loadMediaLibraryStats();
  assert.equal(error, null);
  assert.deepEqual(rows.map((row) => row.status), ['finished']);
});

test('loadAlsoAs asks for a book or a screen title, and for nothing it cannot name', async () => {
  const { client } = setup();
  const bodies = stubCatalog(client, { data: { links: [{ kind: 'book' }], failed: [] }, error: null });
  assert.deepEqual(await loadAlsoAs({ kind: 'book', id: 'item-1' }), { links: [{ kind: 'book' }], pending: false });
  assert.deepEqual(await loadAlsoAs({ kind: 'movie', tmdbId: 11 }), { links: [{ kind: 'book' }], pending: false });
  assert.deepEqual(bodies.map(([, body]) => body), [{ alsoAs: { kind: 'book', id: 'item-1', formats: true, kinds: ['game', 'anime', 'manga'] } }, { alsoAs: { kind: 'movie', tmdbId: 11, formats: true, kinds: ['game', 'anime', 'manga'] } }]);
  // An audiobook is asked for by its catalog id, the same way.
  await loadAlsoAs({ kind: 'audiobook', id: 'item-3' });
  assert.deepEqual(bodies.pop()[1], { alsoAs: { kind: 'book', id: 'item-3', formats: true, kinds: ['game', 'anime', 'manga'] } });
  // So is a game.
  await loadAlsoAs({ kind: 'game', id: 'item-2' });
  assert.deepEqual(bodies.pop()[1], { alsoAs: { kind: 'book', id: 'item-2', formats: true, kinds: ['game', 'anime', 'manga'] } });
  // And an anime or a manga.
  await loadAlsoAs({ kind: 'manga', id: 'item-4' });
  assert.deepEqual(bodies.pop()[1], { alsoAs: { kind: 'book', id: 'item-4', formats: true, kinds: ['game', 'anime', 'manga'] } });
  // No id, a kind with no links, or nothing at all: there is no link to look for.
  assert.deepEqual(await loadAlsoAs({ kind: 'book' }), { links: [], pending: false });
  assert.deepEqual(await loadAlsoAs({ kind: 'podcast', id: 'item-5' }), { links: [], pending: false });
  assert.deepEqual(await loadAlsoAs({ kind: 'tv', tmdbId: 0 }), { links: [], pending: false });
  assert.deepEqual(await loadAlsoAs(null), { links: [], pending: false });
  assert.equal(bodies.length, 2);
  stubCatalog(client, { data: null, error: { message: 'down' } });
  assert.deepEqual(await loadAlsoAs({ kind: 'book', id: 'item-1' }), { links: [], pending: true });
});

test('reportAlsoAsOpen counts one press with both formats, and nothing it cannot name', () => {
  setup();
  const opened = [];
  configure({ onAlsoAsOpen: (payload) => opened.push(payload) });
  reportAlsoAsOpen('movie', { kind: 'book', id: 'item-1', title: 'A title' });
  reportAlsoAsOpen(null, { kind: 'book' });
  reportAlsoAsOpen('book', null);
  assert.deepEqual(opened, [{ from_kind: 'movie', to_kind: 'book' }]);
  // Analytics that throws never stops the link from opening.
  configure({ onAlsoAsOpen: () => { throw new Error('offline'); } });
  assert.doesNotThrow(() => reportAlsoAsOpen('tv', { kind: 'audiobook' }));
  configure({ onAlsoAsOpen: undefined });
});

const ROW = { id: 'r1', media_item_id: 'item-1', status: 'in_progress', progress_unit: 'percent', progress_value: 10, rating: null, note: null };

test('an update sends only the fields that changed, plus updated_at', async () => {
  const { client, failures } = setup({ media_library: [{ ...ROW }] });
  assert.equal((await updateMediaItem(ROW, { progressValue: 55 })).ok, true);
  const row = client.__db.tables.media_library[0];
  assert.equal(row.progress_value, 55);
  assert.equal(row.status, 'in_progress');
  assert.ok(row.updated_at);
  assert.equal((await updateMediaItem(ROW, { rating: 4.5, note: '  ' })).ok, true);
  assert.equal(row.rating, 4.5);
  assert.equal(row.note, null); // a blank note clears it
  assert.equal(row.progress_value, 55);
  assert.equal((await updateMediaItem(ROW, { rating: null })).ok, true);
  assert.equal(row.rating, null);
  assert.equal(failures.length, 0);
});

test('an update refuses impossible values before anything is sent', async () => {
  const { client, failures } = setup({ media_library: [{ ...ROW }] });
  for (const change of [{ progressValue: 101 }, { progressValue: -1 }, { rating: 4.3 }, { rating: 0 }, { rating: 5.5 }, { note: 3 }, {}]) {
    assert.equal((await updateMediaItem(ROW, change)).ok, false, JSON.stringify(change));
  }
  assert.equal((await updateMediaItem({ ...ROW, progress_unit: 'hours' }, { progressValue: 250 })).ok, true); // hours are not capped
  assert.equal((await updateMediaItem({ id: 'gone', progress_unit: 'percent' }, { rating: 3 })).ok, false);
  assert.equal(client.__db.tables.media_library[0].progress_value, 250);
  assert.equal(failures.length, 8);
  assert.equal(failures[0].action, 'media_item_update');
  assert.equal(failures[0].error_kind, 'client_state');
});

test('removing an item deletes only that row, and a failed delete is reported', async () => {
  const { client, failures } = setup({ media_library: [{ ...ROW }, { ...ROW, id: 'r2', media_item_id: 'item-2' }] });
  assert.equal((await removeMediaItem('r1')).ok, true);
  assert.deepEqual(client.__db.tables.media_library.map((r) => r.id), ['r2']);
  assert.equal((await removeMediaItem('r1')).ok, true); // already gone is still gone
  client.failNext('media_library', 'delete', { code: '42501', message: 'permission denied' });
  assert.equal((await removeMediaItem('r2')).ok, false);
  assert.equal((await removeMediaItem('')).ok, false);
  assert.deepEqual(failures.map((f) => f.action), ['media_item_remove', 'media_item_remove']);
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
  // Insert: saveMediaItem, plus every key of bookImport.js's bookLibraryRow.
  for (const c of ['media_item_id', 'status', 'progress_unit', 'started_at', 'finished_at', 'rating', 'note']) {
    assert.ok(insertGrant.has(c), `insert grant is missing ${c}`);
  }
  // Update: saveMediaItem and updateMediaItem.
  for (const c of ['status', 'progress_unit', 'started_at', 'finished_at', 'updated_at', 'progress_value', 'rating', 'note']) {
    assert.ok(updateGrant.has(c), `update grant is missing ${c}`);
  }
  for (const grant of [insertGrant, updateGrant]) {
    for (const c of ['user_id', 'id', 'media_item_id'].filter(x => grant !== insertGrant || x !== 'media_item_id')) {
      assert.equal(grant.has(c), false, `${c} must not be client-writable`);
    }
  }
});

test('a change to a saved item fires one media_item_updated, and a first save fires none', async () => {
  const { client, saves, updates, failures } = setup();
  await saveMediaItem(BOOK, 'planned', { source: 'item_page' });
  assert.equal(saves.length, 1);
  assert.deepEqual(updates, []);

  await saveMediaItem(BOOK, 'in_progress', { source: 'item_page' });
  assert.equal(saves.length, 1);
  assert.deepEqual(updates, [{ change: 'status', kind: 'book', status: 'in_progress', source: 'item_page' }]);

  const row = client.__db.tables.media_library[0];
  await updateMediaItem(row, { progressValue: 40 }, { source: 'item_page' });
  await updateMediaItem(row, { rating: 4.5 }, { source: 'item_page' });
  await removeMediaItem(row.id, { source: 'item_page' });
  assert.deepEqual(updates.slice(1), [
    { change: 'progress', source: 'item_page' }, { change: 'rating', source: 'item_page' }, { change: 'removed', source: 'item_page' },
  ]);
  assert.equal(failures.length, 0);
});

test('a refused change fires action_failed and no media_item_updated', async () => {
  const { updates, failures } = setup();
  const result = await updateMediaItem({ id: 'row-1', progress_unit: 'percent' }, { progressValue: 140 });
  assert.equal(result.ok, false);
  assert.deepEqual(updates, []);
  assert.equal(failures.length, 1);
});

test('loadLibraryRow returns the saved row for one item, or null when it is not saved', async () => {
  setup({ media_library: [{ id: 'row-1', media_item_id: 'item-1', status: 'in_progress', progress_value: 20, progress_unit: 'percent', rating: null, note: null }] });
  const { row, error } = await loadLibraryRow('item-1');
  assert.equal(error, null);
  assert.deepEqual({ id: row.id, status: row.status, progress_value: row.progress_value }, { id: 'row-1', status: 'in_progress', progress_value: 20 });
  assert.deepEqual(await loadLibraryRow('item-2'), { row: null, error: null });
  assert.deepEqual(await loadLibraryRow(''), { row: null, error: null });
});

test('a note on an item not in the library saves it as planned with the note, in one insert and one event', async () => {
  const { client, saves, updates, failures } = setup();
  const result = await saveMediaItemNote(GAME, 'Lent by a friend.', { source: 'item_page' });
  assert.deepEqual({ ok: result.ok, created: result.created }, { ok: true, created: true });
  const rows = client.__db.tables.media_library;
  assert.equal(rows.length, 1);
  assert.deepEqual(
    { media_item_id: rows[0].media_item_id, status: rows[0].status, progress_unit: rows[0].progress_unit, note: rows[0].note },
    { media_item_id: 'item-2', status: 'planned', progress_unit: 'hours', note: 'Lent by a friend.' },
  );
  assert.equal('user_id' in rows[0], false, 'the owner is never sent');
  assert.deepEqual(saves, [{ kind: 'game', status: 'planned', source: 'item_page', via: 'note' }]);
  assert.deepEqual(updates, []);
  assert.equal(failures.length, 0);
});

test('a note on a saved item changes only its note and fires one media_item_updated', async () => {
  const { client, saves, updates } = setup();
  await saveMediaItem(BOOK, 'in_progress');
  const result = await saveMediaItemNote(BOOK, 'For the book club.');
  assert.deepEqual({ ok: result.ok, created: result.created }, { ok: true, created: false });
  const rows = client.__db.tables.media_library;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'in_progress', 'the status a person chose is kept');
  assert.equal(rows[0].note, 'For the book club.');
  assert.equal(saves.length, 1);
  assert.deepEqual(updates, [{ change: 'note', source: 'item_page' }]);
  // Clearing it is the same write with null.
  assert.equal((await saveMediaItemNote(BOOK, '   ')).ok, true);
  assert.equal(rows[0].note, null);
});

test('a blank note on an item not in the library writes nothing and is not a failure', async () => {
  const { client, saves, updates, failures } = setup();
  const result = await saveMediaItemNote(BOOK, '  ');
  assert.deepEqual({ ok: result.ok, created: result.created }, { ok: true, created: false });
  assert.equal(client.__db.tables.media_library.length, 0);
  assert.deepEqual([saves.length, updates.length, failures.length], [0, 0, 0]);
});

test('a note that loses a create race to another device updates the row instead', async () => {
  const { client, saves, updates, failures } = setup();
  const from = client.from.bind(client);
  let raced = false;
  client.from = (table) => {
    const query = from(table);
    const insert = query.insert?.bind(query);
    if (insert && !raced) {
      query.insert = (values) => {
        raced = true;
        // The other device's save lands first, then this insert hits the unique key.
        client.__db.tables.media_library.push({ id: 'row-other', media_item_id: values.media_item_id, status: 'finished', note: null });
        return insert(values);
      };
    }
    return query;
  };
  const result = await saveMediaItemNote(BOOK, 'Read it twice.');
  client.from = from;
  assert.deepEqual({ ok: result.ok, created: result.created }, { ok: true, created: false });
  const rows = client.__db.tables.media_library;
  assert.equal(rows.length, 1);
  assert.deepEqual({ status: rows[0].status, note: rows[0].note }, { status: 'finished', note: 'Read it twice.' });
  assert.equal(saves.length, 0);
  assert.deepEqual(updates, [{ change: 'note', source: 'item_page' }]);
  assert.equal(failures.length, 0);
});

test('a note with no catalog id or a non-text note is refused before anything is sent', async () => {
  const { client, failures } = setup();
  assert.equal((await saveMediaItemNote({ kind: 'book' }, 'x')).ok, false);
  assert.equal((await saveMediaItemNote(BOOK, /** @type {any} */ (42))).ok, false);
  assert.equal(client.__db.tables.media_library.length, 0);
  assert.deepEqual(failures.map(f => f.action), ['media_item_update', 'media_item_update']);
});
