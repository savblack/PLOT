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
    { service: 'Stream A', nameSuffix: 'Store Channel', url: 'https://example.test/a/addons' },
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
      assert.ok(entry.nameSuffix || (entry.providerIds.length > 0 && entry.providerIds.every(Number.isInteger)));
    }
  }
});

test('regions without a program show nothing with the shipped catalog', () => {
  assert.equal(signupLinkFor({ offer: offer(9001), region: 'GB' }), null);
});

test('a service with a program gets a link', () => {
  assert.deepEqual(
    signupLinkFor({ offer: offer(9003), region: 'US', catalog }),
    { service: 'Stream B', via: null, opens: 'Stream B', providerId: 9003, url: 'https://example.test/b' },
  );
});

test('every plan of a service opens the same sign-up link', () => {
  const a = signupLinkFor({ offer: offer(9001), region: 'US', catalog });
  const b = signupLinkFor({ offer: offer(9002, 'Free with ads'), region: 'US', catalog });
  assert.equal(a.url, b.url);
  assert.equal(a.service, 'Stream A');
});

test('every offer type gets a link, rent and buy included', () => {
  for (const offerType of ['Subscription', 'Free', 'Free with ads', 'Rent', 'Buy']) {
    assert.ok(signupLinkFor({ offer: offer(9003, offerType), region: 'US', catalog }), offerType);
  }
});

test('an add-on matched by name signs up for the add-on through its store', () => {
  assert.deepEqual(
    signupLinkFor({ offer: { providerId: 7001, providerName: 'Show Box store channel ', offerType: 'Subscription' }, region: 'US', catalog }),
    { service: 'Show Box', via: 'Stream A', opens: 'Stream A', providerId: 7001, url: 'https://example.test/a/addons' },
  );
  assert.equal(signupLinkFor({ offer: { providerId: 7002, providerName: 'Store Channel', offerType: 'Subscription' }, region: 'US', catalog }), null);
  assert.equal(signupLinkFor({ offer: { providerId: 7003, provider_name: 'Channel Four', offerType: 'Subscription' }, region: 'US', catalog }), null);
});

test('Prime Video, its rent and buy store and its add-ons all match in the US', () => {
  // Names and ids as TMDB's US /watch/providers lists give them (2026-12-04).
  assert.equal(signupLinkFor({ offer: { providerId: 9, providerName: 'Amazon Prime Video' }, region: 'US' })?.url, 'https://www.amazon.com/prime?tag=theplot0f-20');
  assert.equal(signupLinkFor({ offer: { providerId: 10, providerName: 'Amazon Video', offerType: 'Rent' }, region: 'US' })?.service, 'Prime Video');
  const addOn = signupLinkFor({ offer: { providerId: 582, providerName: 'Paramount+ Amazon Channel' }, region: 'US' });
  assert.equal(addOn?.service, 'Paramount+');
  assert.equal(addOn?.via, 'Prime Video');
  assert.equal(addOn?.opens, 'Prime Video');
  assert.equal(new URL(addOn.url).searchParams.get('tag'), 'theplot0f-20');
  assert.equal(signupLinkFor({ offer: { providerId: 8, providerName: 'Netflix' }, region: 'US' }), null);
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
