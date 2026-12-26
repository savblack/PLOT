import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { splitImportForBackground } from '../../importBackground.js';
import {
  importJobStatusLine, importJobTitle, importJobActive, importJobFinished, importFileFingerprint, enqueueError,
  importJobFailureReason, importJobsReportedKey, noteImportJobReported, reportImportJob,
} from '../../importJobs.js';
import { IMPORT_FAILURE_REASONS } from '../../importPipeline.js';
import { configure } from '../../config.js';
import { IMPORT_JOBS } from '../../copy/importJobs.js';

/* A background import may only write what the preview would not have asked
 * about. Everything else waits for the user on the import page. */

test('splitImportForBackground writes clean matches and keeps questions for review', () => {
  const resolved = [
    { title: 'Heat', status: 'matched', tmdbId: 949, candidates: [{ id: 949 }] },
    // Several candidates, none accepted: the user picks.
    { title: 'Crash', status: 'unmatched', reason: 'review', candidates: [{ id: 1 }, { id: 2 }] },
    // A possible duplicate of a watch already saved: the user decides.
    { title: 'Alien', status: 'matched', tmdbId: 348, candidates: [{ id: 348 }], duplicateCandidates: [{ source_key: 'x' }] },
    // The same, already decided in a preview that was later backgrounded.
    { title: 'Aliens', status: 'matched', tmdbId: 679, candidates: [{ id: 679 }], duplicateCandidates: [{ source_key: 'y' }], duplicateDecision: 'keep' },
    // Nothing to offer.
    { title: 'Zzz', status: 'unmatched', reason: 'not_found', candidates: [] },
    { title: 'Yyy', status: 'unmatched', reason: 'search_failed' },
  ];
  const { ready, review, leftOut } = splitImportForBackground(resolved);
  assert.deepEqual(ready.map(r => r.title), ['Heat', 'Aliens']);
  assert.deepEqual(review.map(r => r.title), ['Crash', 'Alien']);
  assert.deepEqual(leftOut.map(r => r.title), ['Zzz', 'Yyy']);
});

test('the Home card reads the job row', () => {
  const base = { source: 'letterboxd', kind: 'file', phase: 'resolve', progress_done: 412, progress_total: 1200, imported: 0, duplicates: 0, failed: 0, review_count: 0 };
  assert.equal(importJobTitle({ ...base, status: 'running' }), 'Importing from Letterboxd');
  assert.equal(importJobStatusLine({ ...base, status: 'running' }), 'Matching 412 of 1,200 titles');
  assert.equal(importJobStatusLine({ ...base, status: 'running', phase: 'parse' }), 'Reading your file…');
  assert.equal(importJobStatusLine({ ...base, status: 'running', phase: 'write' }), 'Saving to your history…');
  assert.equal(importJobStatusLine({ ...base, status: 'running', kind: 'connection', source: 'trakt' }), 'Pulling your history from Trakt…');
  assert.equal(importJobStatusLine({ ...base, status: 'queued', phase: 'parse', progress_total: 0 }), 'Starting…');
  assert.equal(importJobStatusLine({ ...base, status: 'retry_wait' }), 'Hit a snag. Trying again shortly…');

  const done = { ...base, status: 'partial', phase: 'done', imported: 1180, duplicates: 3, review_count: 20, failed: 0 };
  assert.equal(importJobTitle(done), 'Your Letterboxd history is in');
  assert.equal(importJobStatusLine(done), '1,180 titles added, 3 duplicates skipped. 20 titles need a match from you.');
  assert.equal(importJobStatusLine({ ...done, status: 'succeeded', imported: 1, duplicates: 0, review_count: 0 }), '1 title added.');
  assert.equal(importJobStatusLine({ ...done, status: 'failed', last_error: 'Boom' }), 'Boom');
  assert.equal(importJobTitle({ ...done, status: 'failed' }), 'Your Letterboxd import stopped');
});

