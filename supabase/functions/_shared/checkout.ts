import Stripe from 'npm:stripe@22.6.0';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { checkoutSubscriptionData, premiumTrialDays } from './billingPolicy.ts';

type Admin = SupabaseClient;
type Attempt = { operation_id: string; price_id: string; settings_url: string; session_id: string | null; started_at: string; lease_token: string; managed_payments: boolean };

// Only explicitly safe checkout messages may be returned to the client.
export class CheckoutPendingError extends Error {}
/** The client promised a free trial this customer cannot have: they have subscribed before, or their 14 days of everything are over. Nothing was created or charged. */
export class TrialUnavailableError extends Error {}

/**
 * How Stripe finally refused a Checkout create, or null when the refusal says
 * nothing certain about the key (no response, 409, 429, 5xx, anything else).
 * 'invalid': the parameters were rejected with a 400. 'mismatch': the key
 * belongs to an earlier request with different parameters.
 */
export function createRejection(err: unknown): 'invalid' | 'mismatch' | null {
  const { type, statusCode } = (err ?? {}) as { type?: string; statusCode?: number };
  if (statusCode !== 400) return null;
  if (type === 'StripeIdempotencyError') return 'mismatch';
  if (type === 'StripeInvalidRequestError') return 'invalid';
  return null;
}

/**
 * One Checkout per user. claim_billing_checkout holds a row lock and a lease, so
 * a second request while the first is in flight gets no row and must retry.
 * The operation id survives response loss, edge restarts and lease expiry, and
 * is the Stripe idempotency key. An open session is reused. A subscription that
 * is not canceled or incomplete_expired goes to the portal instead of a second Checkout.
 * `email` is the signed-in address: a Stripe customer with no email of its own
 * gets it, so Checkout opens with it filled in. `accountCreatedAt` is when the
 * account was made: its 14 days of everything are counted from it.
 */
