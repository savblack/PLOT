import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LETTERBOXD_IMPORT_ABANDON, letterboxdImportPromptKey, letterboxdImportPromptOpen, letterboxdLeaveDecision,
  nextLetterboxdImportPrompt, parseLetterboxdImportPrompt, serialiseLetterboxdImportPrompt,
} from '../../letterboxdImportPrompt.js';

test('a Letterboxd import reminder keeps the first start and ignores junk', () => {
  assert.equal(letterboxdImportPromptKey('user-1'), 'plot.letterboxdImport.user-1');
  assert.equal(parseLetterboxdImportPrompt(null), null);
  assert.equal(parseLetterboxdImportPrompt('not-json'), null);
  assert.equal(parseLetterboxdImportPrompt('{"startedAt":"today"}'), null);
  const first = nextLetterboxdImportPrompt(null, 1000);
  assert.deepEqual(first, { startedAt: 1000 });
  assert.deepEqual(nextLetterboxdImportPrompt(first, 5000), first);
  assert.deepEqual(parseLetterboxdImportPrompt(serialiseLetterboxdImportPrompt(first)), first);
});

test('leaving the Letterboxd upload step is abandonment only when they did not export or upload', () => {
  assert.equal(letterboxdLeaveDecision({}), LETTERBOXD_IMPORT_ABANDON.LEFT);
  assert.equal(letterboxdLeaveDecision({ exportOpened: true }), null);
  assert.equal(letterboxdLeaveDecision({ uploaded: true }), null);
  assert.equal(letterboxdLeaveDecision({ reported: true }), null);
  assert.equal(letterboxdLeaveDecision(null), null);
});

test('the Letterboxd reminder closes once a Letterboxd import is queued after it', () => {
  // Found in the 26 Dec launch rehearsal: a CSV import finished and the
  // reminder still said "Upload the ZIP".
  const startedAt = Date.parse('2026-12-26T10:00:00Z');
  const prompt = { startedAt };
  const job = (over) => ({ source: 'letterboxd', status: 'succeeded', created_at: '2026-12-26T10:05:00Z', ...over });
  assert.equal(letterboxdImportPromptOpen(null, [job()]), false);
  assert.equal(letterboxdImportPromptOpen(prompt, []), true);
  assert.equal(letterboxdImportPromptOpen(prompt, [job()]), false);
  assert.equal(letterboxdImportPromptOpen(prompt, [job({ status: 'running' })]), false);
  // A device clock a little ahead of the server still counts the job.
  assert.equal(letterboxdImportPromptOpen(prompt, [job({ created_at: '2026-12-26T09:59:30Z' })]), false);
  // An older import, a cancelled one, or another source leaves the work unfinished.
  assert.equal(letterboxdImportPromptOpen(prompt, [job({ created_at: '2026-12-20T10:00:00Z' })]), true);
  assert.equal(letterboxdImportPromptOpen(prompt, [job({ status: 'cancelled' })]), true);
  assert.equal(letterboxdImportPromptOpen(prompt, [job({ source: 'trakt' })]), true);
});
