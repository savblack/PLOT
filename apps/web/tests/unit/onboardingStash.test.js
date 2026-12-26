import test from 'node:test';
import assert from 'node:assert/strict';

const map = new Map();
globalThis.window = { sessionStorage: { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) } };
const { writeOnboardingStash, takeOnboardingStash, clearOnboardingStash } = await import('../../src/utils/onboardingStash.js');

test('onboarding picks survive a reload and are gone once cleared', () => {
  // Found in the 26 Dec 2026 launch rehearsal: a reload lost every pick.
  const picks = [{ item: { title: 'A picked film', media_type: 'movie' }, status: 'want' }];
  assert.equal(writeOnboardingStash({ picks }), true);
  assert.deepEqual(takeOnboardingStash()?.picks, picks);
  writeOnboardingStash({ picks });
  clearOnboardingStash();
  assert.equal(takeOnboardingStash(), null);
});
