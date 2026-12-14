// The Premium paywall (Stage B; Figma "UpgradeSheet"): what the sheet may
// offer, given what billing has said. DOM-free. The prices and the sentence
// under the button are the ones the live sheet shows (PLANS_PAGE), so the two
// cannot disagree about what is charged.
import { PLANS_PAGE } from './copy/plansPage.js';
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
 * - `pending`: the first billing read is still out, so the sheet does not yet
 *   know whether a trial applies. It holds the offer back rather than show one
 *   promise and swap it; `waited` ends that, so a stuck read never leaves a
 *   sheet with no button.
 *
 * @param {{ checkoutAvailable?: boolean | null, trialEligible?: boolean, billingReady?: boolean } | null | undefined} premium
 * @param {boolean} [waited]
 * @returns {{ open: boolean, trial: boolean, pending: boolean }}
 */
export function paywallOffer(premium, waited = false) {
  const open = premium?.checkoutAvailable !== false;
  return {
    open,
    trial: open && premium?.trialEligible === true,
    pending: premium?.billingReady === false && !waited,
  };
}

/**
 * The sentence under the button: the chosen plan's price and how often.
 * Nothing while checkout is closed.
 * @param {{ open: boolean, trial: boolean }} offer
 * @param {PaywallPlan} plan
 * @returns {string | null}
 */
export function paywallTerms(offer, plan) {
  if (!offer.open) return null;
  return (offer.trial ? S.afterTrial : S.price)[plan] ?? null;
}
