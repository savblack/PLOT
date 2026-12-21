import assert from 'node:assert/strict';
import test from 'node:test';
import { SEARCH_FREE_LIMITS, readSearchAllowance, searchesLeft } from '../../searchRequests.js';

test('the free allowance is 5 a day on iPhone and 3 on web', () => {
  assert.deepEqual({ ...SEARCH_FREE_LIMITS }, { ios: 5, web: 3 });
});

test('a database answer reads as an allowance', () => {
  assert.deepEqual(readSearchAllowance({ used: 2, limit: 5, unlimited: false }, 'ios'), { used: 2, limit: 5, unlimited: false });
  assert.deepEqual(readSearchAllowance({ used: 9, limit: null, unlimited: true }, 'web'), { used: 9, limit: null, unlimited: true });
});

test('a malformed answer never reads as unlimited', () => {
  for (const bad of [null, undefined, {}, { unlimited: 'yes' }, { used: -1, limit: 'lots' }, { limit: null }]) {
    assert.deepEqual(readSearchAllowance(bad, 'web'), { used: 0, limit: 3, unlimited: false });
  }
});

test('searches left: counts down to zero, and null when not limited', () => {
  assert.equal(searchesLeft({ used: 0, limit: 5, unlimited: false }), 5);
  assert.equal(searchesLeft({ used: 3, limit: 5, unlimited: false }), 2);
  assert.equal(searchesLeft({ used: 7, limit: 5, unlimited: false }), 0);
  assert.equal(searchesLeft({ used: 7, limit: null, unlimited: true }), null);
});
