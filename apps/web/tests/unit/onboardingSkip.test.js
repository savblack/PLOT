import assert from 'node:assert/strict';
import test from 'node:test';

import { acquireGuard, runGuardedExit } from '../../src/utils/onboardingExit.js';

// The 10 Nov 2026 Skip loop: Home opened before onboarding_complete was
// written, then the gate bounced the account back to /onboarding. These
// tests pin the helper contract the smoke tests also cover: persist must
// succeed before navigate, and a failed persist stays put so the user can retry.

test('acquireGuard returns true once, false after', () => {
  const guard = { current: false };
  assert.equal(acquireGuard(guard), true);
  assert.equal(guard.current, true);
  assert.equal(acquireGuard(guard), false);
});

test('navigate fires only after persist resolves true', async () => {
  const calls = [];
  let resolvePersist;
  const persist = () => new Promise(resolve => { resolvePersist = resolve; });

  const done = runGuardedExit({
    guard: { current: false },
    onStart: () => calls.push('start'),
    persist: () => { calls.push('persist-start'); return persist().then(ok => { calls.push('persist-end'); return ok; }); },
    resolvePath: async () => { calls.push('resolvePath'); return '/home'; },
    navigate: (path) => calls.push(`navigate:${path}`),
  });

  assert.deepEqual(calls, ['start', 'persist-start']);

  resolvePersist(true);
  await done;
  assert.deepEqual(calls, ['start', 'persist-start', 'persist-end', 'resolvePath', 'navigate:/home']);
});

test('rejected persist calls onError and does not navigate', async () => {
  const calls = [];
  const err = new Error('network');
  await runGuardedExit({
    guard: { current: false },
    persist: () => Promise.reject(err),
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
    onError: (e) => calls.push(`error:${e.message}`),
  });
  assert.deepEqual(calls, ['error:network']);
});

test('false-returning persist calls onError and does not navigate', async () => {
  const calls = [];
  await runGuardedExit({
    guard: { current: false },
    persist: async () => false,
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
    onError: () => calls.push('error'),
  });
  assert.deepEqual(calls, ['error']);
});

test('successful persist does not call onError', async () => {
  const calls = [];
  await runGuardedExit({
    guard: { current: false },
    persist: async () => true,
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
    onError: () => calls.push('error'),
  });
  assert.deepEqual(calls, ['navigate:/home']);
});

test('second call with the same guard is a no-op', async () => {
  const calls = [];
  const guard = { current: false };
  const first = runGuardedExit({
    guard,
    persist: () => new Promise(resolve => setTimeout(() => resolve(true), 20)),
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
  });
  const second = runGuardedExit({
    guard,
    persist: async () => { calls.push('second-persist'); return true; },
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate-second:${path}`),
  });
  assert.equal(second, undefined);
  await first;
  assert.deepEqual(calls, ['navigate:/home']);
});

test('null resolvePath result skips navigate', async () => {
  const calls = [];
  await runGuardedExit({
    guard: { current: false },
    persist: async () => true,
    resolvePath: async () => null,
    navigate: (path) => calls.push(`navigate:${path}`),
  });
  assert.deepEqual(calls, []);
});

test('a failed persist releases the guard so retry can navigate', async () => {
  const calls = [];
  const guard = { current: false };
  await runGuardedExit({
    guard,
    persist: async () => false,
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
  });
  assert.equal(guard.current, false);
  await runGuardedExit({
    guard,
    persist: async () => true,
    resolvePath: async () => '/home',
    navigate: (path) => calls.push(`navigate:${path}`),
  });
  assert.deepEqual(calls, ['navigate:/home']);
});