test('active and finished are disjoint and cover every status', () => {
  for (const status of ['queued', 'running', 'retry_wait']) {
    assert.equal(importJobActive({ status }), true);
    assert.equal(importJobFinished({ status }), false);
  }
  for (const status of ['succeeded', 'partial', 'failed', 'cancelled']) {
    assert.equal(importJobActive({ status }), false);
    assert.equal(importJobFinished({ status }), true);
  }
  assert.equal(importJobActive(null), false);
});

/* The same upload must not be queued twice while the first is still open
 * (enqueue_file_import_job, 20261111090000). The fingerprint is what both the
 * pre-upload check and the server compare. */
test('importFileFingerprint is stable across body types and pick order', async () => {
  const text = 'Date,Name,Year\n2024-01-01,Heat,1995\n';
  const bytes = new TextEncoder().encode(text);
  const fromBlob = await importFileFingerprint([{ name: 'watched.csv', body: new Blob([text]) }]);
  assert.match(fromBlob, /^[0-9a-f]{64}$/);
  assert.equal(await importFileFingerprint([{ name: 'watched.csv', body: bytes }]), fromBlob);
  assert.equal(await importFileFingerprint([{ name: 'watched.csv', body: bytes.buffer }]), fromBlob);

  const other = { name: 'ratings.csv', body: new TextEncoder().encode('Date,Name,Year,Rating\n') };
  const pair = await importFileFingerprint([{ name: 'watched.csv', body: bytes }, other]);
  assert.equal(await importFileFingerprint([other, { name: 'watched.csv', body: bytes }]), pair);
  assert.notEqual(pair, fromBlob);
});

test('importFileFingerprint tells apart a renamed or edited file', async () => {
  const bytes = new TextEncoder().encode('Date,Name,Year\n2024-01-01,Heat,1995\n');
  const watched = await importFileFingerprint([{ name: 'watched.csv', body: bytes }]);
  // The parsers read the name: watched.csv and watchlist.csv import differently.
  assert.notEqual(await importFileFingerprint([{ name: 'watchlist.csv', body: bytes }]), watched);
  const edited = new TextEncoder().encode('Date,Name,Year\n2024-01-01,Heat,1996\n');
  assert.notEqual(await importFileFingerprint([{ name: 'watched.csv', body: edited }]), watched);
});

test('importFileFingerprint gives up rather than guess', async () => {
  assert.equal(await importFileFingerprint([]), null);
  assert.equal(await importFileFingerprint([{ name: 'x.csv', body: 'not bytes' }]), null);
});

test('enqueue errors map to the shared copy', () => {
  assert.equal(enqueueError({ message: 'import_duplicate' }).message, IMPORT_JOBS.onboarding.alreadyImporting);
  assert.equal(enqueueError({ message: 'import_queue_full' }).message, IMPORT_JOBS.onboarding.queueFull);
  assert.equal(enqueueError(null), null);
});

test('the pickers ask about IMDb list files only', async () => {
  const { readFileSync } = await import('node:fs');
  const { importListChoiceNeeded } = await import('../../importJobs.js');
  const list = readFileSync(new URL('../fixtures/imports/imdb-watchlist.csv', import.meta.url), 'utf8');
  const ratings = readFileSync(new URL('../fixtures/imports/imdb-movie-ratings.csv', import.meta.url), 'utf8');
  assert.equal(importListChoiceNeeded('imdb', list), true);
  assert.equal(importListChoiceNeeded('imdb', list.split('\n')[0]), true); // the header row is enough
  assert.equal(importListChoiceNeeded('imdb', ratings), false);
  assert.equal(importListChoiceNeeded('letterboxd', list), false);
  assert.equal(importListChoiceNeeded('imdb', ''), false);
  // A name that already says watchlist answers the question itself.
  assert.equal(importListChoiceNeeded('imdb', list, 'watchlist.csv'), false);
  assert.equal(importListChoiceNeeded('imdb', list, 'WATCHLIST (1).csv'), false);
  assert.equal(importListChoiceNeeded('imdb', list, '7aff628a-6ff9-4549-8146-212eae03c528.csv'), true);
});

