import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fetchFromTMDBResolved,
  retryDelayFor,
  _resetTmdbCache,
} from '../../tmdb.js';
import { configure } from '../../config.js';

/* ── Helpers ────────────────────────────────────────────────────────────── */

const originalFetch = globalThis.fetch;
const originalError = console.error;

const makeResponse = (status, body = null, retryAfter = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => (name === 'Retry-After' ? retryAfter : null) },
  json: async () => body,
});

const setup = () => {
  _resetTmdbCache();
  configure({ tmdbProxyUrl: 'https://proxy.test' });
  console.error = () => {};
};

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  console.error = originalError;
  _resetTmdbCache();
  configure({ tmdbProxyUrl: '' });
});

/** No-jitter, no-sleep options so assertions are deterministic. */
const instant = () => {
  const sleepCalls = [];
  return {
    sleepCalls,
    opts: {
      sleepFn: (ms) => { sleepCalls.push(ms); return Promise.resolve(); },
      jitterFn: (ms) => ms,
    },
  };
};

/* ── retryDelayFor ──────────────────────────────────────────────────────── */

test('retryDelayFor returns the fallback for a non-429 status', () => {
  assert.equal(retryDelayFor(makeResponse(503), 500), 500);
});

test('retryDelayFor returns the fallback when no Retry-After header is present on a 429', () => {
  assert.equal(retryDelayFor(makeResponse(429), 400), 400);
});

test('retryDelayFor honours a numeric Retry-After header on a 429 when it exceeds the fallback', () => {
  assert.equal(retryDelayFor(makeResponse(429, null, '3'), 400), 3000);
});

test('retryDelayFor keeps the fallback when Retry-After is shorter', () => {
  assert.equal(retryDelayFor(makeResponse(429, null, '0.1'), 400), 400);
});

/* ── Retry on 429/502/503/504 ───────────────────────────────────────────── */

test('retries once on 429 and succeeds on the second attempt', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1 ? makeResponse(429) : makeResponse(200, { id: 1 });
  };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/1', {}, opts);

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, { id: 1 });
  assert.equal(calls, 2);
  assert.equal(sleepCalls.length, 1);
  assert.equal(sleepCalls[0], 400); // RETRY_DELAYS[0]
});

test('retries on 502 and 503', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return makeResponse(502);
    if (calls === 2) return makeResponse(503);
    return makeResponse(200, { ok: true });
  };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/2', {}, opts);

  assert.equal(result.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(sleepCalls, [400, 1200]);
});

test('retries on 504', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1 ? makeResponse(504) : makeResponse(200, { id: 3 });
  };
  const { opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/3', {}, opts);

  assert.equal(result.ok, true);
  assert.equal(calls, 2);
});

/* ── 403: at most one retry ─────────────────────────────────────────────── */

test('a 403 gets exactly one retry', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(403); };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/4', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  // 2 attempts: initial + 1 retry
  assert.equal(calls, 2);
  assert.equal(sleepCalls.length, 1);
});

test('a 403 that succeeds on retry returns the data', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1 ? makeResponse(403) : makeResponse(200, { saved: true });
  };
  const { opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/5', {}, opts);

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, { saved: true });
});

/* ── Non-retryable 4xx ──────────────────────────────────────────────────── */

test('does NOT retry on 400', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(400); };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/6', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.retryable, false);
  assert.equal(calls, 1);
  assert.equal(sleepCalls.length, 0);
});

test('does NOT retry on 401', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(401); };
  const { opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/7', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(calls, 1);
});

test('does NOT retry on 404', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(404); };
  const { opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/8', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
  assert.equal(calls, 1);
});

/* ── Network errors ─────────────────────────────────────────────────────── */

test('retries on a network error and succeeds', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) throw new Error('fetch failed');
    return makeResponse(200, { recovered: true });
  };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/9', {}, opts);

  assert.equal(result.ok, true);
  assert.equal(calls, 2);
  assert.equal(sleepCalls.length, 1);
});

test('exhausting retries on network errors returns retryable: true', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('offline'); };
  const { opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/10', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(result.retryable, true);
  assert.equal(calls, 3); // 1 initial + 2 retries
});

