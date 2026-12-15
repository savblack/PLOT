import assert from 'node:assert/strict';
import test from 'node:test';

import { forceCatalogSwitch } from '../support/catalogSwitch.js';

// Books and games are switched off on main (MEDIA_CATALOG_ENABLED). These tests
// describe the switched-on behaviour, so they force the switch on before core
// loads. The switched-off behaviour is pinned in catalogSwitchedOff.test.js.
forceCatalogSwitch(true);
const { configure } = await import('../../config.js');
const {
  resolveBookEntries: resolveWithPauses, writeBookEntries, importBookExport: importWithPauses, bookLibraryRow,
  readSavedBooks,
} = await import('../../bookImport.js');
const { startFileImport } = await import('../../importJobs.js');
const { createImportRetry } = await import('../../importRetry.js');
const { createInMemorySupabase } = await import('../support/inMemorySupabase.js');

// Invented books, placeholder ISBNs and inline ids: nothing here names a real title.
const entry = (over = {}) => ({
  title: 'A Test Book', author: 'Ada Example', isbns: [], status: 'planned', rating: null, note: null,
  startedAt: null, finishedAt: null, ...over,
});
const item = (id, title = 'A Test Book', author = 'Ada Example') => ({
  id, kind: 'book', title, creators: [{ name: author, role: 'author' }],
});
const noSearch = async () => ({ results: [], failed: [] });
const noPause = async () => {};
const resolveBookEntries = (entries, options) => resolveWithPauses(entries, { pause: noPause, ...options });
const importBookExport = (text, options) => importWithPauses(text, { pause: noPause, ...options });
const retry = () => createImportRetry({ sleep: async () => {}, jitter: (ms) => ms });

function setup(tables = {}) {
  const imports = [];
  const client = createInMemorySupabase({
    tables: { media_library: [], ...tables },
    unique: { media_library: ['media_item_id'] },
  });
  configure({ supabaseClient: client, onImport: (payload) => imports.push(payload) });
  return { client, imports };
}

test('ISBNs are looked up twenty at a time and each entry gets its own book', async () => {
  const entries = Array.from({ length: 25 }, (_, i) => entry({ title: `Book ${i}`, isbns: [`isbn-${i}`] }));
  const batches = [];
  const lookup = async (isbns) => {
    batches.push(isbns.length);
    return {
      results: isbns.map((isbn) => item(`item-${isbn}`)),
      matches: Object.fromEntries(isbns.map((isbn) => [isbn, `item-${isbn}`])),
      failed: [],
    };
  };
  const out = await resolveBookEntries(entries, { lookup, search: noSearch });
  assert.deepEqual(batches, [20, 5]);
  assert.equal(out.resolved.length, 25);
  assert.equal(out.resolved[24].item.id, 'item-isbn-24');
  assert.deepEqual([out.unmatched.length, out.notTried.length, out.rateLimited], [0, 0, false]);
});

test('an entry with no ISBN match falls back to a title and author search', async () => {
  const terms = [];
  const search = async (term, options) => {
    terms.push([term, options]);
    return { results: term.startsWith('Known') ? [item('item-k', 'Known Book', 'Ada Example')] : [], failed: [] };
  };
  const lookup = async () => ({ results: [], matches: {}, failed: [] });
  const out = await resolveBookEntries([
    entry({ title: 'Known Book (A Series, #2)', isbns: ['9780000000002'] }),
    entry({ title: 'Missing Book' }),
  ], { lookup, search });
  assert.deepEqual(terms[0], ['Known Book Ada Example', { kinds: ['book'] }]);
  assert.equal(out.resolved.length, 1);
  assert.equal(out.resolved[0].item.id, 'item-k');
  assert.deepEqual(out.unmatched.map((e) => e.title), ['Missing Book']);
});

test('a failed lookup or a spent allowance leaves entries untried, never "no such book"', async () => {
  const failing = async () => ({ results: [], matches: {}, failed: ['book'] });
  let searches = 0;
  const search = async () => { searches += 1; return { results: [], failed: [] }; };
  const failed = await resolveBookEntries([entry({ isbns: ['9780000000002'] })], { lookup: failing, search });
  assert.deepEqual([failed.unmatched.length, failed.notTried.length, searches], [0, 1, 0]);

  const limited = async () => ({ results: [], matches: {}, failed: [], rateLimited: true });
  const out = await resolveBookEntries([entry({ isbns: ['9780000000002'] }), entry({ title: 'No Isbn' })], { lookup: limited, search });
  assert.deepEqual([out.unmatched.length, out.notTried.length, out.rateLimited, searches], [0, 2, true, 0]);

  const searchLimited = async () => ({ results: [], failed: [], rateLimited: true });
  const late = await resolveBookEntries([entry(), entry({ title: 'Two' })], { lookup: failing, search: searchLimited });
  assert.deepEqual([late.notTried.length, late.rateLimited], [2, true]);
});

