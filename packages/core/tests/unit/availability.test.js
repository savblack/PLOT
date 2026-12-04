import assert from 'node:assert/strict';
import test from 'node:test';

import { offersFromTmdb, formatOfferPrice, networksFromDetails, regionDisplayName } from '../../availability.js';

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

test('offersFromTmdb leaves out Amazon MX Player', () => {
  // Ids and names as TMDB's US /watch/providers lists give them (2026-12-04).
  const offers = offersFromTmdb({
    flatrate: [{ provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: '/a.png' }],
    ads: [{ provider_id: 1898, provider_name: 'Amazon MX Player', logo_path: '/b.png' }],
  });
  assert.deepEqual(offers.map((offer) => offer.providerId), [9]);
});
