/**
 * Plot Premium — shared plan constants and pure helpers.
 *
 * Lives in core so the mobile app inherits the same plan rules. Anything
 * web-only (Stripe checkout redirects) belongs in hooks/usePremium.js,
 * not here. These values mirror the server-side enforcement
 * (premium_extras_on() / can_create_custom_list() in Postgres) — the DB is the
 * authority, the client only pre-checks for friendlier UX.
 *
 * Public pricing copy lives in packages/core/copy/plansPage.js (US$3 / US$24,
 * taxes included, 7-day card-required trial). Do not reintroduce hardcoded plan price labels here.
 */

export const FREE_CUSTOM_LIST_CAP = 5;

export const PREMIUM_PLANS = Object.freeze({
  monthly: Object.freeze({ id: 'monthly', label: 'US$3/mo', amount: 3, currency: 'USD' }),
  yearly: Object.freeze({ id: 'yearly', label: 'US$24/yr', amount: 24, currency: 'USD' }),
});

export function isPremiumProfile(profile) {
  return !!profile?.is_premium;
}

/**
 * Whether one more custom list may be made. Past the free five it takes
 * Premium's extras: a member, or an account inside its 14 days (freeType.js
 * premiumExtrasOn, which the database mirrors in premium_extras_on()). After
 * the 14 days every list made during them stays and stays editable; only a
 * new one past five is refused.
 *
 * @param {number} listCount The lists the person already owns.
 * @param {boolean | null | undefined} premiumExtras premiumExtrasOn()'s answer
 *   (useApp().premiumExtras on web, useAppData().premiumExtras on iPhone).
 *   Anything but true is the free five.
 * @returns {boolean}
 */
export function canCreateCustomList(listCount, premiumExtras) {
  return premiumExtras === true || listCount < FREE_CUSTOM_LIST_CAP;
}

/** Turn the edge functions' `premium_required` 403 into a human message. */
export function friendlyPremiumError(message) {
  return message === 'premium_required'
    ? 'This is a Plot Premium feature. Upgrade from Settings to unlock it.'
    : message;
}
