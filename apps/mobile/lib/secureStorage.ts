// Supabase session storage adapter for native. SecureStore (iOS Keychain /
// Android Keystore) caps individual values at 2048 bytes, too small for a
// Supabase session blob (access + refresh JWT + user metadata). So we AES-256-GCM
// encrypt the session with a per-key random key, keep the key in SecureStore,
// and store only the (small, fixed-size) encrypted key and larger ciphertext
// blob in AsyncStorage. This is Supabase's documented pattern for Expo:
// https://supabase.com/docs/guides/auth/quickstarts/react-native
import 'react-native-get-random-values';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureException, trackKeychainError } from './analytics';
import {
  KEY_BYTES,
  NONCE_BYTES,
  bytesToHex,
  decryptGcm,
  decryptLegacyCtr,
  encryptGcm,
  hexToBytes,
  isGcmEntry,
  isLegacyCtrEntry,
} from './sessionCipher.js';
import {
  createSessionCache,
  createErrorReporter,
  withRetry,
} from './secureStoreRetry.js';

// In-memory cache: holds the last successfully read or written plaintext
// session per storage key. When a Keychain read fails mid-session, getItem
// returns the cached value so Supabase does not treat the user as signed out.
const sessionCache = createSessionCache();

// Reports at most one error per (kind, action) pair per app launch, so a
// foreground refresh loop does not spam PostHog.
const reporter = createErrorReporter((error, props) => {
  captureException(error, props);
});

// New writes are AES-256-GCM (authenticated, so a modified entry is detected).
// A fresh key and nonce are generated for every write.
//
// Write order: encryption key → SecureStore first, ciphertext → AsyncStorage
// second. If the key write fails, encrypt() throws before the caller touches
// AsyncStorage, so the previous valid key+ciphertext pair stays intact.
async function encrypt(key: string, value: string): Promise<string> {
  const encryptionKey = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const encrypted = encryptGcm(encryptionKey, key, value, nonce);

  // AFTER_FIRST_UNLOCK so background token refreshes can still write while the
  // device is locked (the default, WHEN_UNLOCKED, rejects those writes).
  // Retry transient failures (interaction-not-allowed, other) up to 3 times;
  // missing-entitlement is not retried (it is a build/signing issue).
  await withRetry(
    () => SecureStore.setItemAsync(key, bytesToHex(encryptionKey), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    }),
  );

  return encrypted;
}

// Log what failed, never the key or the session.
function warn(what: string, error?: unknown) {
  console.warn(`[secureStorage] ${what}`, error instanceof Error ? error.message : '');
}

// Sanitize a Keychain error into a short slug (never the message or stored value).
function keychainCode(error: unknown): string {
  if (error instanceof Error) {
    const name = error.name || '';
    // iOS Keychain errors carry codes like errSecItemNotFound / errSecMissingEntitlement.
    if (/errSec\w+/.test(error.message)) return error.message.match(/errSec\w+/)?.[0] ?? 'unknown';
    if (name && name !== 'Error') return name.slice(0, 40);
  }
  return 'unknown';
}

async function decrypt(key: string, value: string): Promise<string | null> {
  let encryptionKeyHex: string | null;
  try {
    // Retry transient Keychain read failures before giving up.
    encryptionKeyHex = await withRetry(
      () => SecureStore.getItemAsync(key),
    );
  } catch (error) {
    // All retries exhausted or the error is not retryable.
    warn('could not read the encryption key', error);
    reporter.report(error, 'get');
    trackKeychainError('read', keychainCode(error));
    // Return the in-memory cached session so the user stays signed in for
    // this app lifetime. Do NOT delete the ciphertext from AsyncStorage: a
    // later launch (once the Keychain is available again) can still recover.
    return sessionCache.get(key);
  }
  if (!encryptionKeyHex) {
    warn('no encryption key for a stored session');
    return null;
  }

  if (isGcmEntry(value)) {
    try {
      const plaintext = decryptGcm(hexToBytes(encryptionKeyHex), key, value);
      sessionCache.set(key, plaintext);
      return plaintext;
    } catch (error) {
      // Tag mismatch: the entry was modified or does not belong to this key.
      // Drop it so the person is signed out cleanly instead of stuck.
      warn('stored session failed authentication, removing it', error);
      await AsyncStorage.removeItem(key);
      await SecureStore.deleteItemAsync(key).catch(() => {});
      sessionCache.delete(key);
      return null;
    }
  }

  if (!isLegacyCtrEntry(value)) {
    warn('stored session has an unrecognized format');
    return null;
  }

  // Sessions written before v2 (AES-CTR). Read here; the next setItem, which
  // Supabase calls on every token refresh, rewrites it as GCM. Not rewritten
  // from getItem, where it could race with a newer setItem.
  try {
    const plaintext = decryptLegacyCtr(hexToBytes(encryptionKeyHex), value);
    sessionCache.set(key, plaintext);
    return plaintext;
  } catch (error) {
    warn('could not decrypt the stored session', error);
    reporter.report(error, 'decrypt');
    trackKeychainError('read', keychainCode(error));
    return null;
  }
}

// A plaintext session is only ever written or read in development builds
// (simulator and dev client), where the keychain can throw on an unsigned
// build. A release build never writes one and deletes any it finds.
export const secureSessionStorage = {
  async getItem(key: string) {
    // The cache holds the newest session this app run has read or written. It
    // wins over storage: when a Keychain write failed, storage holds nothing
    // or an older session whose refresh token was already used, and returning
    // either would sign the person out.
    const cached = sessionCache.get(key);
    if (cached !== null) return cached;
    const stored = await AsyncStorage.getItem(key);
    if (!stored) return null;
    if (stored.startsWith('{')) {
      if (!__DEV__) {
        warn('removed a plaintext session in a release build');
        await AsyncStorage.removeItem(key);
        return null;
      }
      // Check before SecureStore, which can hang on an unsigned simulator build.
      // The next setItem overwrites this with ciphertext once the keychain works.
      sessionCache.set(key, stored);
      return stored;
    }
    return decrypt(key, stored);
  },
  async setItem(key: string, value: string) {
    try {
      // encrypt() writes the new key to SecureStore first. If that fails, it
      // throws before we reach AsyncStorage, so the old key+ciphertext pair
      // stays intact (never a new ciphertext without a matching key).
      const encrypted = await encrypt(key, value);
      await AsyncStorage.setItem(key, encrypted);
      sessionCache.set(key, value);
    } catch (error) {
      reporter.report(error, 'set');
      trackKeychainError('write', keychainCode(error));
      // The in-memory cache keeps the session alive for this app lifetime even
      // when persisting failed. On next launch the user may need to sign in,
      // but during this session they stay signed in.
      if (!__DEV__) return;
      warn('keychain unavailable, storing the session in plaintext (development only)', error);
      await AsyncStorage.setItem(key, value);
      sessionCache.set(key, value);
    }
  },
  async removeItem(key: string) {
    sessionCache.delete(key);
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key).catch(() => {});
  },
};
