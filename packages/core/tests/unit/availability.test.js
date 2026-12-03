import assert from 'node:assert/strict';
import test from 'node:test';

import { offersFromTmdb, formatOfferPrice, fetchVerifiedAvailability, networksFromDetails, regionDisplayName, _resetVerifiedAvailability } from '../../availability.js';
import { configure } from '../../config.js';

const originalFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  _resetVerifiedAvailability();
  configure({ watchAvailabilityUrl: '', supabaseAnonKey: '' });
});

test('offersFromTmdb maps each TMDB offer bucket to its display offer type', () => {
  const offers = offersFromTmdb({
    flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/n.png' }],
    buy: [{ provider_id: 2, provider_name: 'Apple TV' }],
  });
  assert.deepEqual(offers, [
    { providerId: 8, providerName: 'Netflix', logoPath: '/n.png', offerType: 'Subscription', price: null, currency: null, providerUrl: null },
    { providerId: 2, providerName: 'Apple TV', logoPath: null, offerType: 'Buy', price: null, currency: null, providerUrl: null },
  ]);
});

test('offersFromTmdb returns an empty array for empty, missing, or absent region data', () => {
  assert.deepEqual(offersFromTmdb({}), []);
  assert.deepEqual(offersFromTmdb(), []);
  assert.deepEqual(offersFromTmdb(null), []);
});

test('formatOfferPrice formats a price in the given currency and locale', () => {
  assert.equal(formatOfferPrice(9.99, 'AUD', 'en-AU'), '$9.99');
});

test('formatOfferPrice qualifies a non-local currency with its ISO code', () => {
  assert.equal(formatOfferPrice(9.99, 'USD'), 'USD\u00A09.99');
});

test('formatOfferPrice returns null for a non-finite price or a missing currency', () => {
  assert.equal(formatOfferPrice(null, 'USD'), null);
  assert.equal(formatOfferPrice(NaN, 'USD'), null);
  assert.equal(formatOfferPrice(9.99, null), null);
});

test('formatOfferPrice falls back to a plain "price currency" string when Intl rejects the currency', () => {
  assert.equal(formatOfferPrice(5, 'NOTACURRENCY'), '5 NOTACURRENCY');
});

test('fetchVerifiedAvailability returns null without calling fetch when watchAvailabilityUrl is not configured', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return { ok: true, json: async () => ({}) }; };
  const result = await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' });
  assert.equal(result, null);
  assert.equal(called, false);
});

test('fetchVerifiedAvailability returns null when tmdbId or region is missing, even if configured', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  assert.equal(await fetchVerifiedAvailability({ mediaType: 'movie', region: 'US' }), null);
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie' }), null);
});

test('fetchVerifiedAvailability builds the request URL and auth headers from config, and returns verified data', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail', supabaseAnonKey: 'anon123' });
  let capturedUrl, capturedHeaders;
  globalThis.fetch = async (url, opts) => {
    capturedUrl = url;
    capturedHeaders = opts?.headers;
    return { ok: true, json: async () => ({ title_verified: true, offers: [{ providerId: 1 }] }) };
  };

  const result = await fetchVerifiedAvailability({ tmdbId: 42, mediaType: 'tv', region: 'GB' });

  assert.deepEqual(result, { title_verified: true, offers: [{ providerId: 1 }] });
  assert.equal(capturedUrl.toString(), 'https://example.test/avail?tmdb_id=42&media_type=tv&region=GB');
  assert.deepEqual(capturedHeaders, { Authorization: 'Bearer anon123', apikey: 'anon123' });
});

test('fetchVerifiedAvailability omits auth headers when no anon key is configured', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail', supabaseAnonKey: '' });
  let capturedHeaders;
  globalThis.fetch = async (url, opts) => {
    capturedHeaders = opts?.headers;
    return { ok: true, json: async () => ({ title_verified: true, offers: [] }) };
  };

  await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' });
  assert.deepEqual(capturedHeaders, {});
});

test('fetchVerifiedAvailability returns null when the response is not ok', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  globalThis.fetch = async () => ({ ok: false });
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' }), null);
});

test('fetchVerifiedAvailability returns null when title_verified is not exactly true', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ title_verified: false, offers: [] }) });
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' }), null);
});

test('fetchVerifiedAvailability returns null when offers is not an array', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ title_verified: true, offers: 'nope' }) });
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' }), null);
});

test('fetchVerifiedAvailability swallows a fetch rejection and returns null', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  globalThis.fetch = async () => { throw new Error('network down'); };
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' }), null);
});

