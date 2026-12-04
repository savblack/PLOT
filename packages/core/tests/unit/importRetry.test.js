import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { configure } from '../../config.js';
import { identifyImportEntries } from '../../importEvents.js';
import { writeImportDocument, writeImportRows, writeImportSelection, reportImportOutcome, IMPORT_FAILURE_REASONS } from '../../importPipeline.js';
import { writeImportedList } from '../../importLists.js';
import { writeImportedAnnotations } from '../../importAnnotations.js';
import { settleBackgroundWrite, BACKGROUND_WRITE_RETRIES } from '../../importBackground.js';
import {
  createImportRetry, describeImportFailure, importFailuresRetryable, mainImportFailure, mergeImportFailures, runImportWrite,
} from '../../importRetry.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';
import captured from '../fixtures/imports/imdb-movie-match.json' with { type: 'json' };

/* A failed save batch used to cost the import 50 rows and say nothing about
 * why. These cover the automatic retry (what is tried again, what is not, and
 * that nothing is saved twice) and the reason that now travels with the count. */

// Catalogue identities come from captured TMDB responses, never invented.
const verifiedMatches = JSON.parse(readFileSync(new URL('../support/tmdbImportMatches.json', import.meta.url), 'utf8')).results;
const movie = captured.movie;

/** A retry allowance that records its waits instead of sleeping. */
function recordedRetry(overrides = {}) {
  const waits = [];
  return { waits, retry: createImportRetry({ sleep: async ms => { waits.push(ms); }, jitter: ms => ms, ...overrides }) };
}

/** What supabase-js returns when the request got no response at all. */
const noResponse = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 });
const refused = () => ({ data: null, error: { message: 'permission denied', code: '42501' }, status: 403 });
const unavailable = () => ({ data: null, error: { message: 'upstream unavailable' }, status: 503 });

/** Sixty separate watches of one captured title: two batches. */
const sixtyWatches = () => identifyImportEntries(Array.from({ length: 60 }, () => ({
  status: 'matched', tmdbId: verifiedMatches[0].id, mediaType: 'movie', tmdbTitle: verifiedMatches[0].title, date: null,
})), 'letterboxd', 'sixty source records');

/** import_watch_events as the database runs it: one row per source_key. */
function eventStore(fail) {
  const saved = [];
  const calls = [];
  const rpc = async (name, { p_records }) => {
    calls.push(name);
    const failure = await fail?.(calls.length, () => save(p_records));
    if (failure) return failure;
    return { data: save(p_records), error: null, status: 200 };
  };
  function save(records) {
    let inserted = 0;
    for (const { event } of records) {
      if (!saved.includes(event.source_key)) { saved.push(event.source_key); inserted++; }
    }
    return { inserted, duplicates: records.length - inserted };
  }
  return { saved, calls, rpc };
}

test('a batch that fails on a passing error is tried again and its rows are saved once', async () => {
  const store = eventStore(call => (call === 1 ? noResponse() : null));
  const { retry, waits } = recordedRetry();
  configure({ importEventsEnabled: true, supabaseClient: { rpc: store.rpc } });
  try {
    const outcome = await writeImportSelection({ userId: 'u1', resolved: sixtyWatches(), summaryRows: [] }, { retry });
    // The same shape a write with no trouble has always had.
    assert.deepEqual(outcome, { inserted: 60, failed: 0, duplicates: 0 });
    assert.equal(store.calls.length, 3);
    assert.deepEqual(waits, [400]);
    assert.equal(new Set(store.saved).size, 60);
    assert.equal(store.saved.length, 60);
  } finally { configure({ importEventsEnabled: false }); }
});

test('a response lost after the save is retried without writing any watch twice', async () => {
  // The batch commits, then the connection drops. The retry finds every
  // source_key already there, so the rows are duplicates, not second copies.
  const store = eventStore((call, save) => { if (call === 1) { save(); throw new TypeError('Failed to fetch'); } return null; });
  const { retry } = recordedRetry();
  configure({ importEventsEnabled: true, supabaseClient: { rpc: (name, args) => store.rpc(name, args) } });
  try {
    const outcome = await writeImportSelection({ userId: 'u1', resolved: sixtyWatches(), summaryRows: [] }, { retry });
    assert.deepEqual(outcome, { inserted: 10, failed: 0, duplicates: 50 });
    assert.equal(store.saved.length, 60);
    assert.equal(new Set(store.saved).size, 60);
  } finally { configure({ importEventsEnabled: false }); }
});

