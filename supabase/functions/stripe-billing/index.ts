/**
 * stripe-billing
 *
 * Authenticated billing actions for the Plot Premium subscription:
 *   POST ?action=checkout  {plan: 'monthly' | 'yearly'} -> {url}  Stripe Checkout
 *   POST ?action=portal                                 -> {url}  Customer Portal
 *   POST ?action=tip       {amount: 500}                -> {url}  One-time Stripe Checkout
 *
 * Reuses the caller's existing Stripe customer (from billing_customers) so a
 * cancel/resubscribe never creates a duplicate customer. The Supabase user id
 * is stamped as client_reference_id and as metadata on both the session and
 * the subscription — subscription metadata survives renewals, which is what
 * the webhook falls back to if the mapping row is ever missing.
 *
 * Secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY.
 */
import Stripe from 'npm:stripe@22.6.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { serviceKey } from '../_shared/serviceKey.ts';
import { CheckoutPendingError, TrialUnavailableError, subscriptionCheckout } from '../_shared/checkout.ts';
import { checkoutClosedToAll, checkoutConfigLog, checkoutConfigStatus, checkoutPlan, checkoutPlatform, checkoutExpectsTrial, matchesPremiumPrice, billingSettingsUrl, hasStripeSubscription, mayStartCheckout } from '../_shared/billingPolicy.ts';
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts';
import { capturePostHogEvent, normaliseCurrency } from '../_shared/posthog.ts';
import { checkoutEventUuid, checkoutSessionProperties } from '../_shared/checkoutAnalytics.ts';
import { errorText, reportLog } from '../_shared/posthogLog.ts';

// Wildcard CORS was needless here — unlike newsletter-subscribe (called by
// arbitrary email clients and marketing embeds), this is only ever called
// from the app itself. Not directly exploitable given the bearer-token auth
// below, but tightened for defense-in-depth.
function allowedOrigin(origin: string | null) {
  if (!origin) return 'https://app.theplot.tv';
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return origin;
    if (hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv')) return origin;
  } catch { /* use canonical origin */ }
  return 'https://app.theplot.tv';
}

function corsHeadersFor(req: Request) {
  return {
    'Access-Control-Allow-Origin': allowedOrigin(req.headers.get('Origin')),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
  httpClient: Stripe.createFetchHttpClient(),
});

const SETTINGS_URL = billingSettingsUrl(Deno.env.get('STRIPE_SETTINGS_URL'));
const TIP_MIN_AMOUNT = 100;
const TIP_MAX_AMOUNT = 50000;

// Once per isolate. Supabase logs show the switch without a dashboard read of the secret.
let loggedCheckoutConfig = false;
function logCheckoutConfig(enabled: string | undefined, pilotIds: string | undefined) {
  if (loggedCheckoutConfig) return;
  loggedCheckoutConfig = true;
  console.log(`stripe-billing: ${checkoutConfigLog(enabled, pilotIds)}`);
}

async function captureCheckoutFailure(userId: string, reason: string, plan: string | null = null, platform: string | null = null) {
  try {
    await capturePostHogEvent('premium_checkout_failed', userId, {
      channel: 'stripe',
      checkout_type: 'subscription',
      livemode: /^(sk|rk)_live_/.test(Deno.env.get('STRIPE_SECRET_KEY') ?? ''),
      reason,
      stage: reason === 'checkout_pending' ? 'pending' : reason === 'invalid_plan' ? 'validation' : 'creation',
      plan,
      platform,
    });
  } catch (err) {
    // Analytics must never change the billing response or cause a Stripe
    // checkout attempt to be retried.
    reportLog('stripe-billing', 'error', `stripe-billing: checkout failure capture failed for ${userId}: ${errorText(err)}`, { distinctId: userId });
  }
}

async function createPortalUrl(customerId: string) {
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    configuration: Deno.env.get('STRIPE_PORTAL_CONFIGURATION') || undefined,
    return_url: SETTINGS_URL,
  });
  return session.url;
}

async function getAuthedUser(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return { user: null };
  const supabaseUser = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user }, error } = await supabaseUser.auth.getUser();
  if (error || !user) return { user: null };
  return { user };
}

