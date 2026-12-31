import assert from 'node:assert/strict';
import test from 'node:test';
import { billingAccess, firstChargeWaitsUntil, loadPremiumEntitlement, readPremiumEntitlement, trialEligible, withEntitlement } from '../../billing.js';

test('billing controls require authoritative entitlement and relationship independently', () => {
  for (const status of [null, undefined, {}, { isPremium: false, canManage: false }, { isPremium: 'true', canManage: 'true' }]) {
    assert.deepEqual(billingAccess(status), { isPremium: false, canManage: false });
  }
  assert.deepEqual(billingAccess({ isPremium: false, canManage: true }), { isPremium: false, canManage: true });
  assert.deepEqual(billingAccess({ isPremium: true, canManage: false }), { isPremium: true, canManage: false });
  assert.deepEqual(billingAccess({ isPremium: true, canManage: true }), { isPremium: true, canManage: true });
});

test('entitlement reads the authenticated RPC without choosing another account', async () => {
  const client = { async rpc(...args) {
    assert.deepEqual(args, ['is_premium']);
    return { data: true, error: null };
  } };
  assert.equal(await loadPremiumEntitlement(client), true);
});

test('expired entitlement and unavailable entitlement never reuse a stale premium badge', async () => {
  for (const result of [{ data: false, error: null }, { data: true, error: new Error('offline') }, { data: null, error: null }]) {
    assert.equal(await loadPremiumEntitlement({ rpc: async () => result }), false);
  }
  assert.equal(await loadPremiumEntitlement({ rpc: async () => { throw new Error('network'); } }), false);
});

test('the trial is only promised to a signed-in viewer with no subscription on record', () => {
  // Never subscribed: the read succeeded and shows nothing.
  assert.equal(trialEligible({ isPremium: false, canManage: false, status: null, cancelAtPeriodEnd: false, periodEnd: null }), true);
  // A failed or pending read, or a signed-out visitor: say nothing about a trial.
  // The 14 days of everything are on: no card trial on top (cardTrial false).
  // A read from before that field existed is treated as today.
  assert.equal(trialEligible({ isPremium: false, canManage: false, status: null, cardTrial: false }), false);
  assert.equal(trialEligible({ isPremium: false, canManage: false, status: null, cardTrial: true }), true);
  assert.equal(trialEligible(null), false);
  assert.equal(trialEligible(undefined), false);
  assert.equal(trialEligible({}), false);
  // Subscribed now, or before: the server gives no second trial.
  assert.equal(trialEligible({ isPremium: true, canManage: true, status: 'active' }), false);
  assert.equal(trialEligible({ isPremium: true, canManage: true, status: 'trialing' }), false);
  assert.equal(trialEligible({ isPremium: false, canManage: true, status: 'canceled' }), false);
  // Any trace of a subscription is enough to stay quiet, even a mismatched one.
  assert.equal(trialEligible({ isPremium: false, canManage: false, status: 'canceled' }), false);
  assert.equal(trialEligible({ isPremium: false, canManage: true, status: null }), false);
  // Premium granted by Plot without Stripe (no subscription to manage) is still not a trial case.
  assert.equal(trialEligible({ isPremium: true, canManage: false, status: null }), false);
});

test('a cancelled account is not Premium even while its badge still says so', () => {
  const stale = { id: 'u1', is_premium: true, region: 'US' };
  assert.deepEqual(withEntitlement(stale, false), { id: 'u1', is_premium: false, region: 'US' });
  // The badge can lag the other way too, just after checkout.
  assert.equal(withEntitlement({ id: 'u1', is_premium: false }, true).is_premium, true);
  // Agreeing answers hand the same row back, so nothing redraws.
  assert.equal(withEntitlement(stale, true), stale);
  assert.equal(withEntitlement(null, true), null);
});

test('a failed entitlement read is not taken for a cancellation', async () => {
  assert.equal(await readPremiumEntitlement({ rpc: async () => ({ data: true, error: null }) }), true);
  assert.equal(await readPremiumEntitlement({ rpc: async () => ({ data: false, error: null }) }), false);
  assert.equal(await readPremiumEntitlement({ rpc: async () => ({ data: null, error: { message: 'timeout' } }) }), null);
  assert.equal(await readPremiumEntitlement({ rpc: async () => { throw new Error('network'); } }), null);
  // Offline: a subscriber's row is left as it was.
  const paying = { id: 'u1', is_premium: true };
  assert.equal(withEntitlement(paying, null), paying);
});

test('the first charge waits for the end of the 14 days only for an account that has never subscribed and is still inside them', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');
  const never = { isPremium: false, canManage: false, status: null, cardTrial: false };
  const inside = { premium: false, trialEndsAt: '2027-01-15T00:00:00Z', trialEnded: false };
  assert.equal(firstChargeWaitsUntil(never, inside, now), '2027-01-15T00:00:00Z');
  // The 14 days have not begun yet (accounts from before 1 Jan 2027): still waits for their end.
  assert.equal(firstChargeWaitsUntil(never, { ...inside, trialStarted: false }, Date.parse('2026-12-31T00:00:00Z')), '2027-01-15T00:00:00Z');
  // Over, by the database's word or by the clock.
  assert.equal(firstChargeWaitsUntil(never, { ...inside, trialEnded: true }, now), null);
  assert.equal(firstChargeWaitsUntil(never, inside, Date.parse('2027-01-15T00:00:01Z')), null);
  // A returning subscriber, a subscriber, anyone with a subscription on record: charged at once.
  for (const status of [
    { ...never, status: 'canceled' }, { ...never, canManage: true }, { ...never, isPremium: true },
  ]) assert.equal(firstChargeWaitsUntil(status, inside, now), null);
  // The 7-day card trial is what checkout gives while the rule is off; a read from before the field existed is that.
  assert.equal(firstChargeWaitsUntil({ ...never, cardTrial: true }, inside, now), null);
  assert.equal(firstChargeWaitsUntil({ isPremium: false, canManage: false, status: null }, inside, now), null);
  // No read, a failed read, no plan, a plan with no date: nothing is promised on a guess.
  for (const status of [null, undefined, {}, 'x']) assert.equal(firstChargeWaitsUntil(status, inside, now), null);
  for (const plan of [null, undefined, {}, { trialEndsAt: null }, { trialEndsAt: 'soon' }, { ...inside, premium: true }]) assert.equal(firstChargeWaitsUntil(never, plan, now), null);
});
