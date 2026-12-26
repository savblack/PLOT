// deno-lint-ignore-file require-await
// Async doubles preserve the Stripe client interface without network access.
import { CheckoutPendingError, TrialUnavailableError, subscriptionCheckout } from './checkout.ts';

function fixture(managed = true) {
  let attempt: Record<string, unknown> | null = null;
  let customer: string | null = null;
  let failPersist = false;
  let failMetadata = false;
  let failExpire = false;
  let creates = 0;
  let ruleOn = false;
  let failRule = false;
  let customerEmail: string | null = null;
  let emailUpdates = 0;
  let failEmail = false;
  const sessions = new Map<string, { id: string; status: string; url: string; subscription?: string; managed_payments?: { enabled: boolean }; adaptive_pricing?: { enabled: boolean }; sent_adaptive_pricing?: { enabled: boolean }; trial_period_days?: number; metadata?: Record<string, string>; subscription_metadata?: Record<string, string> }>();
  const subs: { status: string }[] = [];
  const admin = {
    rpc: () => {
      if (attempt?.lease_token) return { data: null };
      attempt ||= { operation_id: 'operation', managed_payments: managed, price_id: 'monthly', settings_url: 'https://example.invalid/settings', session_id: null, started_at: new Date().toISOString() };
      attempt.lease_token = crypto.randomUUID();
      return { data: { ...attempt } };
    },
    from: (table: string) => {
      let values: Record<string, unknown> | null = null;
      let token: unknown;
      const execute = () => {
        if (values && table === 'billing_checkout_attempts' && token === attempt?.lease_token) {
          if (values.session_id && failPersist) { failPersist = false; return { error: new Error('response lost') }; }
          Object.assign(attempt!, values);
        }
        if (table === 'free_type_rule') return failRule ? { data: null, error: new Error('rule unavailable') } : { data: ruleOn ? [{ id: true }] : [] };
        return { data: table === 'billing_customers' ? customer ? { stripe_customer_id: customer } : null : [{ operation_id: attempt?.operation_id }] };
      };
      const query = {
        select: () => query, limit: () => query, eq: (name: string, value: unknown) => { if (name === 'lease_token') token = value; return query; },
        update: (v: Record<string, unknown>) => { values = v; return query; },
        upsert: (v: { stripe_customer_id: string }) => { customer ||= v.stripe_customer_id; return query; },
        single: execute, maybeSingle: execute,
        then: (resolve: (v: unknown) => void) => resolve(execute()),
      };
      return query;
    },
  };
  const stripe = {
    customers: {
      create: async () => ({ id: 'cus_test' }),
      retrieve: async () => ({ id: 'cus_test', email: customerEmail }),
      update: async (_id: string, params: { email: string }) => { if (failEmail) throw new Error('customer update unavailable'); customerEmail = params.email; emailUpdates++; return { id: 'cus_test', email: customerEmail }; },
    },
    subscriptions: { list: async function* () { yield* subs; }, retrieve: async () => ({ status: 'canceled' }) },
    checkout: { sessions: {
      create: async (params: { managed_payments?: { enabled: boolean }; adaptive_pricing?: { enabled: boolean }; metadata?: Record<string, string>; subscription_data?: { trial_period_days?: number; metadata?: Record<string, string> } }, options: { idempotencyKey: string }) => {
        // Omitting adaptive_pricing falls back to the dashboard setting, which converts.
        if (!sessions.has(options.idempotencyKey)) { creates++; sessions.set(options.idempotencyKey, { managed_payments: params.managed_payments, adaptive_pricing: params.adaptive_pricing ?? { enabled: true }, sent_adaptive_pricing: params.adaptive_pricing, trial_period_days: params.subscription_data?.trial_period_days, metadata: params.metadata, subscription_metadata: params.subscription_data?.metadata, id: `cs_${creates}`, status: 'open', url: `https://checkout.example.invalid/${creates}` }); }
        const existing = sessions.get(options.idempotencyKey)!;
        // Stripe rejects a replayed idempotency key whose parameters differ.
        if (existing.metadata?.plot_platform !== params.metadata?.plot_platform || JSON.stringify(existing.sent_adaptive_pricing) !== JSON.stringify(params.adaptive_pricing)) throw Object.assign(new Error('idempotency mismatch'), { type: 'StripeIdempotencyError' });
        return existing;
      },
      retrieve: async (id: string) => [...sessions.values()].find(s => s.id === id)!,
      update: async (id: string, params: { metadata: Record<string, string> }) => {
        if (failMetadata) throw new Error('metadata unavailable');
        const session = [...sessions.values()].find(s => s.id === id)!;
        session.metadata = { ...session.metadata, ...params.metadata };
        return session;
      },
      expire: async (id: string) => {
        if (failExpire) throw new Error('expiry unavailable');
        assert([...sessions.values()].find(s => s.id === id)!.metadata?.plot_expiry_reason === 'superseded', 'replacement reason must be persisted before expiry'); [...sessions.values()].find(s => s.id === id)!.status = 'expired'; },
    } },
  };
  const call = (price = 'monthly', expectTrial = false, platform: 'web' | 'ios' | 'android' | null = null, email: string | null = null) => subscriptionCheckout(admin as unknown as Parameters<typeof subscriptionCheckout>[0], stripe as unknown as Parameters<typeof subscriptionCheckout>[1], 'qa', price, 'https://example.invalid/settings', async () => 'portal', expectTrial, platform, email);
  return { call, customerEmail: () => customerEmail, emailUpdates: () => emailUpdates, setCustomerEmail: (value: string | null) => { customerEmail = value; }, loseEmail: () => { failEmail = true; }, startRule: () => { ruleOn = true; }, loseRule: () => { failRule = true; }, subs, sessions, creates: () => creates, loseResponse: () => { failPersist = true; },
    // An uncertain creation sent before adaptive_pricing was: Stripe holds a converted session under the key.
    seedPreChangeAttempt: () => { creates++; sessions.set('plot-checkout-operation', { managed_payments: { enabled: true }, adaptive_pricing: { enabled: true }, id: `cs_${creates}`, status: 'open', url: `https://checkout.example.invalid/${creates}`, metadata: { supabase_user_id: 'qa' } }); }, loseMetadata: () => { failMetadata = true; }, loseExpiry: () => { failExpire = true; }, age: () => { attempt!.started_at = new Date(Date.now() - 25 * 3600000).toISOString(); } };
}
function assert(value: unknown, message: string) { if (!value) throw Error(message); }
Deno.test('simultaneous first checkouts cannot create two sessions', async () => {
  const f = fixture(); const results = await Promise.allSettled([f.call(), f.call()]);
  assert(results.filter(r => r.status === 'fulfilled').length === 1, 'one claim must win');
  assert(results.some(r => r.status === 'rejected' && r.reason instanceof CheckoutPendingError), 'losing claim has a safe retry message');
  assert(f.creates() === 1, 'one Stripe session');
  const retried = await f.call();
  assert(retried.destination === 'checkout' && retried.session.id === 'cs_1', 'telemetry returns the reused session identity');
  assert(retried.url === 'https://checkout.example.invalid/1' && retried.destination === 'checkout', 'retry returns the same checkout session');
});
Deno.test('lost session persistence replays the same idempotent creation', async () => {
  const f = fixture(); f.loseResponse(); await f.call().catch(() => {});
  const recovered = await f.call();
  assert(recovered.url === 'https://checkout.example.invalid/1' && recovered.destination === 'checkout' && f.creates() === 1, 'no duplicate after uncertain write');
});
Deno.test('plan change expires the old payment link before replacing it', async () => {
  const f = fixture(); await f.call(); await f.call('yearly');
  assert([...f.sessions.values()][0].status === 'expired' && f.creates() === 2, 'old checkout must be terminal');
  assert([...f.sessions.values()][0].metadata?.plot_expiry_reason === 'superseded', 'old link is replaced, not abandoned');
});
Deno.test('unconfirmed creation beyond idempotency retention fails closed', async () => {
  const f = fixture(); f.loseResponse(); await f.call().catch(() => {}); f.age();
  const result = await Promise.allSettled([f.call()]);
  assert(result[0].status === 'rejected' && f.creates() === 1, 'cannot create a duplicate after retention');
});
Deno.test('incomplete and paused subscriptions cannot create another subscription', async () => {
  for (const status of ['active', 'past_due', 'incomplete', 'paused', 'unpaid']) {
    const f = fixture(); f.subs.push({ status });
    const result = await f.call();
    assert(result.url === 'portal' && result.destination === 'portal' && f.creates() === 0, status);
  }
});
Deno.test('a terminal subscription permits a fresh checkout', async () => {
  const f = fixture(); await f.call(); const session = [...f.sessions.values()][0]; session.status = 'complete'; session.subscription = 'sub_canceled';
  f.subs.push({ status: 'canceled' }); await f.call();
  assert(f.creates() === 2, 'resubscribe after cancellation');
});