test('lookups are spaced out: a pause before every request but the first', async () => {
  let pauses = 0;
  const lookup = async () => ({ results: [], matches: {}, failed: [] });
  await resolveBookEntries(
    [entry({ isbns: ['9780000000002'] }), entry({ title: 'Two' }), entry({ title: 'Three' })],
    { lookup, search: noSearch, pause: async () => { pauses += 1; } },
  );
  assert.equal(pauses, 3); // one ISBN lookup, then three title searches
});

test('books already in the library are skipped before any lookup', async () => {
  let requests = 0;
  const lookup = async () => { requests += 1; return { results: [], matches: {}, failed: [] }; };
  const search = async () => { requests += 1; return { results: [], failed: [] }; };
  const saved = [
    { id: 'item-1', kind: 'book', title: 'Saved By Isbn', creators: [], external_ids: { isbn13: ['9780000000002'] } },
    { id: 'item-2', kind: 'book', title: 'Saved By Title', creators: [{ name: 'Ada Example', role: 'author' }], external_ids: {} },
  ];
  const out = await resolveBookEntries([
    entry({ title: 'Another Edition', isbns: ['9780000000002'] }),
    entry({ title: 'Saved by Title (A Series, #1)' }),
    entry({ title: 'Saved By Title', author: 'Someone Else' }),
  ], { lookup, search, saved });
  assert.equal(out.alreadySaved.length, 2);
  assert.deepEqual(out.unmatched.map((e) => e.author), ['Someone Else']);
  assert.equal(requests, 1);
});

test('a library row carries only what an insert may send, with dates at noon UTC', () => {
  const row = bookLibraryRow({
    entry: entry({ status: 'finished', rating: 4.5, note: 'n', startedAt: '2024-03-01', finishedAt: '2024-03-09' }),
    item: item('item-1'),
  });
  assert.deepEqual(row, {
    media_item_id: 'item-1', status: 'finished', progress_unit: 'percent', rating: 4.5, note: 'n',
    started_at: '2024-03-01T12:00:00.000Z', finished_at: '2024-03-09T12:00:00.000Z',
  });
});

test('writing skips books already saved and leaves them untouched', async () => {
  const { client } = setup({ media_library: [{ id: 'r1', media_item_id: 'item-1', status: 'finished', rating: 5 }] });
  const out = await writeBookEntries([
    { entry: entry({ rating: 1 }), item: item('item-1') },
    { entry: entry(), item: item('item-2') },
    { entry: entry({ status: 'finished' }), item: item('item-2') }, // a second edition of the same work
  ], { retry: retry() });
  assert.deepEqual(out, { inserted: 1, duplicates: 2, failed: 0 });
  const rows = client.__db.tables.media_library;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].rating, 5);
  assert.equal(rows[1].status, 'planned'); // the first entry for a book is the one kept
  assert.equal('user_id' in rows[1], false);
});

test('a write the database refuses is counted with its reason', async () => {
  const { client } = setup();
  client.failNext('media_library', 'insert', { code: '42501', message: 'permission denied' });
  const out = await writeBookEntries([{ entry: entry(), item: item('item-1') }], { retry: retry() });
  assert.equal(out.inserted, 0);
  assert.equal(out.failed, 1);
  assert.equal(out.failures[0].error_code, '42501');
});

const CSV = [
  'Title,Author,ISBN,ISBN13,My Rating,Date Read,Exclusive Shelf,My Review,Private Notes',
  'A Test Book,Ada Example,,"=""9780000000002""",4,2024/03/09,read,,',
  'Missing Book,Ben Sample,,,0,,to-read,,',
].join('\n');
const lookupOne = async (isbns) => ({
  results: [item('item-1')], matches: Object.fromEntries(isbns.map((i) => [i, 'item-1'])), failed: [],
});

test('a whole import: started, then completed with what was saved', async () => {
  const { client, imports } = setup();
  const out = await importBookExport(CSV, { lookup: lookupOne, search: noSearch, retry: retry(), now: () => 5 });
  assert.equal(out.ok, true);
  assert.deepEqual(
    [out.source, out.total, out.inserted, out.duplicates, out.failed, out.unmatched.length, out.notTried.length],
    ['goodreads', 2, 1, 0, 0, 1, 0],
  );
  assert.equal(client.__db.tables.media_library[0].finished_at, '2024-03-09T12:00:00.000Z');
  assert.deepEqual(imports.map((i) => i.stage), ['started', 'completed']);
  assert.deepEqual(
    { source: imports[1].source, count: imports[1].count, failed_count: imports[1].failed_count },
    { source: 'goodreads', count: 1, failed_count: 0 },
  );
});

