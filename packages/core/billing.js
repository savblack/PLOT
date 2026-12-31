/** Authoritative entitlement read, shared by web and native callers. */
import { supabase } from './supabase.js';

/**
 * Billing UI must not infer a paid relationship from the cosmetic profile badge.
 * Failed or pending reads expose neither entitlement nor management controls.
 * @param {{ isPremium?: boolean, canManage?: boolean } | null | undefined} status
 */
export function billingAccess(status) {
  return {
    isPremium: status?.isPremium === true,
    canManage: status?.canManage === true,
  };
}

/**
 * Whether the purchase button may promise the free trial ("Start free trial").
 *
 * The server grants the trial at checkout to anyone Stripe shows no cancelled
 * subscription for (supabase/functions/_shared/checkout.ts). The client cannot
 * ask Stripe. It reads Plot's own record through get_my_billing_status and
 * says yes only when that read succeeded and shows nothing: not Premium, not
 * manageable (canManage, which needs a Stripe customer and a subscription id)
 * and no status. A failed or pending read and a signed-out visitor are no.
 *
 * It is also no once the 14 days of everything are on (`cardTrial: false`,
 * migration 20261213120000): those 14 days are the trial, and checkout gives
 * no card trial on top. A read from before that field existed has none, and
 * is treated as today: the trial is on.
 *
 * Plot's record can disagree with Stripe (a missed webhook, a restore), so
 * this is a label, not the decision. The checkout request says the trial was
 * promised (`expectTrial`) and the server refuses instead of charging when
 * Stripe says otherwise; usePremium then drops the promise.
 *
 * @param {{ isPremium?: boolean, canManage?: boolean, status?: string | null, cardTrial?: boolean } | null | undefined} status
 * @returns {boolean}
 */
export function trialEligible(status) {
  if (!status || typeof status !== 'object') return false;
  return status.isPremium === false && status.canManage === false && status.status == null && status.cardTrial !== false;
}

/**
 * When a first subscription started now would first be charged, or null when
 * the charge is immediate (or not known).
 *
 * Once the 14 days of everything are on, checkout does not charge a first
 * subscription until the account's own 14 days end: the days still left become
 * the Stripe trial (premiumTrialDays in supabase/functions/_shared/billingPolicy.ts).
 * This is the same question asked on screen, so the price can say "no charge
 * until January 15". It needs both reads: billing shows nothing (never
 * subscribed, the same test as trialEligible) with `cardTrial: false`, and the
 * free plan's 14 days are not over.
 *
 * A returning subscriber gets no free days, so a status of any kind is null.
 * Like trialEligible this is a label, not the decision: the checkout request
 * says free days were promised (`expectTrial`) and the server refuses instead
 * of charging when it disagrees.
 *
 * @param {{ isPremium?: boolean, canManage?: boolean, status?: string | null, cardTrial?: boolean } | null | undefined} status
 * @param {{ premium?: boolean, trialEndsAt?: string | null, trialEnded?: boolean } | null | undefined} plan The free plan (freeType.js loadFreePlan).
 * @param {number} [now] The clock, for the last check only: the database's own `trialEnded` comes first.
 * @returns {string | null} When the 14 days end (ISO).
 */
export function firstChargeWaitsUntil(status, plan, now = Date.now()) {
  if (!status || typeof status !== 'object') return null;
  if (status.isPremium !== false || status.canManage !== false || status.status != null || status.cardTrial !== false) return null;
  if (!plan || plan.premium === true || plan.trialEnded === true || typeof plan.trialEndsAt !== 'string') return null;
  const ends = Date.parse(plan.trialEndsAt);
  return Number.isFinite(ends) && ends > now ? plan.trialEndsAt : null;
}

/**
 * Never fall back to profiles.is_premium: that cosmetic mirror can outlive a
 * subscription when no new webhook arrives. Server access checks remain final.
 * @param {{ rpc: (name: string) => PromiseLike<{data: unknown, error: unknown}> }} [client]
 * @returns {Promise<boolean>}
 */
export async function loadPremiumEntitlement(client = supabase) {
  return (await readPremiumEntitlement(client)) === true;
}

/**
 * The same read, for a caller that must tell "no" from "could not ask": true
 * or false is the database's answer, null is a failed read (offline, a
 * timeout). A phone acts on losing Premium (it resets the app icon), so it
 * must not take a dropped connection for a cancellation.
 * @param {{ rpc: (name: string) => PromiseLike<{data: unknown, error: unknown}> }} [client]
 * @returns {Promise<boolean | null>}
 */
export async function readPremiumEntitlement(client = supabase) {
  try {
    const { data, error } = await client.rpc('is_premium');
    if (error || typeof data !== 'boolean') return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * A profile row with its Premium flag replaced by the entitlement just read.
 * The row's own is_premium is a badge the database refreshes on Stripe events
 * and on a schedule; after a cancellation or a failed renewal it can still say
 * true. Both apps show and unlock from the entitlement, never from the badge.
 * @template {{ is_premium?: boolean | null } | null | undefined} P
 * @param {P} profile
 * @param {boolean | null} entitled What loadPremiumEntitlement() or
 *   readPremiumEntitlement() answered. Null (the read failed) changes nothing:
 *   the row keeps what it said, and the database still refuses what it must.
 * @returns {P}
 */
export function withEntitlement(profile, entitled) {
  if (!profile || entitled == null) return profile;
  return profile.is_premium === entitled ? profile : { ...profile, is_premium: entitled };
}
