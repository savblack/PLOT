import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireGuard, runOptimisticSkip } from '../../src/utils/onboardingExit.js';

// Tests for the optimistic-exit helpers used by onboarding's skipToHome.
// The helpers are the extracted, testable core of the real handler in
// apps/web/src/pages/OnboardingFlow.jsx.

test('acquireGuard: returns true on first call, false after', () => {
  const guard = { current: false };
  assert.equal(acquireGuard(guard), true);
  assert.equal(guard.current, true);
  assert.equal(acquireGuard(guard), false);
});

test('acquireGuard: already-held guard is a no-op', () => {
  const guard = { current: true };
  assert.equal(acquireGuard(guard), false);
});

test('navigate fires before persist resolves', async () => {
  const order = [];
  let resolvePersist;

  runOptimisticSkip({
    guard: { current: false },
    markComplete: () => order.push('complete'),
    resolvePath: () => Promise.resolve('/home'),
    navigate: () => order.push('navigate'),
    persist: () => new Promise(r => { resolvePersist = r; }),
  });

  // resolvePath is a microtask; let it settle.
  await Promise.resolve();

  // navigate ran; persist is still pending.
  assert.deepEqual(order, ['complete', 'navigate']);

  resolvePersist(true);
  await Promise.resolve();
});

test('rejected persist calls onError without navigating back', async () => {
  const order = [];

  runOptimisticSkip({
    guard: { current: false },
    markComplete: () => order.push('complete'),
    resolvePath: () => Promise.resolve('/home'),
    navigate: () => order.push('navigate'),
    persist: () => Promise.reject(new Error('offline')),
    onError: () => order.push('error'),
  });

  // Let all microtasks and the rejection handler settle.
  await new Promise(r => setTimeout(r, 0));

  assert.ok(order.includes('navigate'), 'navigated');
  assert.ok(order.includes('error'), 'onError called');
  // Only one navigate — no "navigate back".
  assert.equal(order.filter(e => e === 'navigate').length, 1);
});

test('false-returning persist calls onError', async () => {
  const order = [];

  runOptimisticSkip({
    guard: { current: false },
    markComplete: () => {},
    resolvePath: () => Promise.resolve('/home'),
    navigate: () => order.push('navigate'),
    persist: () => Promise.resolve(false),
    onError: () => order.push('error'),
  });

  await new Promise(r => setTimeout(r, 0));

  assert.ok(order.includes('navigate'));
  assert.ok(order.includes('error'));
});

test('successful persist does not call onError', async () => {
  const order = [];

  runOptimisticSkip({
    guard: { current: false },
    markComplete: () => {},
    resolvePath: () => Promise.resolve('/home'),
    navigate: () => order.push('navigate'),
    persist: () => Promise.resolve(true),
    onError: () => order.push('error'),
  });

  await new Promise(r => setTimeout(r, 0));

  assert.ok(order.includes('navigate'));
  assert.ok(!order.includes('error'), 'onError not called on success');
});

test('second call with same guard is a no-op', async () => {
  const order = [];
  const guard = { current: false };
  const opts = {
    guard,
    markComplete: () => order.push('complete'),
    resolvePath: () => Promise.resolve('/home'),
    navigate: () => order.push('navigate'),
    persist: () => Promise.resolve(true),
  };

  runOptimisticSkip(opts);
  runOptimisticSkip(opts);

  await new Promise(r => setTimeout(r, 0));

  assert.equal(order.filter(e => e === 'complete').length, 1);
  assert.equal(order.filter(e => e === 'navigate').length, 1);
});

test('null resolvePath result skips navigate', async () => {
  const order = [];

  runOptimisticSkip({
    guard: { current: false },
    markComplete: () => order.push('complete'),
    resolvePath: () => Promise.resolve(null),
    navigate: () => order.push('navigate'),
    persist: () => Promise.resolve(true),
  });

  await new Promise(r => setTimeout(r, 0));

  assert.ok(order.includes('complete'));
  assert.ok(!order.includes('navigate'), 'navigate not called for null path');
});
