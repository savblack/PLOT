import { isCheckoutPilot, billingSettingsUrl, cancelsAtPeriodEnd, checkoutClosedToAll, checkoutConfigLog, checkoutConfigStatus, checkoutPilotCount, checkoutPlan, checkoutPlatform, checkoutExpectsTrial, checkoutSubscriptionData, hasStripeSubscription, matchesPremiumPrice, mayStartCheckout, publicCheckoutOpen, premiumTrialDays, FREE_DAYS, PREMIUM_TRIAL_DAYS } from './billingPolicy.ts';

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
}

Deno.test('checkout requires an explicit supported plan', () => {
  equal(checkoutPlan({ plan: 'monthly' }), 'monthly');
  equal(checkoutPlan({ plan: 'yearly' }), 'yearly');
  for (const value of [null, {}, { plan: 'annual' }, { plan: 5 }, 'yearly']) {
    equal(checkoutPlan(value), null);
  }
});

Deno.test('checkout platform accepts only web, iOS, and Android', () => {
  for (const platform of ['web', 'ios', 'android']) equal(checkoutPlatform({ platform }), platform);
  for (const body of [null, {}, { platform: 'macos' }, { platform: 'IOS' }, { platform: 42 }]) equal(checkoutPlatform(body), null);
});

Deno.test('only a real Stripe subscription can open the customer portal', () => {
  equal(hasStripeSubscription(null), false);
  equal(hasStripeSubscription({ stripe_customer_id: 'manual_screenshots_20261002', stripe_subscription_id: null }), false);
  equal(hasStripeSubscription({ stripe_customer_id: 'cus_valid', stripe_subscription_id: null }), false);
  equal(hasStripeSubscription({ stripe_customer_id: 'manual_screenshots_20261002', stripe_subscription_id: 'sub_valid' }), false);
  equal(hasStripeSubscription({ stripe_customer_id: 'cus_valid', stripe_subscription_id: 'sub_valid' }), true);
});

Deno.test('portal cancellation timestamps and reversal map to the period-end flag', () => {
  const end = '2026-10-23T12:00:00.000Z';
  const timestamp = Date.parse(end) / 1000;
  const sub = { status: 'active', cancel_at_period_end: false, cancel_at: timestamp };
  equal(cancelsAtPeriodEnd(sub, end), true);
  equal(cancelsAtPeriodEnd({ ...sub, cancel_at: null }, end), false);
  equal(cancelsAtPeriodEnd({ ...sub, cancel_at: timestamp - 86400 }, end), false);
  equal(cancelsAtPeriodEnd(sub, null), false);
  equal(cancelsAtPeriodEnd({ ...sub, status: 'canceled' }, end), false);
  equal(cancelsAtPeriodEnd({ ...sub, cancel_at: null, cancel_at_period_end: true }, end), true);
});

Deno.test('checkout rejects wrong price, currency, recurrence and archived prices', () => {
  const monthly = { active: true, tax_behavior: 'inclusive', currency: 'usd', unit_amount: 300, recurring: { interval: 'month', interval_count: 1 } };
  equal(matchesPremiumPrice(monthly, 'monthly'), true);
  equal(matchesPremiumPrice({ ...monthly, unit_amount: 2400, recurring: { interval: 'year', interval_count: 1 } }, 'yearly'), true);
  equal(matchesPremiumPrice(monthly, 'yearly'), false);
  for (const patch of [
    { tax_behavior: 'exclusive' }, { tax_behavior: 'unspecified' }, { tax_behavior: undefined }, { active: false }, { currency: 'aud' }, { unit_amount: 500 },
    { unit_amount: null }, { recurring: null },
    { recurring: { interval: 'month', interval_count: 2 } },
  ]) equal(matchesPremiumPrice({ ...monthly, ...patch }, 'monthly'), false);
});

Deno.test('billing return URL keeps environments separate and rejects unsafe schemes', () => {
  equal(billingSettingsUrl(), 'https://app.theplot.tv/settings');
  equal(billingSettingsUrl('http://127.0.0.1:5184/settings'), 'http://127.0.0.1:5184/settings');
  for (const value of ['javascript:alert(1)', 'http://example.com/settings', 'https://user:pass@example.com']) {
    let rejected = false;
    try { billingSettingsUrl(value); } catch { rejected = true; }
    equal(rejected, true);
  }
});

Deno.test('private checkout requires an exact authenticated user ID in the server allowlist', () => {
  equal(isCheckoutPilot('pilot-user', 'pilot-user'), true);
  equal(isCheckoutPilot('pilot-user', ' other-user, pilot-user '), true);
  for (const ids of [undefined, '', ' ', ',', 'pilot-user-suffix', 'other-user']) {
    equal(isCheckoutPilot('pilot-user', ids), false);
  }
  equal(isCheckoutPilot(undefined, 'pilot-user'), false);
  equal(isCheckoutPilot('', ','), false);
  equal(isCheckoutPilot('other-user', 'pilot-user'), false);
});

