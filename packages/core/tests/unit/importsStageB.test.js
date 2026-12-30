import test from 'node:test';
import assert from 'node:assert/strict';
import { importFinishedNotice, importsStageBRows } from '../../importsStageB.js';
import { SETTINGS_STAGE_B } from '../../copy/settingsStageB.js';
import { IMPORT_JOBS } from '../../copy/importJobs.js';
import { IMPORT_SOURCES, availableImportSources } from '../../onboardingSetup.js';

const C = SETTINGS_STAGE_B.imports;
const SOURCES = [
  { id: 'letterboxd', name: 'Letterboxd', lane: 'upload' },
  { id: 'trakt', name: 'Trakt', lane: 'connect' },
  { id: 'simkl', name: 'Simkl', lane: 'connect' },
];
const job = (id, source, status, extra = {}) => ({ id, source, status, kind: 'file', phase: 'match', imported: 0, duplicates: 0, review_count: 0, failed: 0, ...extra });
const row = (rows, id) => rows.find(item => item.id === id);

test('every app the live picker offers gets a row, in the same order', () => {
  const sources = availableImportSources({ tvTimeImportEnabled: true });
  const rows = importsStageBRows({ sources });
  assert.deepEqual(rows.map(item => item.id), IMPORT_SOURCES.map(src => src.id));
  // Movies and TV only: no book, game or podcast app is listed.
  for (const id of ['goodreads', 'storygraph']) assert.equal(rows.some(item => item.id === id), false);
  assert.equal(importsStageBRows({ sources: availableImportSources({}) }).some(item => item.id === 'tvtime'), false);
});

test('nothing imported yet: the row says how, and offers Import', () => {
  const rows = importsStageBRows({ sources: SOURCES });
  assert.deepEqual(row(rows, 'letterboxd'), { id: 'letterboxd', name: 'Letterboxd', lane: 'upload', jobId: null, state: 'idle', line: C.idle.upload, action: 'import' });
  // Trakt and Simkl keep Sync now after the first import, so their row does not say "once".
  assert.equal(row(rows, 'trakt').line, C.idle.sync);
  assert.equal(row(rows, 'simkl').line, C.idle.sync);
  assert.equal(row(importsStageBRows({ sources: [{ id: 'plex', name: 'Plex', lane: 'connect' }] }), 'plex').line, C.idle.connect);
  assert.doesNotMatch(C.intro, /Nothing stays connected/);
});

test('the import that is running says how far it is and that you can leave', () => {
  const running = job('a', 'trakt', 'running', { progress_done: 212, progress_total: 640 });
  const rows = importsStageBRows({ sources: SOURCES, jobs: [running], current: running });
  assert.equal(row(rows, 'trakt').state, 'importing');
  assert.equal(row(rows, 'trakt').line, `${IMPORT_JOBS.card.matching(212, 640)}. ${C.keepsGoing}`);
  assert.equal(row(rows, 'trakt').action, null);
  assert.equal(row(rows, 'letterboxd').state, 'idle');
});

test('a Trakt export file reports on the Trakt row', () => {
  const running = job('a', 'trakt-export', 'running');
  assert.equal(row(importsStageBRows({ sources: SOURCES, jobs: [running], current: running }), 'trakt').state, 'importing');
});

test('one waiting behind another says what it waits for', () => {
  const running = job('a', 'trakt', 'running');
  const waiting = job('b', 'letterboxd', 'queued');
  const rows = importsStageBRows({ sources: SOURCES, jobs: [waiting, running], current: running });
  assert.deepEqual({ state: row(rows, 'letterboxd').state, line: row(rows, 'letterboxd').line, action: row(rows, 'letterboxd').action }, { state: 'queued', line: C.waiting('Trakt'), action: null });
});

test('done: the count, and nothing left to press', () => {
  const rows = importsStageBRows({ sources: SOURCES, jobs: [job('a', 'letterboxd', 'succeeded', { imported: 1204 })] });
  assert.deepEqual({ state: row(rows, 'letterboxd').state, line: row(rows, 'letterboxd').line, action: row(rows, 'letterboxd').action }, { state: 'done', line: '1,204 titles added to your library', action: null });
  assert.equal(C.added(1), '1 title added to your library');
});

test('titles left to match: the row offers to finish, and names the job', () => {
  const rows = importsStageBRows({ sources: SOURCES, jobs: [job('a', 'letterboxd', 'partial', { imported: 40, review_count: 3 })] });
  const item = row(rows, 'letterboxd');
  assert.deepEqual({ state: item.state, action: item.action, jobId: item.jobId }, { state: 'review', action: 'finish', jobId: 'a' });
  assert.equal(item.line, `40 titles added to your library. ${IMPORT_JOBS.card.review(3)}`);
});

test('failed: the source stays in the list with Try again', () => {
  const rows = importsStageBRows({ sources: SOURCES, jobs: [job('a', 'simkl', 'failed', { last_error: 'Simkl isn’t connected any more.' }), job('b', 'letterboxd', 'failed')] });
  assert.deepEqual({ state: row(rows, 'simkl').state, line: row(rows, 'simkl').line, action: row(rows, 'simkl').action }, { state: 'failed', line: 'Simkl isn’t connected any more.', action: 'retry' });
  assert.equal(row(rows, 'letterboxd').line, IMPORT_JOBS.errors.gaveUp);
});

test('the newest import wins, and a cancelled one is skipped', () => {
  const rows = importsStageBRows({
    sources: SOURCES,
    jobs: [job('c', 'letterboxd', 'cancelled'), job('b', 'letterboxd', 'succeeded', { imported: 7 }), job('a', 'letterboxd', 'failed')],
  });
  assert.equal(row(rows, 'letterboxd').state, 'done');
  // Cancelled and nothing else: back to offering Import.
  assert.equal(row(importsStageBRows({ sources: SOURCES, jobs: [job('c', 'trakt', 'cancelled')] }), 'trakt').state, 'idle');
  // A new run over an old result shows the run.
  const running = job('d', 'letterboxd', 'running');
  assert.equal(row(importsStageBRows({ sources: SOURCES, jobs: [running, job('b', 'letterboxd', 'succeeded')], current: running }), 'letterboxd').state, 'importing');
});

test('the note when an import finishes while the page is open', () => {
  const before = [job('a', 'letterboxd', 'running')];
  assert.equal(importFinishedNotice(before, [job('a', 'letterboxd', 'succeeded', { imported: 1204 })]), 'Import finished. 1,204 titles added');
  assert.equal(importFinishedNotice(before, [job('a', 'letterboxd', 'partial', { imported: 1 })]), 'Import finished. 1 title added');
  // Still running, failed, cancelled, or already finished on the first read: no note.
  assert.equal(importFinishedNotice(before, before), null);
  assert.equal(importFinishedNotice(before, [job('a', 'letterboxd', 'failed')]), null);
  assert.equal(importFinishedNotice(before, [job('a', 'letterboxd', 'cancelled')]), null);
  assert.equal(importFinishedNotice([], [job('a', 'letterboxd', 'succeeded', { imported: 5 })]), null);
});