test('an answered IMDb list question names the upload so the worker reads the answer', async () => {
  const { configure } = await import('../../config.js');
  const { startFileImport } = await import('../../importJobs.js');
  const uploads = [];
  let enqueued;
  const chain = { select() { return chain; }, eq() { return chain; }, in() { return chain; }, limit: async () => ({ data: [], error: null }) };
  configure({ supabaseClient: {
    from: () => chain,
    storage: { from: () => ({ upload: async (path) => { uploads.push(path.split('/').pop()); return { error: null }; }, remove: async () => ({ error: null }) }) },
    rpc: async (_name, args) => { enqueued = args; return { data: { id: args.p_job }, error: null }; },
    auth: { getSession: async () => ({ data: { session: null } }) },
    functions: { invoke: async () => ({ data: null, error: null }) },
  } });
  const file = () => [{ name: '7aff628a-6ff9-4549-8146-212eae03c528.csv', body: new TextEncoder().encode('Position,Const\n') }];
  for (const [listChoice, stored] of [['watchlist', 'imdb-watchlist.csv'], ['list', 'imdb-list.csv'], [null, '7aff628a-6ff9-4549-8146-212eae03c528.csv']]) {
    uploads.length = 0;
    const { error } = await startFileImport({ userId: 'u1', source: 'imdb', listChoice, files: file() });
    assert.equal(error, null);
    assert.deepEqual(uploads, [stored]);
    assert.ok(enqueued.p_files[0].endsWith(`/${stored}`));
  }
  // Letterboxd's answer names the file watched.csv or watchlist.csv.
  for (const [listChoice, stored] of [['watchlist', 'watchlist.csv'], ['watched', 'watched.csv'], [null, 'export.csv']]) {
    uploads.length = 0;
    await startFileImport({ userId: 'u1', source: 'letterboxd', listChoice, files: [{ name: 'export.csv', body: new Uint8Array([1]) }] });
    assert.deepEqual(uploads, [stored]);
  }
  // An answer that is not one of the source's own, and a source that never asks, change nothing.
  for (const [source, listChoice] of [['letterboxd', 'list'], ['imdb', 'watched'], ['netflix', 'watchlist']]) {
    uploads.length = 0;
    await startFileImport({ userId: 'u1', source, listChoice, files: [{ name: 'export.csv', body: new Uint8Array([1]) }] });
    assert.deepEqual(uploads, ['export.csv']);
  }
});

// A ZIP's first bytes are not CSV. A quote byte among them (here the DOS
// timestamp's low byte is 0x22, as it is at 4 seconds past any minute ending
// in 1) once made the header check throw, so the upload silently did nothing.
test('a ZIP or a broken first line never asks and never throws', async () => {
  const { importListChoiceNeeded } = await import('../../importJobs.js');
  const { zipSync, strToU8 } = await import('fflate');
  const bytes = zipSync({ 'diary.csv': [strToU8('Date,Name,Year,Letterboxd URI\n'), { mtime: new Date(2026, 11, 26, 4, 1, 4) }] });
  assert.ok(bytes.subarray(0, bytes.indexOf(10)).includes(0x22), 'the fixture puts a quote byte in the first line');
  const head = new TextDecoder().decode(bytes.subarray(0, 4096));
  for (const source of ['letterboxd', 'imdb']) {
    assert.equal(importListChoiceNeeded(source, head, 'letterboxd.zip'), false, source);
    assert.equal(importListChoiceNeeded(source, head, 'export.csv'), false, source);
    assert.equal(importListChoiceNeeded(source, '"Date,Name,Year,Letterboxd URI', 'export.csv'), false, source);
  }
});