Deno.test('legacy uncertain attempts recover without returning an unmanaged payment link', async () => {
  const f = fixture(false); f.loseResponse(); await f.call().catch(() => {});
  const recovered = await Promise.allSettled([f.call()]);
  assert(recovered[0].status === 'rejected' && f.creates() === 1, 'recover legacy key without duplicate or URL');
  await f.call();
  const sessions = [...f.sessions.values()];
  assert(sessions[0].status === 'expired' && sessions[1].managed_payments?.enabled, 'expire legacy before managed replacement');
});

Deno.test('new sessions use Managed Payments', async () => {
  const f = fixture(); await f.call();
  assert([...f.sessions.values()][0].managed_payments?.enabled, 'managed checkout required');
});
Deno.test('new sessions turn off local-currency pricing so checkout shows US dollars', async () => {
  const f = fixture(); await f.call();
  const session = [...f.sessions.values()][0];
  assert(session.sent_adaptive_pricing?.enabled === false && session.adaptive_pricing?.enabled === false, 'adaptive_pricing.enabled false must be sent');
});
Deno.test('an open link created with local-currency pricing is replaced, not reused', async () => {
  const f = fixture(); await f.call();
  const first = [...f.sessions.values()][0]; first.adaptive_pricing = { enabled: true };
  const retried = await f.call();
  assert(first.status === 'expired' && first.metadata?.plot_expiry_reason === 'superseded', 'converted link is expired as replaced');
  assert(retried.destination === 'checkout' && retried.session.id === 'cs_2' && f.creates() === 2, 'a new US-dollar link is returned');
  assert([...f.sessions.values()][1].adaptive_pricing?.enabled === false, 'replacement is US dollars only');
});
Deno.test('an uncertain attempt sent before the change recovers without handing out a converted link', async () => {
  const f = fixture(); f.seedPreChangeAttempt();
  const recovered = await Promise.allSettled([f.call()]);
  assert(recovered[0].status === 'rejected' && recovered[0].reason instanceof CheckoutPendingError && f.creates() === 1, 'replayed under the old parameters, no duplicate, no URL');
  const next = await f.call();
  const sessions = [...f.sessions.values()];
  assert(sessions[0].status === 'expired' && next.destination === 'checkout' && sessions[1].adaptive_pricing?.enabled === false, 'converted link expired before a US-dollar replacement');
});
Deno.test('new sessions stamp platform on the session and subscription only when supplied', async () => {
  const withPlatform = fixture(); await withPlatform.call('monthly', false, 'ios');
  const tagged = [...withPlatform.sessions.values()][0];
  assert(tagged.metadata?.plot_platform === 'ios' && tagged.subscription_metadata?.plot_platform === 'ios', 'both Stripe objects carry the platform');
  const withoutPlatform = fixture(); await withoutPlatform.call();
  const untagged = [...withoutPlatform.sessions.values()][0];
  assert(!('plot_platform' in (untagged.metadata ?? {})) && !('plot_platform' in (untagged.subscription_metadata ?? {})), 'legacy checkout omits platform');
});
Deno.test('first checkout carries the 7-day trial', async () => {
  const f = fixture(); await f.call();
  assert([...f.sessions.values()][0].trial_period_days === 7, 'trial requested on the session, not the Price');
});
Deno.test('returning subscribers get no second trial', async () => {
  const f = fixture(); f.subs.push({ status: 'canceled' }); await f.call();
  assert([...f.sessions.values()][0].trial_period_days === undefined, 'no repeat trial');
});
Deno.test('a promised trial that a returning subscriber cannot have is refused before any session exists', async () => {
  const f = fixture(); f.subs.push({ status: 'canceled' });
  const result = await f.call('monthly', true).then(() => 'opened', err => err);
  assert(result instanceof TrialUnavailableError, 'refused, not opened without the trial');
  assert(f.creates() === 0 && f.sessions.size === 0, 'nothing was created to charge');
  // The same person asking without the promise still gets a normal, no-trial checkout.
  await f.call('monthly', false);
  assert([...f.sessions.values()][0].trial_period_days === undefined, 'no repeat trial on the plain request');
});
Deno.test('a promised trial is kept for a first-time subscriber', async () => {
  const f = fixture(); await f.call('monthly', true);
  assert([...f.sessions.values()][0].trial_period_days === 7, 'trial on the session');
});
Deno.test('a subscription that never started still gets the trial', async () => {
  const f = fixture(); f.subs.push({ status: 'incomplete_expired' }); await f.call();
  assert([...f.sessions.values()][0].trial_period_days === 7, 'incomplete_expired is not a prior subscription');
});

