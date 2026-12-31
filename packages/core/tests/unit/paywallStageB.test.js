import test from 'node:test';
import assert from 'node:assert/strict';
import { PAYWALL_PLANS, paywallOffer, paywallTerms } from '../../paywallStageB.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';

test('the two plans, yearly first, at the prices the live sheet shows', () => {
  assert.deepEqual(PAYWALL_PLANS.map(plan => plan.id), ['yearly', 'monthly']);
  assert.equal(PAYWALL_PLANS[0].price, PLANS_PAGE.upgradeSheet.yearlyPrice);
  assert.equal(PAYWALL_PLANS[1].price, PLANS_PAGE.upgradeSheet.monthlyPrice);
  // Premium is $3 monthly or $24 yearly.
  assert.match(PAYWALL_PLANS[0].price, /\$24\b/);
  assert.match(PAYWALL_PLANS[1].price, /\$3\b/);
});

test('a trial is promised only when billing says so', () => {
  assert.deepEqual(paywallOffer({ checkoutAvailable: true, trialEligible: true, billingReady: true }), { open: true, trial: true, freeUntil: null, pending: false });
  assert.deepEqual(paywallOffer({ checkoutAvailable: true, trialEligible: false, billingReady: true }), { open: true, trial: false, freeUntil: null, pending: false });
  // Not known yet is still open: the button starts checkout, which reads it again.
  assert.equal(paywallOffer({ checkoutAvailable: null, trialEligible: false, billingReady: true }).open, true);
  assert.equal(paywallOffer(null).trial, false);
});

test('closed checkout offers no trial and no price line', () => {
  const offer = paywallOffer({ checkoutAvailable: false, trialEligible: true, billingReady: true });
  assert.deepEqual(offer, { open: false, trial: false, freeUntil: null, pending: false });
  assert.equal(paywallTerms(offer, 'yearly'), null);
});

test('the offer waits for the first billing read, but not for ever', () => {
  const premium = { checkoutAvailable: true, trialEligible: false, billingReady: false };
  assert.equal(paywallOffer(premium).pending, true);
  assert.equal(paywallOffer(premium, true).pending, false);
});

test('the line under the button names the chosen plan', () => {
  const trial = { open: true, trial: true };
  const plain = { open: true, trial: false };
  assert.equal(paywallTerms(trial, 'yearly'), PLANS_PAGE.upgradeSheet.afterTrial.yearly);
  assert.equal(paywallTerms(trial, 'monthly'), PLANS_PAGE.upgradeSheet.afterTrial.monthly);
  assert.equal(paywallTerms(plain, 'yearly'), PLANS_PAGE.upgradeSheet.price.yearly);
  assert.equal(paywallTerms(plain, 'monthly'), PLANS_PAGE.upgradeSheet.price.monthly);
  // Still inside the 14 days and never subscribed: the wait, then the same price.
  const waits = paywallOffer({ checkoutAvailable: true, trialEligible: false, freeDaysUntil: '2027-01-15T12:00:00Z' });
  assert.equal(waits.freeUntil, '2027-01-15T12:00:00Z');
  assert.equal(paywallTerms(waits, 'yearly'), PLANS_PAGE.upgradeSheet.afterFreeDays('January 15').yearly);
  // Nothing is promised while checkout is closed.
  assert.equal(paywallOffer({ checkoutAvailable: false, freeDaysUntil: '2027-01-15T12:00:00Z' }).freeUntil, null);
  assert.match(paywallTerms(plain, 'yearly'), /24/);
  assert.match(paywallTerms(plain, 'monthly'), /3 a month/);
});