test('a refusal is not retried, and the result says why the rows were left', async () => {
  const store = eventStore(call => (call === 1 ? refused() : null));
  const { retry, waits } = recordedRetry();
  configure({ importEventsEnabled: true, supabaseClient: { rpc: store.rpc } });
  try {
    const outcome = await writeImportSelection({ userId: 'u1', resolved: sixtyWatches(), summaryRows: [] }, { retry });
    assert.deepEqual(outcome, { inserted: 10, failed: 50, duplicates: 0,
      failures: [{ error_kind: 'permission', error_code: '42501', http_status: 403, transient: false, count: 50 }] });
    assert.equal(store.calls.length, 2);
    assert.deepEqual(waits, []);
    assert.equal(importFailuresRetryable(outcome), false);
  } finally { configure({ importEventsEnabled: false }); }
});

test('when the retries run out the batch is counted failed once, with its reason', async () => {
  const store = eventStore(call => (call <= 3 ? unavailable() : null));
  const { retry, waits } = recordedRetry();
  configure({ importEventsEnabled: true, supabaseClient: { rpc: store.rpc } });
  try {
    const resolved = sixtyWatches();
    const first = await writeImportSelection({ userId: 'u1', resolved, summaryRows: [] }, { retry });
    assert.deepEqual(first, { inserted: 10, failed: 50, duplicates: 0,
      failures: [{ error_kind: 'server', http_status: 503, transient: true, count: 50 }] });
    // Three attempts at the first batch, one at the second.
    assert.equal(store.calls.length, 4);
    assert.deepEqual(waits, [400, 1200]);
    assert.equal(importFailuresRetryable(first), true);
    // The person's own retry (or the worker's) carries on from there, as before.
    const second = await writeImportSelection({ userId: 'u1', resolved, summaryRows: [] }, { retry: recordedRetry().retry });
    assert.deepEqual(second, { inserted: 50, failed: 0, duplicates: 10 });
    assert.equal(store.saved.length, 60);
    assert.equal(new Set(store.saved).size, 60);
  } finally { configure({ importEventsEnabled: false }); }
});

test('an outage cannot stall an import: once the waiting budget is spent each batch gets one attempt', async () => {
  const store = eventStore(() => unavailable());
  const { retry, waits } = recordedRetry({ budgetMs: 2000 });
  const resolved = identifyImportEntries(Array.from({ length: 160 }, () => ({
    status: 'matched', tmdbId: verifiedMatches[0].id, mediaType: 'movie', tmdbTitle: verifiedMatches[0].title, date: null,
  })), 'letterboxd', 'four batches');
  configure({ importEventsEnabled: true, supabaseClient: { rpc: store.rpc } });
  try {
    const outcome = await writeImportSelection({ userId: 'u1', resolved, summaryRows: [] }, { retry });
    assert.equal(outcome.failed, 160);
    assert.equal(outcome.inserted, 0);
    // Batch one waits 400 + 1200; batch two can afford 400; the rest none.
    assert.deepEqual(waits, [400, 1200, 400]);
    assert.equal(store.calls.length, 3 + 2 + 1 + 1);
    assert.deepEqual(outcome.failures, [{ error_kind: 'server', http_status: 503, transient: true, count: 160 }]);
  } finally { configure({ importEventsEnabled: false }); }
});

test('the title-summary writer retries a passing failure and leaves existing rows alone', async () => {
  const existing = { id: 'kept', user_id: 'u1', tmdb_id: verifiedMatches[0].id, media_type: 'movie', rating: 9 };
  const client = createInMemorySupabase({ tables: { history: [existing] }, unique: { history: ['user_id', 'tmdb_id', 'media_type'] } });
  configure({ importEventsEnabled: false, supabaseClient: client });
  const rows = verifiedMatches.map(match => ({ user_id: 'u1', tmdb_id: match.id, media_type: 'movie', title: match.title }));
  client.failNext('history', 'upsert', { message: 'TypeError: Failed to fetch' });
  const { retry, waits } = recordedRetry();

  const outcome = await writeImportRows(rows, { retry });

  assert.deepEqual(outcome, { inserted: rows.length - 1, failed: 0, duplicates: 1 });
  assert.deepEqual(waits, [400]);
  assert.equal(client.__db.tables.history.length, rows.length);
  assert.equal(client.__db.tables.history.find(row => row.id === 'kept').rating, 9);

  // A refusal is counted, not retried.
  client.failNext('history', 'upsert', { message: 'new row violates check constraint', code: '23514' });
  const refusedOutcome = await writeImportRows(rows, { retry });
  assert.deepEqual(refusedOutcome, { inserted: 0, failed: rows.length, duplicates: 0,
    failures: [{ error_kind: 'constraint', error_code: '23514', transient: false, count: rows.length }] });
  assert.deepEqual(waits, [400]);
});

