// Pure retry, cache, error classification and deduplicated reporting for
// Keychain/Keystore access via expo-secure-store. No React Native or Expo
// imports so node --test can exercise it
// (packages/core/tests/unit/secureStoreRetry.test.js).

// --- Error classification ---------------------------------------------------

/** @typedef {'missing_entitlement' | 'interaction_not_allowed' | 'other'} KeychainErrorKind */

/** Well-known iOS Keychain OSStatus codes. */
const KNOWN_CODES = /** @type {const} */ ({
  '-34018': /** @type {KeychainErrorKind} */ ('missing_entitlement'),
  '-25308': /** @type {KeychainErrorKind} */ ('interaction_not_allowed'),
});

/**
 * Map a SecureStore / Keychain error to a stable kind tag.
 * Only looks at the message string; never inspects token or key data.
 * @param {unknown} error
 * @returns {KeychainErrorKind}
 */
export function classifyKeychainError(error) {
  const msg = String(
    (error && typeof error === 'object' && 'message' in error)
      ? /** @type {Error} */ (error).message
      : error ?? '',
  );
  for (const [code, kind] of Object.entries(KNOWN_CODES)) {
    if (msg.includes(code)) return kind;
  }
  // Match the code names and the messages iOS and expo-secure-store actually
  // show, e.g. "KeyChainException: A required entitlement is not present."
  // (seen in PostHog, 16 Oct 2026) and "User interaction is not allowed."
  if (/missing.?entitlement|required entitlement is not present/i.test(msg)) return 'missing_entitlement';
  if (/interaction.?not.?allowed|interaction is not allowed/i.test(msg)) return 'interaction_not_allowed';
  return 'other';
}

/**
 * Missing-entitlement is a build/signing issue, not transient.
 * @param {KeychainErrorKind} kind
 * @returns {boolean}
 */
export function isRetryable(kind) {
  return kind !== 'missing_entitlement';
}

// --- Retry with backoff -----------------------------------------------------

/**
 * @template T
 * @param {() => Promise<T>} fn
 * @param {{ maxAttempts?: number, baseDelayMs?: number, sleep?: (ms: number) => Promise<void> }} [opts]
 * @returns {Promise<T>}
 */
export async function withRetry(fn, opts) {
  const maxAttempts = opts?.maxAttempts ?? 3;
  const baseDelayMs = opts?.baseDelayMs ?? 50;
  const sleep = opts?.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryable(classifyKeychainError(error))) throw error;
      if (attempt === maxAttempts - 1) throw error;
      await sleep(baseDelayMs * 2 ** attempt);
    }
  }
  // Unreachable, but satisfies tsc.
  throw lastError;
}

// --- In-memory session cache ------------------------------------------------

/**
 * Keeps the last successfully read or written plaintext session per storage
 * key. When a Keychain read fails mid-session, getItem returns the cached
 * value instead of null, which prevents Supabase from treating the user as
 * signed out.
 */
export function createSessionCache() {
  /** @type {Map<string, string>} */
  const entries = new Map();
  return {
    /** @param {string} key @returns {string | null} */
    get(key) { return entries.get(key) ?? null; },
    /** @param {string} key @param {string} value */
    set(key, value) { entries.set(key, value); },
    /** @param {string} key */
    delete(key) { entries.delete(key); },
  };
}

// --- Deduplicated error reporter --------------------------------------------

/**
 * Reports at most one error per (kind, action) pair per app launch.
 * @param {(error: unknown, props: Record<string, string>) => void} reportFn
 */
export function createErrorReporter(reportFn) {
  /** @type {Set<string>} */
  const seen = new Set();
  return {
    /**
     * @param {unknown} error
     * @param {string} action  e.g. 'get', 'set'
     * @returns {boolean} true if the error was reported (first of its kind)
     */
    report(error, action) {
      const kind = classifyKeychainError(error);
      const dedupeKey = `${kind}:${action}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      reportFn(error, {
        surface: 'secure_storage',
        action,
        keychain_error_kind: kind,
      });
      return true;
    },
  };
}
