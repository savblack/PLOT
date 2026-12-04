import assert from 'node:assert/strict';
import test from 'node:test';

import { SIGNUP_SERVICES, signupLinksFor, signupLinkClickProps } from '../../signupLinks.js';

// Provider ids here are synthetic stand-ins for the logic under test, not
// real TMDB watch-provider ids.
const catalog = {
  US: [
    { service: 'Stream A', providerIds: [9001, 9002], url: 'https://example.test/a?ref=plot' },
    { service: 'Stream B', providerIds: [9003], url: 'https://example.test/b' },
    { service: 'Stream C', providerIds: [9004], url: 'http://example.test/insecure' },
  ],
};

const sub = (providerId) => ({ providerId, offerType: 'Subscription' });

test('ships with no approved programs, so nothing shows yet', () => {
  assert.deepEqual(SIGNUP_SERVICES.US, []);
  assert.deepEqual(signupLinksFor({ offers: [sub(9001)], streamingProviders: [{ id: 1 }], region: 'US' }), []);
});

test('offers a service the title streams on that the person has not picked', () => {
  assert.deepEqual(
    signupLinksFor({ offers: [sub(9003)], streamingProviders: [{ id: 9001 }], region: 'US', catalog }),
    [{ service: 'Stream B', providerId: 9003, url: 'https://example.test/b' }],
  );
});

test('no links for someone who has not picked any services', () => {
  assert.deepEqual(signupLinksFor({ offers: [sub(9003)], streamingProviders: [], region: 'US', catalog }), []);
  assert.deepEqual(signupLinksFor({ offers: [sub(9003)], streamingProviders: null, region: 'US', catalog }), []);
});

test('picking any plan of a service counts as having it', () => {
  assert.deepEqual(signupLinksFor({ offers: [sub(9001)], streamingProviders: [{ id: 9002 }], region: 'US', catalog }), []);
});

test('only subscription offers get a link, not rent, buy or free', () => {
  const offers = ['Rent', 'Buy', 'Free', 'Free with ads'].map((offerType) => ({ providerId: 9003, offerType }));
  assert.deepEqual(signupLinksFor({ offers, streamingProviders: [{ id: 1 }], region: 'US', catalog }), []);
});

test('one link per service, in the order the offers are listed', () => {
  const links = signupLinksFor({ offers: [sub(9003), sub(9001), sub(9002)], streamingProviders: [{ id: 1 }], region: 'US', catalog });
  assert.deepEqual(links.map((l) => l.service), ['Stream B', 'Stream A']);
});

test('services without a program, other regions and non-https links are skipped', () => {
  assert.deepEqual(signupLinksFor({ offers: [sub(1234)], streamingProviders: [{ id: 1 }], region: 'US', catalog }), []);
  assert.deepEqual(signupLinksFor({ offers: [sub(9003)], streamingProviders: [{ id: 1 }], region: 'GB', catalog }), []);
  assert.deepEqual(signupLinksFor({ offers: [sub(9003)], streamingProviders: [{ id: 1 }], region: null, catalog }), []);
  assert.deepEqual(signupLinksFor({ offers: [sub(9004)], streamingProviders: [{ id: 1 }], region: 'US', catalog }), []);
});

test('accepts string ids and the iPhone offer shape', () => {
  const links = signupLinksFor({ offers: [{ provider_id: '9003', offerType: 'Subscription' }], streamingProviders: [{ id: '9001' }, { name: 'no id' }], region: 'US', catalog });
  assert.deepEqual(links.map((l) => l.providerId), [9003]);
});

test('signupLinkClickProps gives web and iPhone the same event shape', () => {
  assert.deepEqual(
    signupLinkClickProps({ link: { service: 'Stream B', providerId: 9003, url: 'https://example.test/b' }, tmdbId: '42', mediaType: 'movie', region: 'US' }),
    { service: 'Stream B', provider_id: 9003, tmdb_id: 42, media_type: 'movie', region: 'US' },
  );
});