test('a Letterboxd watched or watchlist file with any other name asks which it is, then imports as the answer', async () => {
  const { importListChoiceNeeded, importFileNameForListChoice, importListChoiceOptions } = await import('../../importJobs.js');
  const { configure } = await import('../../config.js');
  const { prepareImportFiles } = await import('../../importDocument.js');
  const { readFileSync } = await import('node:fs');
  const fixture = name => readFileSync(new URL(`../fixtures/imports/${name}`, import.meta.url), 'utf8');
  const watched = fixture('letterboxd-watched.csv');
  // Any name that says neither word asks; a name that says one is its own answer.
  for (const name of ['export.csv', 'my films.csv', 'download (3).csv', '']) assert.equal(importListChoiceNeeded('letterboxd', watched, name), true, name);
  for (const name of ['watched.csv', 'watched (1).csv', 'watchlist.csv', 'letterboxd-sam-watchlist.csv']) assert.equal(importListChoiceNeeded('letterboxd', watched, name), false, name);
  assert.equal(importListChoiceNeeded('letterboxd', watched.split('\n')[0], 'export.csv'), true); // the header row is enough
  // The other Letterboxd layouts say what they are and never ask.
  for (const other of ['letterboxd-diary.csv', 'letterboxd-ratings.csv', 'letterboxd-reviews.csv']) assert.equal(importListChoiceNeeded('letterboxd', fixture(other), 'export.csv'), false, other);
  assert.deepEqual(importListChoiceOptions('letterboxd').options.map(option => option.id), ['watchlist', 'watched']);
  assert.deepEqual(importListChoiceOptions('imdb').options.map(option => option.id), ['watchlist', 'list']);
  configure({ importEventsEnabled: true });
  try {
    const asWatched = prepareImportFiles('letterboxd', [{ name: importFileNameForListChoice('watched', 'letterboxd'), text: watched }]);
    assert.ok(asWatched.entries.length > 0);
    assert.ok(asWatched.entries.every(row => !row.destination));
    const asWatchlist = prepareImportFiles('letterboxd', [{ name: importFileNameForListChoice('watchlist', 'letterboxd'), text: watched }]);
    assert.equal(asWatchlist.entries.length, asWatched.entries.length);
    assert.ok(asWatchlist.entries.every(row => row.destination.kind === 'watchlist'));
  } finally {
    configure({ importEventsEnabled: false });
  }
});

test('the /import page and the background sheet read an answered IMDb list under one name', async () => {
  const { importFileNameForListChoice } = await import('../../importJobs.js');
  const { configure } = await import('../../config.js');
  const { parseImportDocument } = await import('../../importDocument.js');
  const { readFileSync } = await import('node:fs');
  const list = readFileSync(new URL('../fixtures/imports/imdb-watchlist.csv', import.meta.url), 'utf8');
  configure({ importEventsEnabled: true });
  try {
    assert.equal(parseImportDocument('imdb', list, { fileName: importFileNameForListChoice('watchlist') }).entries[0].destination.kind, 'watchlist');
    assert.equal(parseImportDocument('imdb', list, { fileName: importFileNameForListChoice('list') }).entries[0].destination.key, 'imdb:list');
  } finally {
    configure({ importEventsEnabled: false });
  }
});

/* import_failed says why. Every failed job used to be reported as
 * write_failed, and once per visit to Home. */

test('a failed job reports the reason it stopped, not always write_failed', () => {
  const E = IMPORT_JOBS.errors;
  const reason = (job) => importJobFailureReason({ kind: 'file', ...job });
  // The three refusals of 2026-11-09: parser messages, in the parse phase.
  assert.equal(reason({ phase: 'parse', last_error: 'Unsupported IMDb list export. For a movie watchlist, keep the original watchlist.csv filename.' }), 'unreadable_file');
  assert.equal(reason({ phase: 'parse', last_error: 'This file could be a watchlist or watched export.' }), 'unreadable_file');
  assert.equal(reason({ phase: 'parse', last_error: E.unreadable }), 'unreadable_file');
  assert.equal(reason({ phase: 'parse', last_error: E.noEntries }), 'empty_file');
  // The worker appends what the parser left out to the sentence.
  assert.equal(reason({ phase: 'parse', last_error: `${E.noEntries} 3 rows had no title.` }), 'empty_file');
  assert.equal(reason({ phase: 'parse', last_error: E.noBooks }), 'empty_file');
  assert.equal(reason({ phase: 'parse', last_error: E.screenNotTracked }), 'not_allowed');
  assert.equal(reason({ phase: 'parse', last_error: E.booksNotTracked }), 'not_allowed');
  assert.equal(reason({ phase: 'parse', last_error: E.booksUnavailable }), 'not_allowed');
  assert.equal(reason({ phase: 'resolve', last_error: E.gaveUp }), 'match_failed');
  assert.equal(reason({ phase: 'write', last_error: E.historyRead }), 'history_read_failed');
  assert.equal(reason({ phase: 'write', last_error: E.gaveUp }), 'write_failed');
  assert.equal(reason({ kind: 'connection', phase: 'parse', last_error: E.connectionMissing('Trakt') }), 'connection_failed');
  assert.equal(reason({ kind: 'connection', phase: 'parse', last_error: E.plexSelection }), 'connection_failed');
  assert.equal(reason({ kind: 'connection', phase: 'parse', last_error: E.screenNotTracked }), 'not_allowed');
  for (const job of [null, {}, { phase: 'parse' }]) assert.ok(Object.values(IMPORT_FAILURE_REASONS).includes(importJobFailureReason(job)));
});