Deno.test('failed replacement marking leaves the old checkout usable and creates no new link', async () => {
  const f = fixture(); await f.call(); f.loseMetadata();
  const result = await Promise.allSettled([f.call('yearly')]);
  assert(result[0].status === 'rejected', 'surface replacement failure');
  assert(f.creates() === 1 && [...f.sessions.values()][0].status === 'open', 'old link remains open');
});

Deno.test('a confirmed open link loses its replacement marker when expiration fails', async () => {
  const f = fixture(); await f.call(); f.loseExpiry();
  const result = await Promise.allSettled([f.call('yearly')]);
  assert(result[0].status === 'rejected' && f.creates() === 1, 'no replacement was prepared');
  const old = [...f.sessions.values()][0];
  assert(old.status === 'open' && !old.metadata?.plot_expiry_reason, 'natural expiry can still be counted as abandonment');
});

Deno.test('an uncertain attempt replayed from another platform reuses its first tag', async () => {
  const f = fixture(); f.loseResponse(); await f.call('monthly', false, 'web').catch(() => {});
  const recovered = await f.call('monthly', false, 'ios');
  assert(recovered.destination === 'checkout' && recovered.session.id === 'cs_1' && f.creates() === 1, 'no duplicate and no idempotency failure');
  assert([...f.sessions.values()][0].metadata?.plot_platform === 'web', 'original platform tag kept');
});

