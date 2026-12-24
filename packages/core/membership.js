// What Settings › Billing shows a Premium member: where their membership
// stands and when it next changes. Pure, so web and mobile read it the same
// way. The input is get_my_billing_status (see useBillingStatus.js).
//
// Before this, a paying member saw the same three-line sales pitch as a Free
// viewer (design audit, 10 Nov 2026, pick 3.4 A: a membership card).

import { CUSTOM_LOOKS_ENABLED, MEDIA_CATALOG_ENABLED, PERSON_ALERTS_ENABLED } from './features.js';

/**
 * @typedef {'attention' | 'ending' | 'trial' | 'active' | 'granted'} MembershipState
 *   attention  a payment failed and Stripe is retrying
 *   ending     cancelled, with paid time left
 *   trial      inside the free trial
 *   active     paying, renewing
 *   granted    Premium given by Plot, with no Stripe subscription
 */

/**
 * @param {{ status?: string | null, cancelAtPeriodEnd?: boolean, periodEnd?: string | null } | null | undefined} billing
 * @param {{ isPremium: boolean, canManage: boolean }} access  from billingAccess()
 * @returns {MembershipState | null} null when the viewer is not a member
 */
export function membershipState(billing, { isPremium, canManage }) {
  if (!isPremium) return null;
  if (!canManage) return 'granted';
  if (billing?.status === 'past_due' || billing?.status === 'unpaid') return 'attention';
  if (billing?.cancelAtPeriodEnd) return 'ending';
  if (billing?.status === 'trialing') return 'trial';
  return 'active';
}

/**
 * Whether to offer "Get Premium again": the person had a Stripe subscription
 * that has ended, so Settings would otherwise show only Manage subscription.
 * A payment that needs attention is not this: the portal is where that is
 * fixed, and Premium comes back on its own once it is paid.
 *
 * The way back is the ordinary checkout (stripe-billing reuses their Stripe
 * customer and, as they have had a subscription, adds no trial).
 *
 * @param {{ status?: string | null } | null | undefined} billing
 * @param {{ isPremium: boolean, canManage: boolean }} access  from billingAccess()
 * @returns {boolean}
 */
export function canResubscribe(billing, { isPremium, canManage }) {
  if (isPremium || !canManage) return false;
  return billing?.status !== 'past_due' && billing?.status !== 'unpaid';
}

/**
 * The date the current period ends, written out for a US reader
 * ("June 19, 2027"), or null when there is none to show.
 *
 * @param {{ periodEnd?: string | null } | null | undefined} billing
 * @returns {string | null}
 */
export function membershipDate(billing) {
  const value = billing?.periodEnd;
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

/**
 * Where each row of the plans page's Premium card leads inside the app, keyed
 * by that row's `icon`. The card's own labels are reused, so the membership
 * card and the plans page can never describe Premium differently. A row whose
 * page is hidden (themes, while CUSTOM_LOOKS_ENABLED is off) has no path, so
 * the membership card leaves it out rather than link to a page that goes Home.
 * Web only (SettingsBilling.jsx). There is no `pick` path: Describe search is
 * on iPhone only, so the web card has no such row.
 * @type {Record<string, string>}
 */
export const MEMBERSHIP_FEATURE_PATHS = {
  lists: '/my-lists',
  // all=1 opens the full section. Without it Stage B Settings shows only the
  // import list there, and the calendar link is not on the page.
  calendar: '/settings?section=connections&all=1',
  // Follow actors and directors: the list of who is followed (Settings).
  ...(PERSON_ALERTS_ENABLED ? { people: '/settings/people' } : {}),
  ...(CUSTOM_LOOKS_ENABLED ? { customise: '/settings/themes' } : {}),
  // "Track everything together": the Library, where books and games sit on
  // the same shelves as movies and TV (libraryShelvesWithMedia). It was
  // '/my-lists?tab=media' until that tab went with the old Library.
  ...(MEDIA_CATALOG_ENABLED ? { track: '/my-lists' } : {}),
};
