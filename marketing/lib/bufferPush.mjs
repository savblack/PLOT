// Shared switch for any path that would write to Buffer.
//
// BUFFER_PUSH_ENABLED is a GitHub Actions repo variable. 0, false, off, or no
// skips the write. Unset or any other value means push (the historical default).
// The daily reconcile job still reads Buffer back when this is off.

const OFF = new Set(['0', 'false', 'off', 'no']);

export const BUFFER_PUSH_SKIPPED_MESSAGE =
  'BUFFER_PUSH_ENABLED=0: skipping any Buffer write. Posts already in Buffer are unchanged. Queued posts stay in the database.';

export function bufferPushEnabled(env = process.env) {
  const value = String(env?.BUFFER_PUSH_ENABLED ?? '').trim().toLowerCase();
  return !OFF.has(value);
}
