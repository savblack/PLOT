import assert from 'node:assert/strict';
import test from 'node:test';
import { membershipState, membershipDate, MEMBERSHIP_FEATURE_PATHS, canResubscribe } from '../../membership.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';
import { CUSTOM_LOOKS_ENABLED, MEDIA_CATALOG_ENABLED } from '../../features.js';

const member = { isPremium: true, canManage: true };

test('the membership state follows the subscription, most urgent first', () => {
  assert.equal(membershipState({ status: 'active' }, member), 'active');
  assert.equal(membershipState({ status: 'trialing' }, member), 'trial');
  assert.equal(membershipState({ status: 'active', cancelAtPeriodEnd: true }, member), 'ending');
  assert.equal(membershipState({ status: 'trialing', cancelAtPeriodEnd: true }, member), 'ending');
  assert.equal(membershipState({ status: 'past_due', cancelAtPeriodEnd: true }, member), 'attention');
  assert.equal(membershipState({ status: 'unpaid' }, member), 'attention');
  assert.equal(membershipState(null, member), 'active');
});

test('Premium given by Plot is its own state, and a Free viewer has none', () => {
  assert.equal(membershipState({ status: 'active' }, { isPremium: true, canManage: false }), 'granted');
  assert.equal(membershipState({ status: 'canceled' }, { isPremium: false, canManage: true }), null);
  assert.equal(membershipState(null, { isPremium: false, canManage: false }), null);
});

test('the period end is written out in US date order, or left out', () => {
  assert.equal(membershipDate({ periodEnd: '2027-06-19T12:00:00Z' }), 'June 19, 2027');
  assert.equal(membershipDate({ periodEnd: null }), null);
  assert.equal(membershipDate({ periodEnd: 'not a date' }), null);
  assert.equal(membershipDate(null), null);
});

test('every row of the plans page Premium card has somewhere to go in the app, unless its page is hidden', () => {
  // Themes follow CUSTOM_LOOKS_ENABLED in features.js: while it is off that row
  // has no path, so the membership card leaves it out.
  // Books and games follow their own switch (MEDIA_CATALOG_ENABLED) the same way.
  const hidden = [...(CUSTOM_LOOKS_ENABLED ? [] : ['customise']), ...(MEDIA_CATALOG_ENABLED ? [] : ['track'])];
  for (const row of PLANS_PAGE.premiumCard) {
    if (hidden.includes(row.icon)) assert.equal(MEMBERSHIP_FEATURE_PATHS[row.icon], undefined, row.icon);
    else assert.ok(MEMBERSHIP_FEATURE_PATHS[row.icon]?.startsWith('/'), row.icon);
  }
  assert.equal(Object.values(MEMBERSHIP_FEATURE_PATHS).includes('/settings/themes'), CUSTOM_LOOKS_ENABLED);
});

test('a lapsed member is offered Premium again, and nobody else is', () => {
  const lapsed = { isPremium: false, canManage: true };
  assert.equal(canResubscribe({ status: 'canceled' }, lapsed), true);
  assert.equal(canResubscribe({ status: 'incomplete_expired' }, lapsed), true);
  assert.equal(canResubscribe(null, lapsed), true);
  // A payment that needs attention is fixed in the portal, not by paying twice.
  assert.equal(canResubscribe({ status: 'past_due' }, lapsed), false);
  assert.equal(canResubscribe({ status: 'unpaid' }, lapsed), false);
  // A member, or someone who never had a subscription (they get the ordinary offer).
  assert.equal(canResubscribe({ status: 'active' }, { isPremium: true, canManage: true }), false);
  assert.equal(canResubscribe(null, { isPremium: false, canManage: false }), false);
});
