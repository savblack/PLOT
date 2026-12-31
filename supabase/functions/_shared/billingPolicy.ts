/** Server-side checkout policy. UI flags are not an authorization boundary. */
export function checkoutPlan(body: unknown): 'monthly' | 'yearly' | null {
  const plan = (body as { plan?: unknown } | null)?.plan;
  return plan === 'monthly' || plan === 'yearly' ? plan : null;
}

export function checkoutPlatform(body: unknown): 'web' | 'ios' | 'android' | null {
  const platform = (body as { platform?: unknown } | null)?.platform;
  return platform === 'web' || platform === 'ios' || platform === 'android' ? platform : null;
}

/**
 * The client's button said "Start free trial". The web app decides that from
 * Plot's own billing record, which can lag or disagree with Stripe, so the
 * server (which asks Stripe) refuses rather than charge someone who was just
 * promised a trial they cannot have. Absent or false means no promise was made.
 */
export function checkoutExpectsTrial(body: unknown): boolean {
  return (body as { expectTrial?: unknown } | null)?.expectTrial === true;
}

/** A Premium entitlement without a Stripe subscription has no customer portal. */
export function hasStripeSubscription(billing: { stripe_customer_id: string; stripe_subscription_id: string | null } | null): billing is { stripe_customer_id: string; stripe_subscription_id: string } {
  return Boolean(billing?.stripe_customer_id?.startsWith('cus_') && billing.stripe_subscription_id);
}

/** The free trial lives here, not on the Stripe Price: a Price made without trial days would otherwise charge at once. */
export const PREMIUM_TRIAL_DAYS = 7;

/** How long every account has everything before the free plan starts. Mirrors the SQL (`greatest(created_at, starts_at) + interval '14 days'`, my_free_plan). */
export const FREE_DAYS = 14;
const DAY_MS = 86_400_000;

/**
 * How many days a new Checkout waits before the first charge. 0 means charge at once.
 *
 * - Had a subscription before: 0. The free days are for a first subscription only.
 * - "14 days of everything" off (no rule row): the 7-day card trial, as before.
 * - Rule on: whatever is left of this account's own 14 days, so the first charge lands
 *   when they end. Rounded UP to a whole day, because Stripe takes whole days here and
 *   a `trial_end` timestamp has to be 48 hours away or it is refused. Rounding up means
 *   nobody is charged before their 14 days are over; the cost is at most a day of Premium.
 *   None left, or an account whose start is unknown: 0.
 *
 * `at` is when the checkout attempt started, not the clock: the answer has to be the
 * same on a replay of the same Stripe idempotency key.
 */
export function premiumTrialDays(input: { hadSubscription: boolean; ruleStartsAt: string | null; accountCreatedAt: string | null; at: string }): number {
  if (input.hadSubscription) return 0;
  if (input.ruleStartsAt === null) return PREMIUM_TRIAL_DAYS;
  const rule = Date.parse(input.ruleStartsAt);
  const created = Date.parse(input.accountCreatedAt ?? '');
  const at = Date.parse(input.at);
  if (![rule, created, at].every(Number.isFinite)) return 0;
  const left = Math.max(rule, created) + FREE_DAYS * DAY_MS - at;
  return left > 0 ? Math.ceil(left / DAY_MS) : 0;
}

/**
 * Subscription settings for a new Checkout session. `trialDays` comes from
 * premiumTrialDays; 0 leaves the trial out and Stripe charges at once. Throws on anything
 * that is not a whole number of days from 0 up, so checkout fails closed instead of
 * sending Stripe a trial nobody decided on.
 */
export function checkoutSubscriptionData(userId: string, trialDays: number) {
  if (!Number.isInteger(trialDays) || trialDays < 0) throw new Error('Checkout trial days must be a whole number');
  return {
    metadata: { supabase_user_id: userId },
    ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
  };
}

export function matchesPremiumPrice(price: {
  active: boolean;
  tax_behavior?: string | null;
  currency: string;
  unit_amount: number | null;
  recurring: { interval: string; interval_count: number } | null;
}, plan: 'monthly' | 'yearly') {
  return price.active && price.tax_behavior === 'inclusive' && price.currency === 'usd'
    && price.unit_amount === (plan === 'monthly' ? 300 : 2400)
    && price.recurring?.interval === (plan === 'monthly' ? 'month' : 'year')
    && price.recurring.interval_count === 1;
}

// The portal can set cancel_at to the period end while leaving Stripe's
// cancel_at_period_end false. Preserve the meaning of our stored period-end flag.
export function cancelsAtPeriodEnd(sub: {
  status: string;
  cancel_at_period_end: boolean;
  cancel_at?: number | null;
}, end: string | null): boolean {
  if (sub.status === 'canceled') return false;
  return sub.cancel_at_period_end || (
    typeof sub.cancel_at === 'number' && end !== null
    && sub.cancel_at * 1000 === new Date(end).getTime()
  );
}

/** Operator-configured return URL; never accept it from a checkout request. */
export function billingSettingsUrl(value?: string): string {
  const url = new URL(value || 'https://app.theplot.tv/settings');
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('Invalid billing return URL');
  }
  return url.href;
}

/**
 * The public launch switch. Only the exact value `true` (ignoring surrounding spaces) opens
 * checkout to everyone; unset, empty, `TRUE`, `1`, `yes` and typos all leave it closed.
 */
export function publicCheckoutOpen(enabled?: string): boolean {
  return enabled?.trim() === 'true';
}

/** True when nobody can start checkout, so the request is refused before it is authenticated. */
export function checkoutClosedToAll(enabled?: string, configuredIds?: string): boolean {
  return !publicCheckoutOpen(enabled) && !configuredIds?.trim();
}

/** Once the switch is on everyone may check out; until then only the private pilot can. */
export function mayStartCheckout(userId: string | undefined, enabled?: string, configuredIds?: string): boolean {
  return publicCheckoutOpen(enabled) || isCheckoutPilot(userId, configuredIds);
}

/** Private launch pilot: compare only the server-verified Auth user ID. */
export function isCheckoutPilot(userId: string | undefined, configuredIds?: string): boolean {
  return Boolean(userId && checkoutPilotIds(configuredIds).includes(userId));
}

function checkoutPilotIds(configuredIds?: string): string[] {
  if (!configuredIds) return [];
  return configuredIds.split(',').map(id => id.trim()).filter(Boolean);
}

/** How many accounts are on the pilot list. Never returns the ids themselves. */
export function checkoutPilotCount(configuredIds?: string): number {
  return checkoutPilotIds(configuredIds).length;
}

/**
 * What an operator can safely read back. `checkoutEnabled` is the public switch.
 * `pilotCount` is a count, not the allowlist.
 */
export function checkoutConfigStatus(enabled?: string, configuredIds?: string) {
  return {
    checkoutEnabled: publicCheckoutOpen(enabled),
    pilotCount: checkoutPilotCount(configuredIds),
  };
}

/** One log line for the function logs. Must not include secrets, price ids, or user ids. */
export function checkoutConfigLog(enabled?: string, configuredIds?: string): string {
  const status = checkoutConfigStatus(enabled, configuredIds);
  return `checkout enabled=${status.checkoutEnabled ? 'yes' : 'no'} pilotCount=${status.pilotCount}`;
}