test('the worker writes the sentences the reason is read from', () => {
  // import-worker cannot import core's copy, so its ERRORS repeat it. A
  // reworded sentence on one side would send that reason back to the phase.
  const worker = readFileSync(new URL('../../../../supabase/functions/import-worker/index.ts', import.meta.url), 'utf8');
  for (const name of ['noEntries', 'noBooks', 'booksUnavailable', 'booksNotTracked', 'historyRead']) {
    assert.ok(worker.includes(`${name}: '${IMPORT_JOBS.errors[name]}'`), `import-worker ERRORS.${name} differs from IMPORT_JOBS.errors.${name}`);
  }
});

test('a finished job is reported once per device', () => {
  const first = noteImportJobReported(null, 'job-a');
  assert.deepEqual(first, { fresh: true, value: '["job-a"]' });
  assert.equal(noteImportJobReported(first.value, 'job-a').fresh, false);
  const second = noteImportJobReported(first.value, 'job-b');
  assert.deepEqual(second, { fresh: true, value: '["job-a","job-b"]' });
  // A value this device cannot read starts again rather than throwing.
  assert.equal(noteImportJobReported('{not json', 'job-a').fresh, true);
  assert.equal(noteImportJobReported('{"a":1}', 'job-a').fresh, true);
  // Bounded: the oldest ids fall off.
  let raw = null;
  for (let i = 0; i < 60; i++) raw = noteImportJobReported(raw, `job-${i}`).value;
  const kept = JSON.parse(raw);
  assert.equal(kept.length, 50);
  assert.equal(kept.at(-1), 'job-59');
  assert.notEqual(importJobsReportedKey('u1'), importJobsReportedKey('u2'));
});

test('reportImportJob sends one event with the job\'s own reason', () => {
  const sent = [];
  configure({ onImport: (event) => sent.push(event) });
  reportImportJob({ id: 'job-1', source: 'imdb', entry: 'onboarding', status: 'failed', kind: 'file', phase: 'parse', last_error: 'Unsupported IMDb list export.' });
  reportImportJob({ source: 'letterboxd', entry: 'settings', status: 'succeeded', imported: 12, failed: 1 });
  reportImportJob({ source: 'trakt', entry: 'settings', status: 'cancelled' });
  configure({ onImport: undefined });
  assert.equal(sent.length, 2);
  assert.deepEqual({ stage: sent[0].stage, source: sent[0].source, reason: sent[0].reason, entry: sent[0].entry }, { stage: 'failed', source: 'imdb', reason: 'unreadable_file', entry: 'onboarding' });
  // job_id lets PostHog count a job once when two devices each report it.
  assert.equal(sent[0].job_id, 'job-1');
  assert.equal('job_id' in sent[1], false);
  assert.deepEqual({ stage: sent[1].stage, source: sent[1].source, count: sent[1].count, failed_count: sent[1].failed_count }, { stage: 'completed', source: 'letterboxd', count: 12, failed_count: 1 });
});