test('networksFromDetails shapes TMDB networks like provider offers', () => {
  assert.deepEqual(
    networksFromDetails({ networks: [{ id: 41, name: 'TNT', logo_path: '/tnt.png' }, { id: 2, name: '' }] }),
    [{ providerId: 41, providerName: 'TNT', logoPath: '/tnt.png', offerType: 'Network', price: null, currency: null, providerUrl: null }],
  );
});

test('networksFromDetails returns an empty list when there are no networks', () => {
  assert.deepEqual(networksFromDetails(null), []);
  assert.deepEqual(networksFromDetails({}), []);
});

test('regionDisplayName spells out a region code', () => {
  assert.equal(regionDisplayName('AU'), 'Australia');
});

test('regionDisplayName rejects anything that is not a two-letter code', () => {
  assert.equal(regionDisplayName(null), null);
  assert.equal(regionDisplayName('australia'), null);
});

test('fetchVerifiedAvailability stops asking once the server says the partner is not configured', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: false, status: 503, json: async () => ({ configured: false, offers: [] }) };
  };
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' }), null);
  assert.equal(await fetchVerifiedAvailability({ tmdbId: 2, mediaType: 'movie', region: 'US' }), null);
  assert.equal(calls, 1);
});

test('fetchVerifiedAvailability keeps asking after other failures', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: false, status: 503, json: async () => ({ error: 'upstream' }) };
  };
  await fetchVerifiedAvailability({ tmdbId: 1, mediaType: 'movie', region: 'US' });
  await fetchVerifiedAvailability({ tmdbId: 2, mediaType: 'movie', region: 'US' });
  // 4 fetch calls: each call makes 2 (initial 503 + one retry).
  assert.equal(calls, 4);
});

/* ── Retry ──────────────────────────────────────────────────────────────── */

test('fetchVerifiedAvailability retries once on a 429 and succeeds', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 429 };
    return { ok: true, json: async () => ({ title_verified: true, offers: [{ providerId: 1 }] }) };
  };
  const result = await fetchVerifiedAvailability({ tmdbId: 100, mediaType: 'movie', region: 'US' });
  assert.deepEqual(result, { title_verified: true, offers: [{ providerId: 1 }] });
  assert.equal(calls, 2);
});

test('fetchVerifiedAvailability does not retry a 404', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return { ok: false, status: 404 }; };
  const result = await fetchVerifiedAvailability({ tmdbId: 101, mediaType: 'movie', region: 'US' });
  assert.equal(result, null);
  assert.equal(calls, 1);
});

test('fetchVerifiedAvailability retries on a network error and succeeds', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) throw new Error('network');
    return { ok: true, json: async () => ({ title_verified: true, offers: [] }) };
  };
  const result = await fetchVerifiedAvailability({ tmdbId: 102, mediaType: 'movie', region: 'US' });
  assert.deepEqual(result, { title_verified: true, offers: [] });
  assert.equal(calls, 2);
});

/* ── Cache and de-duplication ───────────────────────────────────────────── */

test('fetchVerifiedAvailability caches a verified result and returns it on the next call', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  const data = { title_verified: true, offers: [{ providerId: 8 }] };
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => data }; };

  const first = await fetchVerifiedAvailability({ tmdbId: 200, mediaType: 'movie', region: 'US' });
  assert.deepEqual(first, data);
  assert.equal(calls, 1);

  const second = await fetchVerifiedAvailability({ tmdbId: 200, mediaType: 'movie', region: 'US' });
  assert.deepEqual(second, data);
  assert.equal(calls, 1); // No new fetch
});

test('fetchVerifiedAvailability does not cache a null result', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 400 };
    return { ok: true, json: async () => ({ title_verified: true, offers: [] }) };
  };

  const first = await fetchVerifiedAvailability({ tmdbId: 201, mediaType: 'movie', region: 'US' });
  assert.equal(first, null);
  // 400 is not retryable, so just 1 call.
  assert.equal(calls, 1);

  const second = await fetchVerifiedAvailability({ tmdbId: 201, mediaType: 'movie', region: 'US' });
  assert.deepEqual(second, { title_verified: true, offers: [] });
  // A new network call was made.
  assert.equal(calls, 2);
});

test('fetchVerifiedAvailability de-duplicates concurrent requests for the same title', async () => {
  configure({ watchAvailabilityUrl: 'https://example.test/avail' });
  let calls = 0;
  const data = { title_verified: true, offers: [] };
  globalThis.fetch = async () => { calls++; return { ok: true, json: async () => data }; };

  const [a, b] = await Promise.all([
    fetchVerifiedAvailability({ tmdbId: 300, mediaType: 'tv', region: 'AU' }),
    fetchVerifiedAvailability({ tmdbId: 300, mediaType: 'tv', region: 'AU' }),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, data);
  assert.deepEqual(b, data);
});