/* ── Retry-After honoured ───────────────────────────────────────────────── */

test('a 429 with Retry-After uses that delay when it exceeds the fallback', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1
      ? makeResponse(429, null, '2') // Retry-After: 2 seconds
      : makeResponse(200, { ok: true });
  };
  const { sleepCalls, opts } = instant();

  await fetchFromTMDBResolved('/movie/11', {}, opts);

  assert.equal(sleepCalls[0], 2000); // 2s > 400ms fallback
});

/* ── Jitter ─────────────────────────────────────────────────────────────── */

test('jitter is applied to retry delays when using the default jitterFn', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls <= 2 ? makeResponse(503) : makeResponse(200, { ok: true });
  };
  const sleepCalls = [];
  const result = await fetchFromTMDBResolved('/movie/12', {}, {
    sleepFn: (ms) => { sleepCalls.push(ms); return Promise.resolve(); },
    // Use the real jitterFn (the default).
  });

  assert.equal(result.ok, true);
  assert.equal(sleepCalls.length, 2);
  // With ±25% jitter on [400, 1200]: first ∈ [300, 500], second ∈ [900, 1500].
  assert.ok(sleepCalls[0] >= 280 && sleepCalls[0] <= 520, `first delay ${sleepCalls[0]} out of jitter range`);
  assert.ok(sleepCalls[1] >= 880 && sleepCalls[1] <= 1520, `second delay ${sleepCalls[1]} out of jitter range`);
});

/* ── Total delay cap ────────────────────────────────────────────────────── */

test('gives up instead of exceeding the total delay cap', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(429, null, '10'); };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/13', {}, opts);

  assert.equal(result.ok, false);
  assert.equal(result.status, 429);
  // First retry delay: Retry-After 10s = 10000ms > MAX_TOTAL_RETRY_MS (5000),
  // so no retry happens.
  assert.equal(calls, 1);
  assert.equal(sleepCalls.length, 0);
});

test('allows retries that fit within the total delay cap', async () => {
  setup();
  let calls = 0;
  // Each 429 returns Retry-After: 2 (2000ms). Two retries = 4000ms < 5000ms cap.
  globalThis.fetch = async () => {
    calls++;
    return calls <= 2
      ? makeResponse(429, null, '2')
      : makeResponse(200, { ok: true });
  };
  const { sleepCalls, opts } = instant();

  const result = await fetchFromTMDBResolved('/movie/14', {}, opts);

  assert.equal(result.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(sleepCalls, [2000, 2000]);
});

/* ── Cache ──────────────────────────────────────────────────────────────── */

test('a successful response is returned from cache on the next call', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(200, { cached: true }); };
  const { opts } = instant();

  const first = await fetchFromTMDBResolved('/movie/15', {}, opts);
  assert.equal(calls, 1);

  const second = await fetchFromTMDBResolved('/movie/15', {}, opts);
  assert.equal(calls, 1); // No new fetch
  assert.deepEqual(first, second);
});

test('a failed response is NOT cached', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls <= 3 ? makeResponse(500) : makeResponse(200, { recovered: true });
  };
  const { opts } = instant();

  const first = await fetchFromTMDBResolved('/movie/16', {}, opts);
  assert.equal(first.ok, false);
  // 3 attempts (all 500) exhaust retries.

  const second = await fetchFromTMDBResolved('/movie/16', {}, opts);
  assert.equal(second.ok, true);
  // A new network call was made, not a cached failure.
  assert.ok(calls > 3);
});

/* ── In-flight de-duplication ───────────────────────────────────────────── */

test('concurrent calls for the same endpoint share one network request', async () => {
  setup();
  let calls = 0;
  globalThis.fetch = async () => { calls++; return makeResponse(200, { shared: true }); };
  const { opts } = instant();

  const [a, b] = await Promise.all([
    fetchFromTMDBResolved('/movie/17', {}, opts),
    fetchFromTMDBResolved('/movie/17', {}, opts),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.equal(a.ok, true);
});
