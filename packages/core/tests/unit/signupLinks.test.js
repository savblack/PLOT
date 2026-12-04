import assert from 'node:assert/strict';
import test from 'node:test';

import { SIGNUP_SERVICES, signupLinkFor, signupLinkClickProps } from '../../signupLinks.js';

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
const picked = (...ids) => ids.map((id) => ({ id }));

test('every shipped program link is https and carries that region\'s Amazon tag', () => {
  const tags = { US: 'theplot0f-20', AU: 'theplot0c-22' };
  for (const [region, services] of Object.entries(SIGNUP_SERVICES)) {
    assert.ok(tags[region], `no expected tag for ${region}`);
    for (const entry of services) {
      const url = new URL(entry.url);
      assert.equal(url.protocol, 'https:');
      assert.equal(url.searchParams.get('tag'), tags[region]);
      assert.ok(entry.providerIds.length > 0 && entry.providerIds.every(Number.isInteger));
    }
  }
});

test('regions without a program show nothing with the shipped catalog', () => {
  assert.equal(signupLinkFor({ offer: sub(9001), streamingProviders: picked(1), region: 'GB' }), null);
});

test('a service the title streams on that the person has not picked gets a link', () => {
  assert.deepEqual(
    signupLinkFor({ offer: sub(9003), streamingProviders: picked(9001), region: 'US', catalog }),
    { service: 'Stream B', providerId: 9003, url: 'https://example.test/b' },
  );
});

test('every plan of a service opens the same sign-up link', () => {
  const a = signupLinkFor({ offer: sub(9001), streamingProviders: picked(1), region: 'US', catalog });
  const b = signupLinkFor({ offer: sub(9002), streamingProviders: picked(1), region: 'US', catalog });
  assert.equal(a.url, b.url);
  assert.equal(a.service, 'Stream A');
});

test('no link for someone who has not picked any services', () => {
  assert.equal(signupLinkFor({ offer: sub(9003), streamingProviders: [], region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: sub(9003), streamingProviders: null, region: 'US', catalog }), null);
});

test('picking any plan of a service counts as having it', () => {
  assert.equal(signupLinkFor({ offer: sub(9001), streamingProviders: picked(9002), region: 'US', catalog }), null);
});

test('only subscription offers get a link, not rent, buy or free', () => {
  for (const offerType of ['Rent', 'Buy', 'Free', 'Free with ads']) {
    assert.equal(signupLinkFor({ offer: { providerId: 9003, offerType }, streamingProviders: picked(1), region: 'US', catalog }), null);
  }
});

test('services without a program, other regions and non-https links get no link', () => {
  assert.equal(signupLinkFor({ offer: sub(1234), streamingProviders: picked(1), region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: sub(9003), streamingProviders: picked(1), region: 'GB', catalog }), null);
  assert.equal(signupLinkFor({ offer: sub(9003), streamingProviders: picked(1), region: null, catalog }), null);
  assert.equal(signupLinkFor({ offer: sub(9004), streamingProviders: picked(1), region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: null, streamingProviders: picked(1), region: 'US', catalog }), null);
});

test('accepts string ids and the iPhone offer shape', () => {
  const link = signupLinkFor({ offer: { provider_id: '9003', offerType: 'Subscription' }, streamingProviders: [{ id: '9001' }, { name: 'no id' }], region: 'US', catalog });
  assert.equal(link?.providerId, 9003);
});

test('signupLinkClickProps gives web and iPhone the same event shape', () => {
  assert.deepEqual(
    signupLinkClickProps({ link: { service: 'Stream B', providerId: 9003, url: 'https://example.test/b' }, tmdbId: '42', mediaType: 'movie', region: 'US' }),
    { service: 'Stream B', provider_id: 9003, tmdb_id: 42, media_type: 'movie', region: 'US' },
  );
});