test('the list writer retries a rate limit, and never retries the free allowance or a switched-off importer', async () => {
  const destination = { key: 'saved:list', kind: 'custom', name: 'Saved list' };
  const entries = identifyImportEntries(Array.from({ length: 3 }, (_, i) => ({ title: movie.title, destination, eventId: String(i),
    status: 'matched', tmdbId: movie.id, tmdbTitle: movie.title, mediaType: 'movie' })), 'letterboxd', 'synthetic list');
  let calls = 0;
  const members = new Set();
  configure({ importEventsEnabled: true, supabaseClient: { rpc: async (_name, args) => {
    if (++calls === 1) return { data: null, error: { message: 'Too many requests' }, status: 429 };
    let inserted = 0;
    for (const record of args.p_records) if (!members.has(record.source_key)) { members.add(record.source_key); inserted++; }
    return { data: { inserted, duplicates: args.p_records.length - inserted }, error: null, status: 200 };
  } } });
  try {
    const first = recordedRetry();
    assert.deepEqual(await writeImportedList({ userId: 'owner', resolved: entries, retry: first.retry }),
      { inserted: 3, duplicates: 0, failed: 0, notImported: '' });
    assert.equal(calls, 2);
    assert.deepEqual(first.waits, [400]);
    assert.equal(members.size, 3);

    calls = 0;
    configure({ supabaseClient: { rpc: async () => { calls++; return { data: { inserted: 0, duplicates: 0, not_imported: 'free_list_limit' }, error: null, status: 200 }; } } });
    const capped = recordedRetry();
    const limit = await writeImportedList({ userId: 'owner', resolved: entries, retry: capped.retry });
    assert.deepEqual(limit, { inserted: 0, duplicates: 0, failed: 3, notImported: 'free_list_limit' });
    assert.equal(calls, 1);
    assert.deepEqual(capped.waits, []);

    configure({ importEventsEnabled: false, supabaseClient: { rpc() { assert.fail('No write while the importer is off'); } } });
    const off = await writeImportedList({ userId: 'owner', resolved: entries, retry: capped.retry });
    assert.deepEqual(off, { inserted: 0, duplicates: 0, failed: 3, notImported: 'not_available',
      failures: [{ error_kind: 'client_state', transient: false, count: 3 }] });
    assert.equal(importFailuresRetryable(off), false);
  } finally { configure({ importEventsEnabled: false }); }
});

