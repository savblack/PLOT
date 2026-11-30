import test from 'node:test';
import assert from 'node:assert/strict';
import { retryCopyWriter } from '../lib/copyWriterRetry.mjs';

test('success on first attempt calls the writer once', () => {
  let calls = 0;
  const result = retryCopyWriter({ runWriter: () => { calls += 1; }, missingCopy: () => [] });
  assert.equal(calls, 1);
  assert.deepEqual({ attempts: result.attempts, failed: result.failed }, { attempts: 1, failed: false });
});

test('a failed attempt retries only while copy is missing', () => {
  let calls = 0;
  const warnings = [];
  const result = retryCopyWriter({
    runWriter: () => { if (++calls === 1) throw new Error('timeout'); },
    missingCopy: () => calls < 2 ? ['post'] : [],
    warn: (line) => warnings.push(line),
  });
  assert.equal(calls, 2);
  assert.equal(result.failed, false);
  assert.deepEqual(warnings, ['::warning::Copy writer attempt 1 failed: timeout']);
});

test('a nonzero exit after writing every copy stops retries', () => {
  let calls = 0;
  const result = retryCopyWriter({
    runWriter: () => { calls += 1; throw new Error('exit 1'); },
    missingCopy: () => [],
    warn: () => {},
  });
  assert.equal(calls, 1);
  assert.equal(result.failed, false);
});

test('three failures report the missing count and never call a fourth time', () => {
  let calls = 0;
  const result = retryCopyWriter({
    runWriter: () => { calls += 1; throw new Error('timeout'); },
    missingCopy: () => ['one', 'two'],
    warn: () => {},
  });
  assert.equal(calls, 3);
  assert.equal(result.attempts, 3);
  assert.equal(result.missingCount, 2);
  assert.equal(result.failed, true);
});
