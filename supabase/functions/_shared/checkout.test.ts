// deno-lint-ignore-file require-await
// Async doubles preserve the Stripe client interface without network access.
import { CheckoutPendingError, TrialUnavailableError, createRejection, subscriptionCheckout } from './checkout.ts';

function fixture(managed = true) {
  let attempt: Record<string, unknown> | null = null;
  let customer: string | null = null;
  let failPersist = false;
  let failMetadata = false;
  let failExpire = false;
  let creates = 0;
  const trials: (number | undefined)[] = [];
  let ruleOn = false;
  // When the 14 days of everything began, and when this account was made. Both in days before now.
  let ruleStartedDaysAgo = 30;
  let accountAgeDays = 30;
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  let failRule = false;
  let customerEmail: string | null = null;
  let emailUpdates = 0;
  let failEmail = false;
  // Stripe may store a rejected create under its key and replay it (requests
  // that started executing are saved; ones that fail validation are not).
  // `storeRejections` picks which. A different request under a stored key is
  // an idempotency mismatch.
  const rejected = new Map<string, string | undefined>();
  let rejectCreates = 0;
  let storeRejections = true;
  let dropCreates = 0;
  const keys: string[] = [];
  const sessions = new Map<string, { id: string; customer?: string; client_reference_id: string; status: string; url: string; subscription?: string; managed_payments?: { enabled: boolean }; trial_period_days?: number; metadata?: Record<string, string>; subscription_metadata?: Record<string, string> }>();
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
        if (table === 'free_type_rule') return failRule ? { data: null, error: new Error('rule unavailable') } : { data: ruleOn ? [{ id: true, starts_at: daysAgo(ruleStartedDaysAgo) }] : [] };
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
      create: async (params: { customer?: string; managed_payments?: { enabled: boolean }; metadata?: Record<string, string>; subscription_data?: { trial_period_days?: number; metadata?: Record<string, string> } }, options: { idempotencyKey: string }) => {
        keys.push(options.idempotencyKey); trials.push(params.subscription_data?.trial_period_days);
        if (dropCreates > 0) { dropCreates--; throw Object.assign(new Error('socket hang up'), { type: 'StripeConnectionError' }); }
        if (rejected.has(options.idempotencyKey)) {
          if (rejected.get(options.idempotencyKey) !== params.metadata?.plot_platform) throw Object.assign(new Error('Keys for idempotent requests can only be used with the same parameters they were first used with.'), { type: 'StripeIdempotencyError', statusCode: 400 });
          throw Object.assign(new Error('rejected again'), { type: 'StripeInvalidRequestError', statusCode: 400 });
        }
        if (!sessions.has(options.idempotencyKey) && rejectCreates > 0) {
          rejectCreates--; if (storeRejections) rejected.set(options.idempotencyKey, params.metadata?.plot_platform);
          throw Object.assign(new Error('Received unknown parameter'), { type: 'StripeInvalidRequestError', statusCode: 400 });
        }
        if (!sessions.has(options.idempotencyKey)) { creates++; sessions.set(options.idempotencyKey, { managed_payments: params.managed_payments, trial_period_days: params.subscription_data?.trial_period_days, metadata: params.metadata, subscription_metadata: params.subscription_data?.metadata, id: `cs_${creates}`, customer: params.customer, client_reference_id: 'qa', status: 'open', url: `https://checkout.example.invalid/${creates}` }); }
        const existing = sessions.get(options.idempotencyKey)!;
        // Stripe rejects a replayed idempotency key whose parameters differ.
        if (existing.metadata?.plot_platform !== params.metadata?.plot_platform) throw Object.assign(new Error('idempotency mismatch'), { type: 'StripeIdempotencyError', statusCode: 400 });
        return existing;
      },
      retrieve: async (id: string) => [...sessions.values()].find(s => s.id === id)!,
      list: async function* (params: { customer: string; status: string }) { yield* [...sessions.values()].filter(s => s.customer === params.customer && s.status === params.status); },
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
  const call = (price = 'monthly', expectTrial = false, platform: 'web' | 'ios' | 'android' | null = null, email: string | null = null) => subscriptionCheckout(admin as unknown as Parameters<typeof subscriptionCheckout>[0], stripe as unknown as Parameters<typeof subscriptionCheckout>[1], 'qa', price, 'https://example.invalid/settings', async () => 'portal', expectTrial, platform, email, daysAgo(accountAgeDays));
  return { call, customerEmail: () => customerEmail, emailUpdates: () => emailUpdates, setCustomerEmail: (value: string | null) => { customerEmail = value; }, loseEmail: () => { failEmail = true; }, startRule: (startedDaysAgo = 30, ageDays = 30) => { ruleOn = true; ruleStartedDaysAgo = startedDaysAgo; accountAgeDays = ageDays; }, trials, ageAttempt: (hours: number) => { attempt!.started_at = new Date(Date.now() - hours * 3600000).toISOString(); }, loseRule: () => { failRule = true; }, subs, sessions, creates: () => creates, loseResponse: () => { failPersist = true; }, loseMetadata: () => { failMetadata = true; }, loseExpiry: () => { failExpire = true; }, keys, rejectNext: (count = 1, stored = true) => { rejectCreates = count; storeRejections = stored; }, dropNext: (count = 1) => { dropCreates = count; }, poison: (tag: string) => { rejected.set('plot-checkout-operation', tag); }, operation: () => attempt?.operation_id, age: () => { attempt!.started_at = new Date(Date.now() - 25 * 3600000).toISOString(); } };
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
Deno.test('an unconfirmed creation beyond idempotency retention is expired before a new key is used', async () => {
  const f = fixture(); f.loseResponse(); await f.call().catch(() => {}); f.age();
  const result = await f.call();
  const [old, fresh] = [...f.sessions.values()];
  assert(old.status === 'expired' && old.metadata?.plot_expiry_reason === 'superseded', 'the link the old key may have opened can no longer be paid');
  assert(result.session?.id === fresh.id && fresh.status === 'open' && f.creates() === 2, 'one live session, under a new key');
  assert(f.keys.at(-1) !== 'plot-checkout-operation', 'the old key is not replayed past retention');
});
Deno.test('an expiry failure past retention leaves the old operation in place', async () => {
  const f = fixture(); f.loseResponse(); await f.call().catch(() => {}); f.age(); f.loseExpiry();
  const result = await Promise.allSettled([f.call()]);
  assert(result[0].status === 'rejected' && f.creates() === 1 && f.operation() === 'operation', 'no new key while an old link may still be paid');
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

Deno.test('once the account has had its 14 days of everything, a first checkout is charged at once', async () => {
  const f = fixture(); f.startRule();
  const result = await f.call();
  assert(result.destination === 'checkout', 'checkout still opens');
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === undefined, 'no trial days are sent to Stripe');
});
Deno.test('a first checkout inside the 14 days is not charged until they end', async () => {
  // Signed up 4 and a half days ago: 9 and a half left, sent as 10.
  const f = fixture(); f.startRule(30, 4.5);
  await f.call('monthly', true);
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === 10, 'the days left are the Stripe trial');
});
Deno.test('an account older than the rule counts its 14 days from when the rule began', async () => {
  // The account is a year old; the 14 days began 3 and a half days ago for everyone.
  const f = fixture(); f.startRule(3.5, 365);
  await f.call();
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === 11, '14 days from the rule, not from sign-up');
});
Deno.test('the 14 days can begin in the future, and the first charge still waits for their end', async () => {
  // The rule begins in half a day, so 14 and a half days remain.
  const f = fixture(); f.startRule(-0.5, 365);
  await f.call();
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === 15, 'counted to the end of the 14 days');
});
Deno.test('part of a last day is rounded up, so nobody is charged before their 14 days end', async () => {
  const f = fixture(); f.startRule(30, 13.5);
  await f.call('monthly', true);
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === 1, 'half a day left waits one day');
});
Deno.test('a returning subscriber inside the 14 days is charged at once, and a promise of free days is refused', async () => {
  const f = fixture(); f.startRule(30, 4.5); f.subs.push({ status: 'canceled' });
  const error = await f.call('monthly', true).catch(e => e);
  assert(error instanceof TrialUnavailableError && f.creates() === 0, 'refused before anything is created');
  await f.call('monthly', false);
  assert(f.sessions.get('plot-checkout-operation')?.trial_period_days === undefined, 'no free days the second time');
});
Deno.test('free days promised on screen are refused once the 14 days are over', async () => {
  const f = fixture(); f.startRule();
  const error = await f.call('monthly', true).catch(e => e);
  assert(error instanceof TrialUnavailableError, 'refused with the trial-unavailable error the apps already handle');
  assert(f.creates() === 0, 'nothing was created or charged');
  const retried = await f.call('monthly', false);
  assert(retried.destination === 'checkout' && f.creates() === 1, 'the same person can then check out without the promise');
});
Deno.test('free days are counted from when the checkout attempt began, not from the clock', async () => {
  // 9.5 days are left now. The attempt is made to have begun 20 hours ago,
  // when 10.3 were left, so the send says 11: the number follows the attempt,
  // which is what keeps a replay of one Stripe key identical.
  const f = fixture(); f.startRule(30, 4.5); f.dropNext();
  await f.call().catch(() => null);
  f.ageAttempt(20);
  await f.call();
  assert(f.trials.at(-1) === 11, 'counted from the attempt, not the clock');
});
Deno.test('an open checkout that would charge at once is replaced for someone now promised free days', async () => {
  // Opened after the 14 days ended, as far as the server knew: no free days on it.
  const f = fixture(); f.startRule(30, 30);
  await f.call();
  const old = f.sessions.get('plot-checkout-operation')!;
  assert(old.trial_period_days === undefined && !old.metadata?.plot_trial_days, 'the old session charges at once');
  // The same person is inside their 14 days and the screen promised the wait.
  f.startRule(30, 4.5);
  await f.call('monthly', true);
  assert(old.status === 'expired', 'the old link can no longer be paid');
  const fresh = [...f.sessions.values()].find(session => session.status === 'open')!;
  assert(fresh.trial_period_days === 10 && fresh.metadata?.plot_trial_days === '10', 'the new one waits out the days left');
  // An open session that carries free days is simply reused.
  await f.call('monthly', true);
  assert(fresh.status === 'open' && f.creates() === 2, 'reused, not replaced again');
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

Deno.test('a create Stripe rejects moves the next try to a new key', async () => {
  const f = fixture(); f.rejectNext();
  const first = await f.call('monthly', false, 'web').catch(e => e);
  assert(first?.type === 'StripeInvalidRequestError', 'the rejection is surfaced');
  assert(f.operation() !== 'operation' && f.creates() === 0, 'the operation rotated and nothing was created');
  assert(f.keys.length === 1, 'a refusal is not retried in the same call');
  const second = await f.call('monthly', false, 'web');
  assert(second.destination === 'checkout' && f.creates() === 1, 'the next try opens checkout');
  assert(f.keys[0] === 'plot-checkout-operation' && f.keys.at(-1) === `plot-checkout-${f.operation()}` && f.keys.at(-1) !== f.keys[0], 'with a fresh idempotency key');
  const again = await f.call('monthly', false, 'web');
  assert(again.session?.id === second.session?.id && f.creates() === 1, 'and later tries reuse that one session');
});
Deno.test('a key already stuck on a rejection that every tag mismatches is retired and retried once in the same call', async () => {
  // The state main leaves behind: the key holds a rejected request whose
  // parameters no longer match, so each retry gets the idempotency error.
  const f = fixture(); f.poison('other');
  const result = await f.call('monthly', false, 'web');
  assert(result.destination === 'checkout' && f.creates() === 1, 'checkout opens on the first try, with no error shown');
  assert(f.operation() !== 'operation' && f.keys.at(-1) === `plot-checkout-${f.operation()}`, 'on a new key');
  assert(f.keys.filter(k => k !== 'plot-checkout-operation').length === 1, 'the new key was tried exactly once');
  const again = await f.call('monthly', false, 'web');
  assert(again.session?.id === result.session?.id && f.creates() === 1, 'later tries reuse that one session');
});
Deno.test('the mismatch retry is capped at one', async () => {
  // The new key is refused too: no second retry, and the next try gets a fresh key.
  const f = fixture(); f.poison('other'); f.rejectNext();
  const error = await f.call('monthly', false, 'web').catch(e => e);
  assert(error?.type === 'StripeInvalidRequestError', 'the refusal on the new key is surfaced');
  const newKeys = f.keys.filter(k => k !== 'plot-checkout-operation');
  assert(newKeys.length === 1 && f.creates() === 0, 'one retry, nothing created');
  assert(`plot-checkout-${f.operation()}` !== newKeys[0], 'the refused new key was rotated away as well');
  const next = await f.call('monthly', false, 'web');
  assert(next.destination === 'checkout' && f.creates() === 1, 'the next try opens checkout');
});
Deno.test('a key whose first request had other parameters expires that session before opening a new one', async () => {
  const f = fixture(); f.loseResponse(); await f.call('monthly', false, 'web').catch(() => {});
  // The first request under the key opened cs_1 with parameters no tag matches now.
  const old = [...f.sessions.values()][0]; old.metadata = { ...old.metadata, plot_platform: 'other' };
  const next = await f.call('monthly', false, 'web');
  assert(old.status === 'expired' && old.metadata?.plot_expiry_reason === 'superseded', 'the session the old key opened can no longer be paid');
  assert(f.operation() !== 'operation' && next.session?.id !== old.id && f.creates() === 2, 'a new session on a new key, in the same call');
  assert([...f.sessions.values()].filter(s => s.status === 'open').length === 1, 'never two live sessions');
});
Deno.test('retiring an operation leaves other people and other customers alone', async () => {
  const f = fixture(); f.poison('other');
  f.sessions.set('foreign-user', { id: 'cs_other_user', customer: 'cus_test', client_reference_id: 'someone-else', status: 'open', url: 'https://checkout.example.invalid/other-user' });
  f.sessions.set('foreign-customer', { id: 'cs_other_customer', customer: 'cus_other', client_reference_id: 'qa', status: 'open', url: 'https://checkout.example.invalid/other-customer' });
  const result = await f.call('monthly', false, 'web');
  assert(result.destination === 'checkout', 'checkout opens');
  assert(f.sessions.get('foreign-user')!.status === 'open' && !f.sessions.get('foreign-user')!.metadata, 'a session for another user is not touched');
  assert(f.sessions.get('foreign-customer')!.status === 'open' && !f.sessions.get('foreign-customer')!.metadata, 'a session for another customer is not touched');
});
Deno.test('a mismatch whose old session cannot be expired keeps the old operation', async () => {
  const f = fixture(); f.loseResponse(); await f.call('monthly', false, 'web').catch(() => {});
  const old = [...f.sessions.values()][0]; old.metadata = { ...old.metadata, plot_platform: 'other' };
  f.loseExpiry();
  const error = await f.call('monthly', false, 'web').catch(e => e);
  assert(error?.type === 'StripeIdempotencyError', 'the original Stripe error is what the caller sees');
  assert(f.operation() === 'operation' && f.creates() === 1 && old.status === 'open', 'no new key while the old link may still be paid');
});
Deno.test('a rejection Stripe did not store still moves to a new key safely', async () => {
  const f = fixture(); f.rejectNext(1, false);
  const first = await f.call('monthly', false, 'web').catch(e => e);
  assert(first?.type === 'StripeInvalidRequestError' && f.operation() !== 'operation' && f.keys.length === 1, 'rotated, no retry for a refusal');
  const second = await f.call('monthly', false, 'web');
  assert(second.destination === 'checkout' && f.creates() === 1 && f.keys.at(-1) === `plot-checkout-${f.operation()}`, 'the next try opens checkout');
});
Deno.test('a network failure retries on the same key', async () => {
  const f = fixture(); f.dropNext();
  const error = await f.call().catch(e => e);
  assert(error?.type === 'StripeConnectionError' && f.operation() === 'operation', 'an uncertain create keeps its key');
  const retried = await f.call();
  assert(retried.destination === 'checkout' && f.creates() === 1 && f.keys.every(k => k === 'plot-checkout-operation'), 'the retry replays the same key');
});
Deno.test('only a definite 400 counts as a rejected create', () => {
  assert(createRejection({ type: 'StripeInvalidRequestError', statusCode: 400 }) === 'invalid', 'invalid request');
  assert(createRejection({ type: 'StripeIdempotencyError', statusCode: 400 }) === 'mismatch', 'mismatch');
  for (const err of [{ type: 'StripeIdempotencyError', statusCode: 409 }, { type: 'StripeRateLimitError', statusCode: 429 }, { type: 'StripeAPIError', statusCode: 500 }, { type: 'StripeConnectionError' }, new Error('timeout'), null]) {
    assert(createRejection(err) === null, JSON.stringify(err));
  }
});