Deno.test('checkout sends the free days it is given, and none when there are none', () => {
  const first = checkoutSubscriptionData('user', PREMIUM_TRIAL_DAYS);
  equal(first.trial_period_days, 7);
  equal(first.metadata.supabase_user_id, 'user');
  equal(checkoutSubscriptionData('user', 3).trial_period_days, 3);
  equal('trial_period_days' in checkoutSubscriptionData('user', 0), false);
  for (const bad of [-1, 1.5, Number.NaN]) {
    let threw = false;
    try { checkoutSubscriptionData('user', bad); } catch { threw = true; }
    equal(threw, true);
  }
});

Deno.test('free days before the first charge: what is left of the 14 days, and none for a returning subscriber', () => {
  const day = 86_400_000;
  const at = '2027-01-10T12:00:00.000Z';
  const ago = (days: number) => new Date(Date.parse(at) - days * day).toISOString();
  const days = (over: Partial<Parameters<typeof premiumTrialDays>[0]>) => premiumTrialDays({ hadSubscription: false, ruleStartsAt: ago(100), accountCreatedAt: ago(4), at, ...over });
  equal(FREE_DAYS, 14);
  equal(days({}), 10);
  equal(days({ accountCreatedAt: ago(0) }), 14);
  equal(days({ accountCreatedAt: ago(13.99) }), 1);
  equal(days({ accountCreatedAt: ago(14) }), 0);
  equal(days({ accountCreatedAt: ago(400) }), 0);
  // An older account counts from the rule's start, even one still ahead.
  equal(days({ accountCreatedAt: ago(400), ruleStartsAt: ago(2) }), 12);
  equal(days({ accountCreatedAt: ago(400), ruleStartsAt: ago(-1) }), 15);
  equal(days({ hadSubscription: true }), 0);
  // Rule off: the 7-day card trial, first subscription only.
  equal(days({ ruleStartsAt: null }), 7);
  equal(days({ ruleStartsAt: null, hadSubscription: true }), 0);
  // Unknown dates never invent free days.
  equal(days({ accountCreatedAt: null }), 0);
  equal(days({ ruleStartsAt: 'nonsense' }), 0);
});

Deno.test('public checkout opens only on the exact value true', () => {
  equal(publicCheckoutOpen('true'), true);
  equal(publicCheckoutOpen(' true '), true);
  for (const value of [undefined, '', ' ', 'false', 'TRUE', 'True', '1', 'yes', 'on', 'truee', 'true,false']) {
    equal(publicCheckoutOpen(value), false);
  }
});

Deno.test('with the switch off only the pilot list can check out, and no list means closed', () => {
  equal(mayStartCheckout('pilot-user', 'false', 'pilot-user'), true);
  equal(mayStartCheckout('other-user', 'false', 'pilot-user'), false);
  equal(mayStartCheckout('other-user', undefined, undefined), false);
  equal(mayStartCheckout(undefined, 'false', 'pilot-user'), false);
  equal(checkoutClosedToAll('false', undefined), true);
  equal(checkoutClosedToAll(undefined, ' , '), false);
  equal(checkoutClosedToAll('false', 'pilot-user'), false);
});

Deno.test('config status reports the switch and a pilot count, never the ids', () => {
  equal(checkoutPilotCount(undefined), 0);
  equal(checkoutPilotCount(' , , '), 0);
  equal(checkoutPilotCount('pilot-user, other-user'), 2);
  const status = checkoutConfigStatus(' true ', 'pilot-user, other-user');
  equal(status.checkoutEnabled, true);
  equal(status.pilotCount, 2);
  equal(checkoutConfigStatus('false', undefined).checkoutEnabled, false);
  const line = checkoutConfigLog('true', 'pilot-user, secret-looking-id');
  equal(line, 'checkout enabled=yes pilotCount=2');
  equal(line.includes('pilot-user'), false);
  equal(line.includes('secret'), false);
  equal(checkoutConfigLog(undefined, undefined), 'checkout enabled=no pilotCount=0');
});

Deno.test('with the switch on everyone can check out, with or without a pilot list', () => {
  for (const ids of [undefined, '', 'pilot-user']) {
    equal(mayStartCheckout('any-user', 'true', ids), true);
    equal(checkoutClosedToAll('true', ids), false);
  }
  equal(mayStartCheckout(undefined, 'true', undefined), true);
});

Deno.test('only an explicit true counts as a promised trial', () => {
  equal(checkoutExpectsTrial({ plan: 'monthly', expectTrial: true }), true);
  equal(checkoutExpectsTrial({ plan: 'monthly' }), false);
  equal(checkoutExpectsTrial({ plan: 'monthly', expectTrial: 'true' }), false);
  equal(checkoutExpectsTrial({ plan: 'monthly', expectTrial: 1 }), false);
  equal(checkoutExpectsTrial(null), false);
});