test('importing the same file again finds everything already saved and asks for nothing', async () => {
  const { client, imports } = setup({
    media_library: [{ id: 'r1', media_item_id: 'item-1', media_items: { ...item('item-1'), external_ids: { isbn13: ['9780000000002'] } } }],
  });
  let requests = 0;
  const lookup = async () => { requests += 1; return { results: [], matches: {}, failed: [] }; };
  const out = await importBookExport(CSV.split('\n').slice(0, 2).join('\n'), { lookup, search: noSearch, retry: retry() });
  assert.deepEqual([out.ok, out.inserted, out.duplicates, requests], [true, 0, 1, 0]);
  assert.equal(client.__db.tables.media_library.length, 1);
  assert.equal(imports.at(-1).stage, 'completed');
});

test('an unreadable file, an empty export and failed lookups each stop with a reason', async () => {
  const { client, imports } = setup();
  assert.equal((await importBookExport('Name,Year\nX,2020')).reason, 'unreadable_file');
  assert.equal((await importBookExport('Title,Exclusive Shelf\n')).reason, 'empty_file');
  const down = async () => ({ results: [], matches: {}, failed: ['book'] });
  const out = await importBookExport(CSV, { lookup: down, search: async () => ({ results: [], failed: ['book'] }) });
  assert.deepEqual([out.ok, out.reason, out.notTried.length], [false, 'match_failed', 2]);
  assert.equal(client.__db.tables.media_library.length, 0);
  assert.deepEqual(imports.map((i) => i.stage), ['failed', 'failed', 'started', 'failed']);
});

test('an import that cannot reach the catalog writes nothing', async () => {
  const { client } = setup();
  client.functions = { invoke: async () => ({ data: null, error: { message: 'down' } }) };
  const out = await importBookExport(CSV, { retry: retry() });
  assert.equal(out.inserted, 0);
  assert.equal(client.__db.tables.media_library.length, 0);
});

/* The import-worker is the service role: no session, and row-level security
 * does not apply to it. These are the three places that matters. */
function setupWorker(tables = {}) {
  const client = createInMemorySupabase({
    tables: { media_library: [], ...tables },
    unique: { media_library: ['user_id', 'media_item_id'] },
  });
  configure({ supabaseClient: client, importActsForUser: true });
  return client;
}

test('the worker names the owner on every row it writes', async () => {
  const client = setupWorker();
  const out = await writeBookEntries([{ entry: entry(), item: item('item-1') }], { userId: 'user-a', retry: retry() });
  assert.deepEqual(out, { inserted: 1, duplicates: 0, failed: 0 });
  assert.equal(client.__db.tables.media_library[0].user_id, 'user-a');
  configure({ importActsForUser: false });
});

test('the worker writes nothing when it has no account to write for', async () => {
  const client = setupWorker();
  const out = await writeBookEntries([{ entry: entry(), item: item('item-1') }], { retry: retry() });
  assert.equal(out.inserted, 0);
  assert.equal(out.failed, 1);
  assert.equal(client.__db.tables.media_library.length, 0);
  configure({ importActsForUser: false });
});

test('the worker reads only the named account\'s library, and nobody\'s without one', async () => {
  setupWorker({
    media_library: [
      { id: 'r1', user_id: 'user-a', media_item_id: 'item-1', media_items: item('item-1', 'Mine') },
      { id: 'r2', user_id: 'user-b', media_item_id: 'item-2', media_items: item('item-2', 'Theirs') },
    ],
  });
  assert.deepEqual((await readSavedBooks('user-a')).map((b) => b.title), ['Mine']);
  assert.deepEqual(await readSavedBooks(), []);
  configure({ importActsForUser: false });
});

test('in the apps an owner is never sent, even if one is passed', async () => {
  const { client } = setup();
  await writeBookEntries([{ entry: entry(), item: item('item-1') }], { userId: 'user-a', retry: retry() });
  assert.equal('user_id' in client.__db.tables.media_library[0], false);
});

test('a books import uploads its file and is queued', async () => {
  const { client } = setup();
  const uploads = [];
  const calls = [];
  client.storage = { from: () => ({
    upload: async (path) => { uploads.push(path); return { error: null }; },
    remove: async () => ({ error: null }),
  }) };
  client.rpc = async (name, args) => { calls.push([name, args.p_source, args.p_files]); return { data: { id: args.p_job }, error: null }; };
  client.functions = { invoke: async () => ({ data: null, error: null }) };
  const { job, error } = await startFileImport({
    userId: 'user-a', source: 'goodreads', files: [{ name: 'goodreads_library_export.csv', body: new Uint8Array([1]) }],
  });
  assert.equal(error, null);
  assert.ok(job?.id);
  assert.equal(uploads.length, 1);
  assert.match(uploads[0], /^user-a\/.+\/goodreads_library_export\.csv$/);
  assert.deepEqual(calls, [['enqueue_file_import_job', 'goodreads', uploads]]);
});
