import { useEffect, useState } from 'react';
import { firstChargeWaitsUntil } from './billing.js';
import { loadFreePlan } from './freeType.js';

/**
 * For the purchase screens on web and iPhone: when a first subscription started
 * now would first be charged (ISO), or null when the charge is immediate or not
 * known yet. See firstChargeWaitsUntil in billing.js.
 *
 * The free plan is read only for an account that could be owed the days (a
 * billing read with nothing on it and no card trial), through the read every
 * other screen shares.
 *
 * @param {string | null | undefined} userId
 * @param {Parameters<typeof firstChargeWaitsUntil>[0]} billing get_my_billing_status, as useBillingStatus returns it.
 * `pending` is true while that read is out, so a screen can hold its price
 * sentence back instead of showing "charged now" and swapping it. A failed
 * read ends it: nothing is promised and nothing waits for ever.
 *
 * @returns {{ date: string | null, pending: boolean }}
 */
export function useFirstChargeDate(userId, billing) {
  // Asked with no plan first: an empty plan with a date far ahead passes every
  // test the billing read can fail, so this is "could be owed the days".
  const mayWait = Boolean(userId) && firstChargeWaitsUntil(billing, { trialEndsAt: '9999-01-01T00:00:00Z' }) !== null;
  const [held, setHeld] = useState(null);

  useEffect(() => {
    if (!mayWait) return undefined;
    let live = true;
    // The key useFreePlan uses for an account that is not Premium, so the two share one read.
    loadFreePlan(`${userId}:false`).then((plan) => {
      if (live) setHeld({ userId, plan: plan.error ? null : plan });
    });
    return () => { live = false; };
  }, [mayWait, userId]);

  const answered = held?.userId === userId;
  return {
    date: mayWait && answered ? firstChargeWaitsUntil(billing, held.plan) : null,
    pending: mayWait && !answered,
  };
}
