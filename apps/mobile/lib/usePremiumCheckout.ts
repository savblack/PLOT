/**
 * Premium checkout on the phone. Plot never takes the payment in the app:
 * Upgrade asks stripe-billing for a Stripe Checkout URL for the signed-in user
 * and opens it in the phone's browser. When the person comes back to the app we
 * re-read their profile, because the webhook that grants Premium may already
 * have landed. Web does the same thing with a page redirect (usePremium.js).
 *
 * There is no in-app purchase and there will not be one (PLO-526, decided).
 * Upgrade and Manage subscription both open Stripe in the browser. Apple lets
 * an app link out to external purchase without an entitlement only on the US
 * storefront (@plot/core/purchaseLinkOut.js), so `allowed` is false until the
 * storefront is read and permits it, and both controls draw nothing elsewhere.
 *
 * `checkoutAvailable` follows billing-availability: true open, false closed
 * (the control becomes the waitlist, as on web), null not known yet (treated as
 * open, and a closed answer from the server is still mapped onto the closed state).
 *
 * The free trial, as on web (apps/web/src/hooks/usePremium.js): `trialEligible`
 * is true for a signed-in viewer with no subscription on Plot's record, and
 * then the control says Start free trial and the checkout request carries
 * `expectTrial`. If Stripe knows of an earlier subscription, the server refuses
 * with `trial_unavailable` instead of charging; the promise is then dropped for
 * the rest of the session and the control goes back to Upgrade to Premium.
 *
 * The handoff to Stripe is counted by the same core helper as web
 * (`redirectToCheckout`): one event just before the browser opens, one if the
 * request or the open fails. See docs/analytics/checkout-outcomes.md.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { loadCheckoutAvailability } from '@plot/core/checkoutAvailability.js';
import { trialEligible as billingTrialEligible } from '@plot/core/billing.js';
import { useFirstChargeDate } from '@plot/core/useFirstChargeDate.js';
import { useBillingStatusResult } from '@plot/core/useBillingStatus.js';
import { checkoutErrorMessage, redirectToCheckout, requestBillingUrl, waitlistMailto } from '@plot/core/premiumCheckout.js';
import { canLinkOutToPurchase } from '@plot/core/purchaseLinkOut.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { useOptionalAppData } from '../contexts/AppDataContext';
import { BROWSER_CHECKOUT_ENABLED } from './launchFeatures';
import { flushAnalytics, track } from './analytics';
import { getStorefrontCountry } from '../modules/plot-storefront';

export type CheckoutResult = 'opened' | 'closed' | 'failed';

// Viewers the server refused a promised trial for, for the life of the app.
const trialRefusedFor = new Set<string>();

export function usePremiumCheckout(active = true) {
  const appData = useOptionalAppData();
  const refreshProfile = appData?.refreshProfile;
  const userId: string | null = appData?.userId ?? null;
  const { data: billing, ready: billingReady } = useBillingStatusResult(userId);
  const [trialRefused, setTrialRefused] = useState(() => !!userId && trialRefusedFor.has(userId));
  const refused = trialRefused || !!(userId && trialRefusedFor.has(userId));
  const trialEligible = !refused && billingTrialEligible(billing);
  // Inside their 14 days of everything and never subscribed: checkout takes the
  // card and the first charge waits for the day they end (ISO), or null. As on
  // web (usePremium.js); the same refusal drops this promise too.
  const { date: chargeDate, pending: chargeDatePending } = useFirstChargeDate(userId, billing);
  const freeDaysUntil: string | null = refused ? null : chargeDate;
  const [checkoutAvailable, setCheckoutAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storefront, setStorefront] = useState<string | null>(null);
  // False until the storefront read answers (always true when browser checkout is off).
  const [storefrontKnown, setStorefrontKnown] = useState(!BROWSER_CHECKOUT_ENABLED);
  const awaitingReturn = useRef(false);
  const allowed = BROWSER_CHECKOUT_ENABLED && canLinkOutToPurchase({ platform: Platform.OS, storefront });

  useEffect(() => {
    if (!active || !BROWSER_CHECKOUT_ENABLED) return;
    let on = true;
    getStorefrontCountry().then(c => { if (on) { setStorefront(c); setStorefrontKnown(true); } });
    return () => { on = false; };
  }, [active]);

  useEffect(() => {
    if (!active || !allowed) return;
    let on = true;
    loadCheckoutAvailability()
      .then((value: boolean | null) => { if (on && value !== null) setCheckoutAvailable(value); })
      .catch(() => {});
    return () => { on = false; };
  }, [active, allowed]);

  // Back from the browser: the Premium badge may have changed, so read it again
  // now and once more shortly after, in case the webhook is a few seconds behind.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !awaitingReturn.current) return;
      awaitingReturn.current = false;
      setBusy(false);
      refreshProfile?.();
      setTimeout(() => refreshProfile?.(), 5000);
    });
    return () => sub.remove();
  }, [refreshProfile]);

  const closed = checkoutAvailable === false;

  const start = useCallback(async (plan: string = 'monthly'): Promise<CheckoutResult> => {
    if (busy || !allowed) return 'failed';
    if (closed) return 'closed';
    setError(null);
    setBusy(true);
    try {
      // The shared handoff (also web's): it sends the request, records
      // premium_checkout_redirect_attempted just before the browser opens, and
      // premium_checkout_browser_failed if the request or the open throws.
      await redirectToCheckout(plan, {
        request: requestBillingUrl,
        navigate: (url: string) => {
          awaitingReturn.current = true;
          return Linking.openURL(url);
        },
        // The app is about to go to the background, so send now rather than
        // with the next batch (web's counterpart is its immediate beacon).
        track: (event, props) => { track(event, props); flushAnalytics(); },
        // Either promise made on screen: the 7-day trial, or no charge until the 14 days end.
        expectTrial: trialEligible || Boolean(freeDaysUntil),
        platform: Platform.OS,
      });
      return 'opened';
    } catch (e) {
      awaitingReturn.current = false;
      setBusy(false);
      const err = e as { status?: number; code?: string; message?: string };
      if (err?.code === 'premium_coming_soon') {
        setCheckoutAvailable(false);
        return 'closed';
      }
      // Nothing was charged or created. The control becomes Upgrade to Premium
      // and the server's sentence says why; pressing it again is a plain checkout.
      if (err?.code === 'trial_unavailable') {
        if (userId) trialRefusedFor.add(userId);
        setTrialRefused(true);
      }
      setError(checkoutErrorMessage(err?.status, err?.message, PLANS_PAGE.checkoutMessage, {
        code: err?.code,
        closed: PLANS_PAGE.checkoutClosed,
        unavailable: PLANS_PAGE.checkoutUnavailable,
      }));
      return 'failed';
    }
  }, [busy, closed, allowed, trialEligible, freeDaysUntil, userId]);

  /** Stripe's customer portal (cancel, payment method, invoices) in the browser. */
  const openPortal = useCallback(async (): Promise<CheckoutResult> => {
    if (busy || !allowed) return 'failed';
    setError(null);
    setBusy(true);
    try {
      const url = await requestBillingUrl('portal');
      awaitingReturn.current = true;
      await Linking.openURL(url);
      return 'opened';
    } catch (e) {
      awaitingReturn.current = false;
      setBusy(false);
      setError((e as Error)?.message || PLANS_PAGE.checkoutUnavailable);
      return 'failed';
    }
  }, [busy, allowed]);

  /** While checkout is closed the control is the waitlist: no payment, just an email. */
  const joinWaitlist = useCallback(() => {
    void Linking.openURL(waitlistMailto(PLANS_PAGE.waitlistSubject)).catch(() => {});
  }, []);

  /** What the control says: Opening…, the waitlist, Start free trial, or Upgrade to Premium. */
  const label = busy ? PLANS_PAGE.premium.opening
    : closed ? PLANS_PAGE.waitlistAction
      : trialEligible ? PLANS_PAGE.startTrialAction
        : PLANS_PAGE.upgradeAction;

  return { allowed, storefrontKnown, checkoutAvailable, closed, busy, error, label, start, openPortal, joinWaitlist, trialEligible, freeDaysUntil,
    // Also false while the read that says when the first charge lands is out,
    // so a sheet holds its price line until it knows which one to show.
    billingReady: billingReady && !chargeDatePending };
}
