import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { forceCatalogSwitch } from '../support/catalogSwitch.js';

// What books and games do while MEDIA_CATALOG_ENABLED is off: nothing. Every
// loader stays idle, asks no function and reads no table, and an import cannot
// be queued. The switch is forced off here, so these hold whichever way
// features.js points, and they keep guarding the off state after switch-on
// (it is what "switching it off again" relies on). The switched-on behaviour
// is in mediaLibrary.test.js and bookImport.test.js.
forceCatalogSwitch(false);
const { configure } = await import('../../config.js');
const {
  searchCatalog, lookupCatalogIsbns, loadCatalogItem, loadAlsoAs, loadMediaLibraryStats, loadLibraryRow,
} = await import('../../mediaLibrary.js');
const { importBookExport } = await import('../../bookImport.js');
const { startFileImport } = await import('../../importJobs.js');
const { createImportRetry } = await import('../../importRetry.js');
const { LIBRARY_TABS, MY_LISTS_TABS, libraryTabs } = await import('../../navigation.js');
const { createInMemorySupabase } = await import('../support/inMemorySupabase.js');

function setup(tables = {}) {
  const client = createInMemorySupabase({
    tables: { media_library: [], ...tables },
    unique: { media_library: ['user_id', 'media_item_id'] },
  });
  configure({ supabaseClient: client });
  return { client };
}

test('the switch is off on main', () => {
  // The one line to change, with features.js, in the pull request that
  // switches books and games on. Read from the file: the import above is forced.
  const source = readFileSync(new URL('../../features.js', import.meta.url), 'utf8');
  assert.match(source, /export const MEDIA_CATALOG_ENABLED = false;/);
});

test('while the switch is off, neither app offers the Books and games view', () => {
  assert.deepEqual(LIBRARY_TABS, libraryTabs({ mediaCatalog: false }));
  assert.deepEqual(LIBRARY_TABS.map(tab => tab.id), ['lists', 'history']);
  assert.equal(MY_LISTS_TABS.some(tab => tab.id === 'media'), false);
});

test('searchCatalog does nothing while the catalog switch is off', async () => {
  const { client } = setup();
  let asked = 0;
  client.functions = { invoke: async () => { asked += 1; return { data: { results: [{ id: 'item-1' }] }, error: null }; } };
  assert.deepEqual(await searchCatalog('anything'), { results: [], failed: [] });
  assert.equal(asked, 0);
});

test('lookupCatalogIsbns does nothing while the catalog switch is off', async () => {
  setup();
  assert.deepEqual(await lookupCatalogIsbns(['9780000000002']), { results: [], matches: {}, failed: [] });
});

test('loadCatalogItem reads nothing while the catalog switch is off', async () => {
  setup({ media_items: [{ id: 'item-1', kind: 'book', title: 'A Test Book' }] });
  assert.deepEqual(await loadCatalogItem('item-1'), { item: null, detailsPending: false, error: null });
});

test('loadMediaLibraryStats reads nothing while the catalog switch is off', async () => {
  setup({ media_library: [{ id: 'r1', status: 'finished', media_item_id: 'item-1' }] });
  assert.deepEqual(await loadMediaLibraryStats(), { rows: [], error: null });
});

test('loadAlsoAs asks for nothing while the catalog switch is off', async () => {
  const { client } = setup();
  let asked = 0;
  client.functions = { invoke: async () => { asked += 1; return { data: { links: [{ kind: 'book' }] }, error: null }; } };
  assert.deepEqual(await loadAlsoAs({ kind: 'book', id: 'item-1' }), { links: [], pending: false });
  assert.deepEqual(await loadAlsoAs({ kind: 'movie', tmdbId: 11 }), { links: [], pending: false });
  assert.equal(asked, 0);
});

test('loadLibraryRow stays idle while the catalog switch is off', async () => {
  setup({ media_library: [{ id: 'row-1', media_item_id: 'item-1', status: 'in_progress', progress_value: 20, progress_unit: 'percent', rating: null, note: null }] });
  assert.deepEqual(await loadLibraryRow('item-1'), { row: null, error: null });
  assert.deepEqual(await loadLibraryRow(''), { row: null, error: null });
});

// An invented book and a placeholder ISBN: nothing here names a real title.
const CSV = [
  'Title,Author,ISBN,ISBN13,My Rating,Date Read,Exclusive Shelf,My Review,Private Notes',
  'A Test Book,Ada Example,,"=""9780000000002""",4,2024/03/09,read,,',
].join('\n');

test('while the catalog switch is off, an import matches nothing and writes nothing', async () => {
  const { client } = setup();
  const retry = createImportRetry({ sleep: async () => {}, jitter: (ms) => ms });
  const out = await importBookExport(CSV, { retry, pause: async () => {} });
  assert.equal(out.inserted, 0);
  assert.equal(client.__db.tables.media_library.length, 0);
});

test('a books import cannot be queued while the catalog switch is off', async () => {
  const { client } = setup();
  const { job, error } = await startFileImport({
    userId: 'user-a', source: 'goodreads', files: [{ name: 'goodreads_library_export.csv', body: new Uint8Array([1]) }],
  });
  assert.equal(job, null);
  assert.ok(error);
  assert.equal(client.__db.tables.import_jobs, undefined);
});
