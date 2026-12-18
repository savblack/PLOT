import test from 'node:test';
import assert from 'node:assert/strict';
import { CAP, WINDOW_MS, grant } from '../src/policy.js';

test('grants up to the cap in a minute, then refuses until the minute ends', () => {
  let state = null;
  for (let i = 0; i < CAP; i++) {
    const result = grant(state, 1000 + i);
    assert.equal(result.granted, true, `grant ${i + 1}`);
    state = result.state;
  }
  const refused = grant(state, 31_000);
  assert.equal(refused.granted, false);
  assert.equal(refused.retryAfter, 30);
  // Refusals do not use up the next minute.
  const next = grant(refused.state, 1000 + WINDOW_MS);
  assert.equal(next.granted, true);
  assert.equal(next.state.used, 1);
});

test('a clock that goes backwards starts a fresh window rather than refusing forever', () => {
  const full = { start: 100_000, used: CAP };
  assert.equal(grant(full, 50_000).granted, true);
});

test('retryAfter is at least one second', () => {
  const full = { start: 0, used: CAP };
  assert.equal(grant(full, WINDOW_MS - 1).retryAfter, 1);
});