Deno.serve(async (req) => {
  const headers = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const action = new URL(req.url).searchParams.get('action');
  const pilotIds = Deno.env.get('STRIPE_CHECKOUT_PILOT_USER_IDS');
  const checkoutEnabled = Deno.env.get('STRIPE_CHECKOUT_ENABLED');
  logCheckoutConfig(checkoutEnabled, pilotIds);

  // Operator read-back. The gateway has already verified this bearer (verify_jwt).
  // The body is the public switch and a count. No ids, price ids, or secret values.
  if (action === 'status') {
    if (!hasServiceRoleBearer(req)) return json({ error: 'Unauthorized' }, 401);
    return json(checkoutConfigStatus(checkoutEnabled, pilotIds));
  }

  // Checkout is open to everyone only when STRIPE_CHECKOUT_ENABLED is exactly "true".
  // Otherwise only the private pilot allowlist can start one, and with no pilot it is closed.
  if (action === 'checkout' && checkoutClosedToAll(checkoutEnabled, pilotIds)) {
    return json({ error: 'Plot Premium is coming soon.', code: 'premium_coming_soon' }, 503);
  }

  const { user } = await getAuthedUser(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  if (action === 'checkout' && !mayStartCheckout(user.id, checkoutEnabled, pilotIds)) {
    return json({ error: 'Plot Premium is coming soon.', code: 'premium_coming_soon' }, 503);
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    serviceKey(),
  );
  const { data: billing, error: billingError } = await admin
    .from('billing_customers')
    .select('stripe_customer_id, stripe_subscription_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (billingError) {
    if (action === 'checkout') await captureCheckoutFailure(user.id, 'billing_account_unavailable');
    return json({ error: 'Could not load billing account' }, 503);
  }

  if (action === 'checkout') {
    const body = await req.json().catch(() => null);
    const plan = checkoutPlan(body);
    const expectTrial = checkoutExpectsTrial(body);
    const platform = checkoutPlatform(body);
    if (!plan) {
      await captureCheckoutFailure(user.id, 'invalid_plan', null, platform);
      return json({ error: 'Choose a monthly or yearly plan' }, 400);
    }

    const price = plan === 'yearly'
      ? Deno.env.get('STRIPE_PRICE_YEARLY')
      : Deno.env.get('STRIPE_PRICE_MONTHLY');
    if (!price) {
      await captureCheckoutFailure(user.id, 'billing_not_configured', plan, platform);
      return json({ error: 'Billing is not configured' }, 500);
    }

    try {
      const configuredPrice = await stripe.prices.retrieve(price);
      if (!matchesPremiumPrice(configuredPrice, plan)) {
        await captureCheckoutFailure(user.id, 'price_mismatch', plan, platform);
        return json({ error: 'Billing price configuration needs attention' }, 503);
      }

      const result = await subscriptionCheckout(admin, stripe, user.id, price, SETTINGS_URL, createPortalUrl, expectTrial, platform);
      // Capture only after Stripe has returned a real Checkout URL. The gate
      // above stays closed until launch, so preview clicks cannot masquerade as
      // checkout starts.
      try {
        if (result.destination === 'checkout') {
          await capturePostHogEvent('premium_checkout_started', user.id, {
            ...checkoutSessionProperties(result.session),
            plan,
            price_id: configuredPrice.id,
            amount: typeof configuredPrice.unit_amount === 'number' ? configuredPrice.unit_amount / 100 : null,
            currency: normaliseCurrency(configuredPrice.currency),
          }, new Date(result.session.created * 1000).toISOString(), await checkoutEventUuid('premium_checkout_started', result.session.id));
        }
      } catch (err) {
        reportLog('stripe-billing', 'error', `stripe-billing: PostHog capture failed for ${user.id}: ${errorText(err)}`, { distinctId: user.id });
      }
      return json({ url: result.url });
    } catch (err) {
      if (err instanceof CheckoutPendingError) {
        await captureCheckoutFailure(user.id, 'checkout_pending', plan, platform);
        return json({ error: err.message }, 409);
      }
      // The button promised a trial this customer cannot have: they have had
      // one, or the 14 days of everything are on (checkout.ts). No session
      // was created. The client relabels the button and the person can ask again.
      if (err instanceof TrialUnavailableError) {
        await captureCheckoutFailure(user.id, 'trial_unavailable', plan, platform);
        return json({ error: 'The free trial isn’t available. You can still upgrade to Premium.', code: 'trial_unavailable' }, 409);
      }
      await captureCheckoutFailure(user.id, 'stripe_error', plan, platform);
      reportLog('stripe-billing', 'error', `Checkout session failed: ${errorText(err)}`, { distinctId: user.id });
      return json({ error: 'Could not start checkout' }, 500);
    }
  }

  if (action === 'portal') {
    if (!hasStripeSubscription(billing)) {
      return json({ error: 'No subscription found' }, 404);
    }
    try {
      return json({ url: await createPortalUrl(billing.stripe_customer_id) });
    } catch (err) {
      reportLog('stripe-billing', 'error', `Portal session failed: ${errorText(err)}`, { distinctId: user.id });
      return json({ error: 'Could not open billing portal' }, 500);
    }
  }

  if (action === 'tip') {
    let amount = 500;
    try {
      const body = await req.json();
      if (Number.isFinite(body?.amount)) amount = Math.round(Number(body.amount));
    } catch { /* default to A$5 */ }

    if (amount < TIP_MIN_AMOUNT || amount > TIP_MAX_AMOUNT) {
      return json({ error: 'Tip amount must be between A$1 and A$500' }, 400);
    }

    try {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer: billing?.stripe_customer_id ?? undefined,
        customer_email: billing?.stripe_customer_id ? undefined : user.email,
        client_reference_id: user.id,
        metadata: {
          kind: 'tip',
          supabase_user_id: user.id,
        },
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'aud',
            unit_amount: amount,
            product_data: {
              name: 'Plot Tip',
              description: 'One-time support for Plot',
            },
          },
        }],
        success_url: `${SETTINGS_URL}?tip=thanks`,
        cancel_url: `${SETTINGS_URL}?tip=cancelled`,
      });
      return json({ url: session.url });
    } catch (err) {
      reportLog('stripe-billing', 'error', `Tip checkout session failed: ${errorText(err)}`, { distinctId: user.id });
      return json({ error: 'Could not start tip checkout' }, 500);
    }
  }

  return json({ error: 'Unknown action' }, 400);
});
