// Covers the retry/cache/classify/reporter logic in
// apps/mobile/lib/secureStoreRetry.js. Like the sessionCipher tests, it lives
// here because the module has no React Native imports and runs under node --test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyKeychainError,
  isRetryable,
  withRetry,
  createSessionCache,
  createErrorReporter,
} from '../../../../apps/mobile/lib/secureStoreRetry.js';

// --- classifyKeychainError ---------------------------------------------------

test('classifies errSecMissingEntitlement (-34018) by code', () => {
  const err = new Error(
    "FunctionCallException: Calling the 'setValueWithKeyAsync' function has failed " +
    '... Caused by: KeyChainException: A required entitlement is not present. ' +
    '(SecureStoreModule.swift:123) code: -34018',
  );
  assert.equal(classifyKeychainError(err), 'missing_entitlement');
});

test('classifies errSecMissingEntitlement by name in message', () => {
  assert.equal(
    classifyKeychainError(new Error('MissingEntitlement from Keychain')),
    'missing_entitlement',
  );
});

test('classifies errSecInteractionNotAllowed (-25308) by code', () => {
  assert.equal(
    classifyKeychainError(new Error('Keychain error -25308')),
    'interaction_not_allowed',
  );
});

test('classifies errSecInteractionNotAllowed by name', () => {
  assert.equal(
    classifyKeychainError(new Error('InteractionNotAllowed: device locked')),
    'interaction_not_allowed',
  );
});

test('classifies unknown errors as other', () => {
  assert.equal(classifyKeychainError(new Error('Something else')), 'other');
  assert.equal(classifyKeychainError(null), 'other');
  assert.equal(classifyKeychainError(undefined), 'other');
  assert.equal(classifyKeychainError('string error'), 'other');
});

// --- isRetryable -------------------------------------------------------------

test('missing_entitlement is not retryable', () => {
  assert.equal(isRetryable('missing_entitlement'), false);
});

test('interaction_not_allowed is retryable', () => {
  assert.equal(isRetryable('interaction_not_allowed'), true);
});

test('other is retryable', () => {
  assert.equal(isRetryable('other'), true);
});

// --- withRetry ---------------------------------------------------------------

test('returns the value on first success', async () => {
  const result = await withRetry(() => Promise.resolve('ok'));
  assert.equal(result, 'ok');
});

test('retries transient failures and succeeds', async () => {
  let calls = 0;
  const sleeps = [];
  const result = await withRetry(
    () => {
      calls++;
      if (calls < 3) throw new Error('Keychain error -25308');
      return Promise.resolve('recovered');
    },
    { maxAttempts: 3, baseDelayMs: 10, sleep: (ms) => { sleeps.push(ms); return Promise.resolve(); } },
  );
  assert.equal(result, 'recovered');
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [10, 20]); // 10 * 2^0, 10 * 2^1
});

test('does not retry missing-entitlement errors', async () => {
  let calls = 0;
  await assert.rejects(
    () => withRetry(
      () => { calls++; throw new Error('code: -34018'); },
      { maxAttempts: 3, sleep: () => Promise.resolve() },
    ),
    { message: 'code: -34018' },
  );
  assert.equal(calls, 1, 'should not have retried');
});

test('throws after exhausting all retry attempts', async () => {
  let calls = 0;
  await assert.rejects(
    () => withRetry(
      () => { calls++; throw new Error('transient'); },
      { maxAttempts: 3, sleep: () => Promise.resolve() },
    ),
    { message: 'transient' },
  );
  assert.equal(calls, 3);
});

test('single-attempt mode throws immediately', async () => {
  let calls = 0;
  await assert.rejects(
    () => withRetry(
      () => { calls++; throw new Error('fail'); },
      { maxAttempts: 1, sleep: () => Promise.resolve() },
    ),
  );
  assert.equal(calls, 1);
});

// --- createSessionCache ------------------------------------------------------

test('cache starts empty and returns null for unknown keys', () => {
  const cache = createSessionCache();
  assert.equal(cache.get('k'), null);
});

test('cache stores and retrieves values', () => {
  const cache = createSessionCache();
  cache.set('k', '{"session":true}');
  assert.equal(cache.get('k'), '{"session":true}');
});

test('cache overwrites previous value', () => {
  const cache = createSessionCache();
  cache.set('k', 'a');
  cache.set('k', 'b');
  assert.equal(cache.get('k'), 'b');
});

test('cache delete removes the entry', () => {
  const cache = createSessionCache();
  cache.set('k', 'a');
  cache.delete('k');
  assert.equal(cache.get('k'), null);
});

// --- createErrorReporter -----------------------------------------------------

test('reports the first error of each kind+action', () => {
  const reported = [];
  const r = createErrorReporter((error, props) => reported.push({ error, props }));

  assert.equal(r.report(new Error('-34018'), 'get'), true);
  assert.equal(reported.length, 1);
  assert.equal(reported[0].props.keychain_error_kind, 'missing_entitlement');
  assert.equal(reported[0].props.action, 'get');
  assert.equal(reported[0].props.surface, 'secure_storage');
});

test('deduplicates by kind+action', () => {
  const reported = [];
  const r = createErrorReporter((error, props) => reported.push(props));

  r.report(new Error('-34018'), 'get');
  r.report(new Error('-34018'), 'get'); // same kind+action: suppressed
  assert.equal(reported.length, 1);
});

test('reports different kinds separately', () => {
  const reported = [];
  const r = createErrorReporter((error, props) => reported.push(props));

  r.report(new Error('-34018'), 'get');  // missing_entitlement:get
  r.report(new Error('-25308'), 'get');  // interaction_not_allowed:get
  assert.equal(reported.length, 2);
});

test('reports same kind on different actions separately', () => {
  const reported = [];
  const r = createErrorReporter((error, props) => reported.push(props));

  r.report(new Error('-34018'), 'get');
  r.report(new Error('-34018'), 'set');
  assert.equal(reported.length, 2);
});

test('classifies the expo-secure-store missing-entitlement message seen in PostHog', () => {
  const err = new Error("Calling the 'setValueWithKeyAsync' function has failed\n→ Caused by: KeyChainException: A required entitlement is not present.");
  assert.equal(classifyKeychainError(err), 'missing_entitlement');
});

test('classifies the iOS "User interaction is not allowed" message', () => {
  assert.equal(classifyKeychainError(new Error('User interaction is not allowed.')), 'interaction_not_allowed');
});
