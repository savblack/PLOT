import assert from 'node:assert/strict';
import test from 'node:test';

import { PREMIUM_PLANS, FREE_CUSTOM_LIST_CAP, isPremiumProfile, canCreateCustomList, friendlyPremiumError } from '../../premium.js';

test('FREE_CUSTOM_LIST_CAP is 5', () => {
  assert.equal(FREE_CUSTOM_LIST_CAP, 5);
});

test('PREMIUM_PLANS exposes the monthly and yearly plan labels and is frozen', () => {
  assert.deepEqual(PREMIUM_PLANS, {
    monthly: { id: 'monthly', label: 'US$3/mo', amount: 3, currency: 'USD' },
    yearly: { id: 'yearly', label: 'US$24/yr', amount: 24, currency: 'USD' },
  });
  assert.ok(Object.isFrozen(PREMIUM_PLANS));
  assert.ok(Object.isFrozen(PREMIUM_PLANS.monthly));
  assert.ok(Object.isFrozen(PREMIUM_PLANS.yearly));
  assert.throws(() => { PREMIUM_PLANS.monthly = 'x'; }, TypeError);
});

test('isPremiumProfile reads is_premium truthily and handles a missing profile', () => {
  assert.equal(isPremiumProfile({ is_premium: true }), true);
  assert.equal(isPremiumProfile({ is_premium: false }), false);
  assert.equal(isPremiumProfile({}), false);
  assert.equal(isPremiumProfile(null), false);
  assert.equal(isPremiumProfile(undefined), false);
});

test('isPremiumProfile coerces any truthy is_premium value to true', () => {
  assert.equal(isPremiumProfile({ is_premium: 'yes' }), true);
});

test('canCreateCustomList allows Premium extras (members and the 14 days) regardless of how many lists they have', () => {
  assert.equal(canCreateCustomList(100, true), true);
});

test('canCreateCustomList holds the free five when extras are off or not known yet', () => {
  assert.equal(canCreateCustomList(5, false), false);
  assert.equal(canCreateCustomList(5, null), false);
  assert.equal(canCreateCustomList(5, undefined), false);
  // A profile object is not an answer: only premiumExtrasOn's true lifts the cap.
  assert.equal(canCreateCustomList(5, /** @type {any} */ ({ is_premium: true })), false);
});

test('canCreateCustomList enforces the free cap by list count for non-premium profiles', () => {
  assert.equal(canCreateCustomList(0, null), true);
  assert.equal(canCreateCustomList(2, null), true);
  assert.equal(canCreateCustomList(3, null), true);
  assert.equal(canCreateCustomList(4, null), true);
  assert.equal(canCreateCustomList(5, null), false);
  assert.equal(canCreateCustomList(6, null), false);
});

test('friendlyPremiumError translates the premium_required code and passes other messages through', () => {
  assert.equal(friendlyPremiumError('premium_required'), 'This is a Plot Premium feature. Upgrade from Settings to unlock it.');
  assert.equal(friendlyPremiumError('some_other_error'), 'some_other_error');
  assert.equal(friendlyPremiumError(undefined), undefined);
  assert.equal(friendlyPremiumError(null), null);
});