test('the annotation writer retries a timeout and saves each annotation once', async () => {
  const rows = identifyImportEntries(Array.from({ length: 51 }, (_, i) => ({ status: 'matched', tmdbId: movie.id, mediaType: 'movie',
    annotationScope: 'movie', eventId: i, annotation: { kind: 'rating', rating: 8, ratedAt: null } })), 'trakt', 'synthetic annotations');
  const saved = new Set();
  let calls = 0;
  configure({ importAnnotationsEnabled: true, supabaseClient: { rpc: async (_name, args) => {
    if (++calls === 2) return { data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' }, status: 500 };
    let inserted = 0;
    for (const record of args.p_records) if (!saved.has(record.source_key)) { saved.add(record.source_key); inserted++; }
    return { data: { inserted, duplicates: args.p_records.length - inserted }, error: null, status: 200 };
  } } });
  try {
    const { retry, waits } = recordedRetry();
    assert.deepEqual(await writeImportedAnnotations({ userId: 'owner', resolved: rows, retry }), { inserted: 51, duplicates: 0, failed: 0 });
    assert.equal(calls, 3);
    assert.deepEqual(waits, [400]);
    assert.equal(saved.size, 51);
  } finally { configure({ importAnnotationsEnabled: false }); }
});

test('one import shares one waiting budget across its watches and its annotations, and reports both reasons', async () => {
  const common = { status: 'matched', tmdbId: movie.id, mediaType: 'movie', tmdbTitle: movie.title };
  const rows = identifyImportEntries([
    { ...common, eventId: 'watch', date: null },
    { ...common, eventId: 'rating', annotationScope: 'movie', annotation: { kind: 'rating', rating: 8, ratedAt: null } },
  ], 'trakt', 'synthetic mixed document');
  const names = [];
  configure({ importEventsEnabled: true, importAnnotationsEnabled: true, supabaseClient: {
    rpc: async (name) => { names.push(name); return name === 'import_watch_events' ? unavailable() : refused(); },
    from() { assert.fail('No direct title-level writes'); },
  } });
  try {
    const { retry, waits } = recordedRetry({ budgetMs: 400 });
    const outcome = await writeImportDocument({ userId: 'owner', resolved: rows, summaryRows: [] }, { retry });
    assert.equal(outcome.failed, 2);
    assert.deepEqual(waits, [400]);
    assert.deepEqual(names, ['import_watch_events', 'import_watch_events', 'import_saved_annotations']);
    assert.deepEqual(outcome.failures, [
      { error_kind: 'server', http_status: 503, transient: true, count: 1 },
      { error_kind: 'permission', error_code: '42501', http_status: 403, transient: false, count: 1 },
    ]);
  } finally { configure({ importEventsEnabled: false, importAnnotationsEnabled: false }); }
});

test('only failures known to pass are retried', () => {
  const transient = (error, status) => describeImportFailure(error, status).transient;
  // No response, in each runtime's wording. Deno's is only recognisable by status 0.
  assert.equal(transient({ message: 'TypeError: Failed to fetch', code: '' }, 0), true);
  assert.equal(transient({ message: 'TypeError: Network request failed', code: '' }, 0), true);
  assert.deepEqual(describeImportFailure({ message: 'TypeError: error sending request for url', code: '' }, 0), { error_kind: 'network', transient: true });
  assert.equal(transient(new TypeError('Load failed')), true);
  // Timeouts, gateway errors and throttling.
  assert.deepEqual(describeImportFailure({ message: 'timeout', code: '57014' }, 500), { error_kind: 'timeout', error_code: '57014', http_status: 500, transient: true });
  assert.deepEqual(describeImportFailure({ message: 'Bad gateway' }, 502), { error_kind: 'server', http_status: 502, transient: true });
  assert.equal(transient({ message: 'could not serialize access', code: '40001' }, 500), true);
  assert.equal(transient({ message: 'no connection to the database', code: 'PGRST000' }, 503), true);
  assert.deepEqual(describeImportFailure({ message: 'Too many requests' }, 429), { error_kind: 'unknown', http_status: 429, transient: true });
  assert.equal(transient({ message: 'Request timeout' }, 408), true);
  // Refusals: the same request would be refused again.
  assert.equal(transient({ message: 'Expected at most 50 records', code: 'P0001' }, 400), false);
  assert.equal(transient({ message: 'Authentication required', code: '42501' }, 403), false);
  assert.equal(transient({ message: 'JWT expired', code: 'PGRST301' }, 401), false);
  assert.equal(transient({ message: 'duplicate key', code: '23505' }, 409), false);
  assert.equal(transient({ message: 'invalid input syntax', code: '22P02' }, 400), false);
  assert.equal(transient({ message: 'function does not exist', code: '42883' }, 404), false);
  // Neither an error nor data, and anything this cannot place.
  assert.deepEqual(describeImportFailure(null), { error_kind: 'no_data', transient: false });
  assert.equal(transient({ message: 'offline' }), false);
  assert.equal(transient(new Error('connection interrupted')), false);
  // The message never leaves: Postgres puts row values in it.
  assert.equal(JSON.stringify(describeImportFailure({ message: 'Key (user_id)=(secret) exists', code: '23505' }, 409)).includes('secret'), false);
});

test('runImportWrite stops at the first success and gives up after the listed delays', async () => {
  const { retry, waits } = recordedRetry();
  let calls = 0;
  const ok = await runImportWrite(async () => (++calls < 3 ? unavailable() : { data: { inserted: 1 }, error: null }), retry);
  assert.deepEqual(ok, { data: { inserted: 1 }, failure: null });
  assert.equal(calls, 3);
  calls = 0;
  const gaveUp = await runImportWrite(async () => { calls++; return unavailable(); }, recordedRetry().retry);
  assert.equal(calls, 3);
  assert.equal(gaveUp.data, null);
  assert.equal(gaveUp.failure.error_kind, 'server');
  assert.deepEqual(waits, [400, 1200]);
});

test('the import event carries the reason behind the most unsaved rows', () => {
  const events = [];
  // A completed import also flags the Brevo contact; give that call a client.
  configure({ onImport: payload => events.push(payload), supabaseClient: { rpc: async () => ({ data: null, error: null }) } });
  const failures = mergeImportFailures(
    [{ error_kind: 'server', http_status: 503, transient: true, count: 50 }],
    [{ error_kind: 'permission', error_code: '42501', http_status: 403, transient: false, count: 100 }],
    [{ error_kind: 'server', http_status: 503, transient: true, count: 20 }],
  );
  assert.deepEqual(failures.map(f => f.count), [70, 100]);
  assert.deepEqual(mainImportFailure(failures), { error_kind: 'permission', error_code: '42501', http_status: 403 });
  assert.deepEqual(mainImportFailure(undefined), {});

  reportImportOutcome('letterboxd', { inserted: 0, failed: 170, failures });
  reportImportOutcome('letterboxd', { inserted: 30, failed: 50, failures: [failures[0]] });
  reportImportOutcome('letterboxd', { inserted: 30, failed: 0 });
  reportImportOutcome('letterboxd', { inserted: 0, failed: 3 });
  assert.deepEqual(events, [
    { stage: 'failed', source: 'letterboxd', reason: IMPORT_FAILURE_REASONS.WRITE_FAILED, failed_count: 170, error_kind: 'permission', error_code: '42501', http_status: 403 },
    { stage: 'completed', source: 'letterboxd', count: 30, failed_count: 50, error_kind: 'server', http_status: 503 },
    { stage: 'completed', source: 'letterboxd', count: 30, failed_count: 0 },
    { stage: 'failed', source: 'letterboxd', reason: IMPORT_FAILURE_REASONS.WRITE_FAILED, failed_count: 3 },
  ]);
  configure({ onImport: undefined });
});

test('a background write that left rows behind is retried only while a retry could save them', async () => {
  const passing = { inserted: 950, duplicates: 0, failed: 50, failures: [{ error_kind: 'server', http_status: 503, transient: true, count: 50 }] };
  const refusal = { inserted: 950, duplicates: 0, failed: 50, failures: [{ error_kind: 'permission', error_code: '42501', transient: false, count: 50 }] };

  assert.deepEqual(settleBackgroundWrite(passing, { attempts: 0 }), { retry: true, imported: 950, duplicates: 0, failed: 50 });
  assert.equal(settleBackgroundWrite(refusal, { attempts: 0 }).retry, false);
  assert.equal(settleBackgroundWrite({ inserted: 10, duplicates: 0, failed: 0 }, { attempts: 0 }).retry, false);
  // No reason recorded: finish as before rather than loop on a guess.
  assert.equal(settleBackgroundWrite({ inserted: 10, duplicates: 0, failed: 5 }, { attempts: 0 }).retry, false);

  // The second run sees the first run's rows as duplicates. The totals are
  // what the import added, not what the last run happened to add.
  const second = { inserted: 50, duplicates: 950, failed: 0 };
  assert.deepEqual(settleBackgroundWrite(second, { attempts: 1, savedEarlier: 950 }), { retry: false, imported: 1000, duplicates: 0, failed: 0 });
  const withOlder = { inserted: 30, duplicates: 960, failed: 20, failures: passing.failures };
  assert.deepEqual(settleBackgroundWrite(withOlder, { attempts: 1, savedEarlier: 950 }), { retry: true, imported: 980, duplicates: 10, failed: 20 });

  // Out of retries: finish "partial" with the honest count. The limit sits
  // below the job's own five, so this retry never ends a job as "failed".
  assert.ok(BACKGROUND_WRITE_RETRIES < 5);
  assert.deepEqual(settleBackgroundWrite(withOlder, { attempts: BACKGROUND_WRITE_RETRIES, savedEarlier: 950 }),
    { retry: false, imported: 980, duplicates: 10, failed: 20 });
  assert.deepEqual(settleBackgroundWrite(undefined), { retry: false, imported: 0, duplicates: 0, failed: 0 });

  // The worker asks before it removes the upload, records what is saved so
  // far, and reports the settled totals when it does finish.
  const worker = readFileSync(new URL('../../../../supabase/functions/import-worker/index.ts', import.meta.url), 'utf8');
  const settle = worker.indexOf('engine.settleBackgroundWrite(outcome, { attempts: job.attempts, savedEarlier })');
  const remove = worker.indexOf("await removeArtifacts(admin, job, [...job.files, '_entries.json', '_resolved.json']);\n    return finish");
  assert.ok(settle > 0 && settle < remove);
  assert.ok(worker.includes('checkpoint: { ...checkpoint, saved: settled.imported }'));
  assert.ok(worker.includes('imported: settled.imported, duplicates: settled.duplicates, failed: settled.failed'));
  // The bundle the worker runs is built from core and carries the same decision.
  const bundle = readFileSync(new URL('../../../../supabase/functions/_shared/importEngine.generated.js', import.meta.url), 'utf8');
  assert.ok(bundle.includes('settleBackgroundWrite'));
  assert.ok(bundle.includes('runImportWrite'));
});