Deno.test('once the 14 days of everything are on, a first checkout has no card trial', async () => {
  const f = fixture(); f.startRule();
  const result = await f.call();
  assert(result.destination === 'checkout', 'checkout still opens');
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === undefined, 'no trial days are sent to Stripe');
});
Deno.test('a trial promised by an older app is refused once the 14 days of everything are on', async () => {
  const f = fixture(); f.startRule();
  const error = await f.call('monthly', true).catch(e => e);
  assert(error instanceof TrialUnavailableError, 'refused with the trial-unavailable error the apps already handle');
  assert(f.creates() === 0, 'nothing was created or charged');
  const retried = await f.call('monthly', false);
  assert(retried.destination === 'checkout' && f.creates() === 1, 'the same person can then check out without the promise');
});
Deno.test('checkout stops when it cannot tell whether the 14 days of everything are on', async () => {
  const f = fixture(); f.loseRule();
  const error = await f.call().catch(e => e);
  assert(error instanceof Error && !(error instanceof TrialUnavailableError), 'the read failure is surfaced');
  assert(f.creates() === 0, 'no session is created on a guess');
});
Deno.test('checkout fills in the signed-in email only when the customer has none, and never stops for it', async () => {
  const f = fixture();
  await f.call('monthly', false, 'web', 'member@example.invalid');
  assert(f.customerEmail() === 'member@example.invalid' && f.emailUpdates() === 1, 'a customer without an email gets the signed-in one');
  const kept = fixture(); kept.setCustomerEmail('portal@example.invalid');
  await kept.call('monthly', false, 'web', 'member@example.invalid');
  assert(kept.customerEmail() === 'portal@example.invalid' && kept.emailUpdates() === 0, 'an email the customer already has is left alone');
  const failing = fixture(); failing.loseEmail();
  const result = await failing.call('monthly', false, 'web', 'member@example.invalid');
  assert(result.destination === 'checkout', 'a failed prefill still opens checkout');
  const none = fixture();
  await none.call();
  assert(none.emailUpdates() === 0, 'no email, no update');
});
