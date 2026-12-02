/**
 * Optimistic-exit helpers for the onboarding skip path.
 *
 * skipToHome fires navigate BEFORE the profile write resolves, so the user
 * never waits. The session cache keeps ProtectedRoute from bouncing back
 * while the write is in flight. A background failure leaves the user on Home
 * for this session; the next sign-in retries onboarding, which is acceptable
 * for a rare network error.
 *
 * Tests: apps/web/tests/unit/onboardingSkip.test.js
 */

/**
 * Acquire a one-shot guard. Returns `true` when acquired (first call);
 * `false` (already held) on every subsequent call.
 *
 * @param {{ current: boolean }} guard
 * @returns {boolean}
 */
export function acquireGuard(guard) {
  if (guard.current) return false;
  guard.current = true;
  return true;
}

/**
 * Optimistic skip: navigate before persist settles.
 *
 * Contract:
 * - `navigate` fires before `persist` resolves.
 * - A rejected or false-returning `persist` calls `onError`; navigation
 *   is not reversed (the session cache keeps the user on Home).
 * - A second call with the same guard is a no-op.
 *
 * @param {object} opts
 * @param {{ current: boolean }} opts.guard
 * @param {() => void} opts.markComplete  — synchronous (session cache, analytics)
 * @param {() => Promise<string|null>} opts.resolvePath
 * @param {(path: string) => void} opts.navigate
 * @param {() => Promise<boolean>} opts.persist
 * @param {(err?: unknown) => void} [opts.onError]
 */
export function runOptimisticSkip({ guard, markComplete, resolvePath, navigate, persist, onError }) {
  if (!acquireGuard(guard)) return;
  markComplete();
  resolvePath().then(path => { if (path) navigate(path); });
  persist().then(ok => {
    if (ok === false && onError) onError();
  }).catch(err => {
    if (onError) onError(err);
  });
}
