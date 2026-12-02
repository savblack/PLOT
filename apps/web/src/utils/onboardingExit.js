/**
 * Guarded exit helpers for the onboarding skip (and finish) paths.
 *
 * Skip must write `onboarding_complete` before navigating to Home. Navigating
 * first is what caused the 10 Nov 2026 loop: Home's gate read a still-false
 * flag and sent the account back to /onboarding, which sent it to Home again.
 * The smoke tests in apps/web/tests/smoke/onboarding-gate.spec.js pin that.
 * A failed write must stay on onboarding and offer retry
 * (apps/web/tests/smoke/onboarding-recovery.spec.js).
 *
 * Instant feedback comes from the Skip button disabling as soon as `persist`
 * starts (`saving` is set synchronously). Extra taps are ignored until a
 * failed write releases the guard.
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
 * Run a guarded onboarding exit: persist first, navigate only after it
 * succeeds.
 *
 * Contract:
 * - The guard is taken synchronously, so a second call is a no-op.
 * - `onStart` (if given) runs synchronously after the guard is taken.
 * - `navigate` fires only after `persist` resolves true.
 * - A rejected or false-returning `persist` releases the guard, does not
 *   navigate, and calls `onError`.
 *
 * @param {object} opts
 * @param {{ current: boolean }} opts.guard
 * @param {() => void} [opts.onStart]
 * @param {() => Promise<boolean>} opts.persist
 * @param {() => Promise<string|null>} opts.resolvePath
 * @param {(path: string) => void} opts.navigate
 * @param {(err?: unknown) => void} [opts.onError]
 * @returns {Promise<void>|void}
 */
export function runGuardedExit({ guard, onStart, persist, resolvePath, navigate, onError }) {
  if (!acquireGuard(guard)) return;
  if (onStart) onStart();
  return persist().then(async (ok) => {
    if (!ok) {
      guard.current = false;
      if (onError) onError();
      return;
    }
    const path = await resolvePath();
    if (path) navigate(path);
  }).catch((err) => {
    guard.current = false;
    if (onError) onError(err);
  });
}
