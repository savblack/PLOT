import assert from 'node:assert/strict';
import test from 'node:test';

import { offersFromTmdb, formatOfferPrice, networksFromDetails, regionDisplayName, providerServiceName, groupOffersByService, oneOfferPerService } from '../../availability.js';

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

test('providerServiceName strips a plan or ad tier and keeps a free service whole', () => {
  assert.equal(providerServiceName('Amazon Prime Video with Ads'), 'Amazon Prime Video');
  assert.equal(providerServiceName('Amazon Prime Video Free with Ads'), 'Amazon Prime Video');
  assert.equal(providerServiceName('Netflix Standard with Ads'), 'Netflix');
  assert.equal(providerServiceName('Pluto TV'), 'Pluto TV');
  assert.equal(providerServiceName(null), '');
});

test('groupOffersByService folds Prime Video tiers into one, shown under its plain name', () => {
  // Ids and names from signupLinks.js (TMDB US /watch/providers, 2026-12-04).
  const offers = offersFromTmdb({
    flatrate: [
      { provider_id: 2100, provider_name: 'Amazon Prime Video with Ads', logo_path: '/ads.png' },
      { provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: '/prime.png' },
    ],
    ads: [{ provider_id: 613, provider_name: 'Amazon Prime Video Free with Ads', logo_path: '/free.png' }],
  });
  const groups = groupOffersByService(offers);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].offer.providerId, 9);
  assert.equal(groups[0].offer.providerName, 'Amazon Prime Video');
  assert.deepEqual(groups[0].ids, [2100, 9, 613]);
  assert.deepEqual(oneOfferPerService(offers).map((o) => o.providerName), ['Amazon Prime Video']);
});

test('oneOfferPerService keeps an ad tier that stands alone, and keeps different services apart', () => {
  const offer = (providerId, providerName) => ({ providerId, providerName });
  assert.deepEqual(
    oneOfferPerService([offer(-1, 'Service with Ads'), offer(-2, 'Other'), offer(-3, 'Pluto TV')]).map((o) => o.providerName),
    ['Service with Ads', 'Other', 'Pluto TV'],
  );
  assert.deepEqual(oneOfferPerService(null), []);
});
