// The Premium paywall (Stage B; Figma "UpgradeSheet"): what the sheet may
// offer, given what billing has said. DOM-free. The prices and the sentence
// under the button are the ones the live sheet shows (PLANS_PAGE), so the two
// cannot disagree about what is charged.
import { PLANS_PAGE } from './copy/plansPage.js';
import { planDate } from './freeType.js';
import { SETTINGS_STAGE_B } from './copy/settingsStageB.js';

const P = SETTINGS_STAGE_B.paywall;
const S = PLANS_PAGE.upgradeSheet;

/** @typedef {'yearly' | 'monthly'} PaywallPlan */

/**
 * The two plans, yearly first (the plan the sheet opens on).
 * @type {ReadonlyArray<{ id: PaywallPlan, name: string, price: string }>}
 */
export const PAYWALL_PLANS = Object.freeze([
  Object.freeze({ id: 'yearly', name: P.yearly, price: P.yearlyPrice }),
  Object.freeze({ id: 'monthly', name: P.monthly, price: P.monthlyPrice }),
]);

/**
 * What the sheet can show.
 * - `open`: checkout is for sale. False is the waitlist state: no plans, no price line.
 * - `trial`: the button may promise the free trial (a signed-in viewer who has
 *   never subscribed).
 * - `freeUntil`: the first charge waits for the end of the account's 14 days
 *   (ISO, from useFirstChargeDate); null when it does not. Never with `trial`:
 *   the 7-day trial is only on while the 14 days rule is off.
 * - `pending`: the first billing read is still out, so the sheet does not yet
 *   know whether a trial applies. It holds the offer back rather than show one
 *   promise and swap it; `waited` ends that, so a stuck read never leaves a
 *   sheet with no button.
 *
 * @param {{ checkoutAvailable?: boolean | null, trialEligible?: boolean, billingReady?: boolean, freeDaysUntil?: string | null } | null | undefined} premium
 * @param {boolean} [waited]
 * @returns {{ open: boolean, trial: boolean, freeUntil: string | null, pending: boolean }}
 */
export function paywallOffer(premium, waited = false) {
  const open = premium?.checkoutAvailable !== false;
  return {
    open,
    trial: open && premium?.trialEligible === true,
    freeUntil: open && typeof premium?.freeDaysUntil === 'string' ? premium.freeDaysUntil : null,
    pending: premium?.billingReady === false && !waited,
  };
}

/**
 * The sentence under the button: the chosen plan's price and how often.
 * Nothing while checkout is closed.
 * @param {{ open: boolean, trial: boolean, freeUntil?: string | null }} offer
 * @param {PaywallPlan} plan
 * @returns {string | null}
 */
export function paywallTerms(offer, plan) {
  if (!offer.open) return null;
  if (offer.trial) return S.afterTrial[plan] ?? null;
  if (offer.freeUntil) return S.afterFreeDays(planDate(offer.freeUntil))[plan] ?? null;
  return S.price[plan] ?? null;
}