export async function subscriptionCheckout(admin: Admin, stripe: Stripe, userId: string, price: string, settingsUrl: string, portal: (customer: string) => Promise<string>, expectTrial = false, platform: 'web' | 'ios' | 'android' | null = null, email: string | null = null, accountCreatedAt: string | null = null) {
  const { data, error } = await admin.rpc('claim_billing_checkout', { p_user_id: userId, p_price_id: price, p_settings_url: settingsUrl });
  if (error) throw error;
  if (!data) throw new CheckoutPendingError('Checkout is already being prepared. Please try again shortly.');
  let attempt = data as Attempt;
  const update = async (values: Record<string, unknown>) => {
    const { data: rows, error } = await admin.from('billing_checkout_attempts').update(values).eq('user_id', userId).eq('lease_token', attempt.lease_token).select('operation_id');
    if (error || !rows?.length) throw error || new Error('Checkout lease expired');
  };
  // A new operation id is a new Stripe idempotency key. Call it only once
  // nothing created under the old key can still be paid.
  const rotate = async () => {
    attempt = { ...attempt, operation_id: crypto.randomUUID(), price_id: price, settings_url: settingsUrl, session_id: null, managed_payments: true, started_at: new Date().toISOString() };
    await update({ operation_id: attempt.operation_id, price_id: price, settings_url: settingsUrl, session_id: null, managed_payments: true, started_at: attempt.started_at });
  };
  // Expire an open session that is being replaced. The signed expiry webhook
  // must distinguish a replaced link from abandonment, so the reason is
  // persisted first; if that fails, the usable old link is left intact.
  const supersede = async (id: string) => {
    await stripe.checkout.sessions.update(id, { metadata: { plot_expiry_reason: 'superseded' } });
    try {
      await stripe.checkout.sessions.expire(id);
    } catch (err) {
      // An uncertain response may still have expired the link. Clear the
      // replacement marker only when Stripe confirms it remains usable.
      try {
        const current = await stripe.checkout.sessions.retrieve(id);
        if (current.status === 'open') await stripe.checkout.sessions.update(id, { metadata: { plot_expiry_reason: '' } });
      } catch {
        console.warn('Checkout replacement marker could not be reconciled after an expiry error');
      }
      throw err;
    }
  };
  try {
    if (typeof attempt.managed_payments !== 'boolean') throw new CheckoutPendingError('Billing setup needs attention. Please try again later.');
    const { data: billing, error } = await admin.from('billing_customers').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    let customer = billing?.stripe_customer_id;
    if (!customer) {
      const created = await stripe.customers.create({ metadata: { supabase_user_id: userId } }, { idempotencyKey: `plot-customer-${userId}` });
      const { error } = await admin.from('billing_customers').upsert({ user_id: userId, stripe_customer_id: created.id }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (error) throw error;
      const { data: saved, error: readError } = await admin.from('billing_customers').select('stripe_customer_id').eq('user_id', userId).single();
      if (readError || !saved) throw readError || new Error('Customer mapping unavailable');
      customer = saved.stripe_customer_id;
    }
    // A cancelled subscription means they have already had the trial; incomplete_expired never started.
    let hadSubscription = false;
    for await (const sub of stripe.subscriptions.list({ customer, status: 'all', limit: 100 })) {
      if (!['canceled', 'incomplete_expired'].includes(sub.status)) return { url: await portal(customer), destination: 'portal' as const };
      if (sub.status === 'canceled') hadSubscription = true;
    }
    // Checkout shows the customer's own email and cannot also take customer_email,
    // so a customer without one gets the signed-in address first. An email the
    // customer already has (changed in the portal, say) is left alone. Best
    // effort: a failure here only means an empty email field, never a stopped checkout.
    if (email) {
      try {
        const current = await stripe.customers.retrieve(customer);
        if (!(current as Stripe.DeletedCustomer).deleted && !(current as Stripe.Customer).email) await stripe.customers.update(customer, { email });
      } catch {
        console.warn('Checkout email prefill skipped');
      }
    }
    // Once "one type is free" is on (a row in free_type_rule, 20261213100000)
    // every account gets 14 days of everything, and a first subscription is
    // not charged until they end: the days still left become the Stripe trial
    // (premiumTrialDays). With none left, or after an earlier subscription, the
    // charge is immediate. A failed read stops the checkout: guessing either
    // way would give free days nobody is owed or charge someone promised them.
    const { data: rule, error: ruleError } = await admin.from('free_type_rule').select('id, starts_at').limit(1);
    if (ruleError) throw ruleError;
    const ruleStartsAt = rule?.length ? String(rule[0].starts_at ?? '') : null;
    // Counted from when this attempt started, so a replay of the same Stripe
    // idempotency key sends the same number. rotate() restarts that clock.
    const trialDays = () => premiumTrialDays({ hadSubscription, ruleStartsAt, accountCreatedAt, at: attempt.started_at });
    // Before any session is reused or created: free days were promised on
    // screen and this customer has none. Fail closed instead of opening a
    // checkout that charges at once.
    const refuseBrokenPromise = () => {
      if (expectTrial && trialDays() === 0) throw new TrialUnavailableError('The free trial is not available');
    };
    refuseBrokenPromise();
    if (attempt.session_id) {
      const session = await stripe.checkout.sessions.retrieve(attempt.session_id);
      if (session.status === 'complete') {
        const id = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
        const sub = id ? await stripe.subscriptions.retrieve(id) : null;
        if (!sub || !['canceled', 'incomplete_expired'].includes(sub.status)) throw new CheckoutPendingError('Your previous payment is being confirmed. Please try again shortly.');
      }
      // An open session is reused, except one opened without free days for
      // someone now promised them (a session from before the days-left rule,
      // 31 Dec 2026, would charge at once). That one is replaced below.
      const keepsPromise = !expectTrial || Boolean(session.metadata?.plot_trial_days);
      if (session.status === 'open' && keepsPromise && attempt.price_id === price && attempt.managed_payments && session.managed_payments?.enabled) return { url: session.url!, destination: 'checkout' as const, session };
      if (session.status === 'open') await supersede(session.id);
      // Stripe confirmed the old session cannot complete. Only now start a new operation.
      await rotate();
    }
    // When the key itself cannot tell us whether a session was created under
    // it, ask Stripe for this customer's open sessions and expire them. A
    // completed one already sent this request to the portal above (its
    // subscription is live), so afterwards nothing from the old key can be
    // paid and a new key is safe.
    const retireUnknownOperation = async () => {
      for await (const open of stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 })) {
        if (open.client_reference_id === userId) await supersede(open.id);
      }
      await rotate();
    };
    // Never replay an uncertain creation beyond Stripe's 24-hour idempotency
    // window: the key may no longer deduplicate. Start a new operation instead,
    // after expiring anything the old one may have opened.
    if (Date.now() - Date.parse(attempt.started_at) > 23 * 3600000) await retireUnknownOperation();
    // plot_platform is analytics only. Stripe rejects a replayed idempotency key
    // whose parameters differ, so an uncertain attempt started before this field
    // existed, or from another device, is replayed with the tag it was first sent with.
    const createSession = (tag: 'web' | 'ios' | 'android' | null) => {
      // Worked out for each send, not once: a rotation (above, or in the retry
      // below) restarts the attempt's clock, and the last free day may have run
      // out since the promise was first checked. Within one key it never changes.
      refuseBrokenPromise();
      const days = trialDays();
      const subscriptionData = checkoutSubscriptionData(userId, days);
      // plot_trial_days records the free days on the session, so a reused open
      // session can be told from one that charges at once. Left out at 0.
      const trialTag: Record<string, string> = days > 0 ? { plot_trial_days: String(days) } : {};
      return stripe.checkout.sessions.create({
      mode: 'subscription', customer,
      // Omit new parameters when recovering a pre-migration idempotency key.
      ...(attempt.managed_payments ? { managed_payments: { enabled: true }, integration_identifier: 'plot_managed_qvtnzark' } : {}),
      line_items: [{ price: attempt.price_id, quantity: 1 }],
      client_reference_id: userId, metadata: { supabase_user_id: userId, ...trialTag, ...(tag ? { plot_platform: tag } : {}) },
      subscription_data: tag
        ? { ...subscriptionData, metadata: { ...subscriptionData.metadata, plot_platform: tag } }
        : subscriptionData,
      success_url: `${attempt.settings_url}?checkout=success`, cancel_url: `${attempt.settings_url}?checkout=cancelled`,
      allow_promotion_codes: true,
    }, { idempotencyKey: `plot-checkout-${attempt.operation_id}` });
    };
    const tags = [platform, ...([null, 'web', 'ios', 'android'] as const).filter(tag => tag !== platform)];
    // Tries every platform tag on the current key (see createSession above).
    const createOnKey = async () => {
      for (const [index, tag] of tags.entries()) {
        try {
          return await createSession(tag);
        } catch (err) {
          if (index === tags.length - 1 || (err as { type?: string } | null)?.type !== 'StripeIdempotencyError') throw err;
        }
      }
      throw new Error('Checkout session was not created');
    };
    let session: Stripe.Checkout.Session | null = null;
    let retried = false;
    while (!session) {
      try {
        session = await createOnKey();
      } catch (err) {
        // Stripe may store a refused create under its idempotency key and
        // replay the refusal for a day (it saves requests that started
        // executing; ones that fail validation are not saved). Either way a
        // definite 400 means this key cannot produce a usable session, so
        // moving to a new key is safe. A network failure, a timeout, a 409
        // (key in use), a 429 or a 5xx keeps the same key: that replay is
        // what makes an uncertain create safe.
        const rejection = createRejection(err);
        if (!rejection) throw err;
        // Logged before recovery, so the real Stripe 400 is on record even if
        // moving the key fails below.
        const { code, message } = err as { code?: string; message?: string };
        console.error(`Checkout create refused (${rejection}${code ? `, ${code}` : ''}): ${String(message ?? '').slice(0, 300)}`);
        try {
          if (rejection === 'invalid') {
            // The parameters were refused, so no session exists for this key (a
            // stored success would have been replayed or reported as a mismatch).
            await rotate();
          } else {
            // Every platform tag differs from the first request under this key, so
            // that request may have opened a session with other parameters.
            await retireUnknownOperation();
          }
        } catch (recoveryErr) {
          console.error(`Checkout key could not be moved on: ${recoveryErr instanceof Error ? recoveryErr.message : String(recoveryErr)}`);
          throw err;
        }
        // A refused request would be refused again, so "invalid" waits for the
        // next try. A mismatch was about the old key only: try the new key
        // once, here, so the person does not see an error first. Never more
        // than once.
        if (rejection === 'invalid' || retried) throw err;
        retried = true;
      }
    }
    if (!session) throw new Error('Checkout session was not created');
    await update({ session_id: session.id });
    if (!attempt.managed_payments) throw new CheckoutPendingError('Your checkout was updated. Please choose your plan again.');
    if (attempt.price_id !== price) throw new CheckoutPendingError('A previous plan checkout was recovered. Please choose your plan again.');
    return { url: session.url!, destination: 'checkout' as const, session };
  } finally {
    // A stale worker cannot release a newer worker's lease.
    await admin.from('billing_checkout_attempts').update({ lease_until: null, lease_token: null }).eq('user_id', userId).eq('lease_token', attempt.lease_token);
  }
}
