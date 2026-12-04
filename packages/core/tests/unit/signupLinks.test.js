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

const offer = (providerId, offerType = 'Subscription') => ({ providerId, offerType });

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
  assert.equal(signupLinkFor({ offer: offer(9001), region: 'GB' }), null);
});

test('a service with a program gets a link', () => {
  assert.deepEqual(
    signupLinkFor({ offer: offer(9003), region: 'US', catalog }),
    { service: 'Stream B', providerId: 9003, url: 'https://example.test/b' },
  );
});

test('every plan of a service opens the same sign-up link', () => {
  const a = signupLinkFor({ offer: offer(9001), region: 'US', catalog });
  const b = signupLinkFor({ offer: offer(9002, 'Free with ads'), region: 'US', catalog });
  assert.equal(a.url, b.url);
  assert.equal(a.service, 'Stream A');
});

test('subscription, free and free-with-ads chips get a link; rent and buy do not', () => {
  for (const offerType of ['Subscription', 'Free', 'Free with ads']) {
    assert.ok(signupLinkFor({ offer: offer(9003, offerType), region: 'US', catalog }), offerType);
  }
  for (const offerType of ['Rent', 'Buy']) {
    assert.equal(signupLinkFor({ offer: offer(9003, offerType), region: 'US', catalog }), null, offerType);
  }
});

test('services without a program, other regions and non-https links get no link', () => {
  assert.equal(signupLinkFor({ offer: offer(1234), region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: offer(9003), region: 'GB', catalog }), null);
  assert.equal(signupLinkFor({ offer: offer(9003), region: null, catalog }), null);
  assert.equal(signupLinkFor({ offer: offer(9004), region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: null, region: 'US', catalog }), null);
});

test('accepts string ids and the iPhone offer shape', () => {
  const link = signupLinkFor({ offer: { provider_id: '9003', offerType: 'Subscription' }, region: 'US', catalog });
  assert.equal(link?.providerId, 9003);
});

test('signupLinkClickProps gives web and iPhone the same event shape', () => {
  assert.deepEqual(
    signupLinkClickProps({ link: { service: 'Stream B', providerId: 9003, url: 'https://example.test/b' }, tmdbId: '42', mediaType: 'movie', region: 'US' }),
    { service: 'Stream B', provider_id: 9003, tmdb_id: 42, media_type: 'movie', region: 'US' },
  );
});
