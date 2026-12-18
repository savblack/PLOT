// The share sheet (Figma "Web / Share card" and "Mobile / Share card";
// Stage B). Pure rules for the sheet around a card: its title, the line under
// a card that is not unlocked yet, and what the Share button does on this
// device. The cards themselves (numbers, thresholds, captions, the order of
// the carousel) stay in shareCards.js, unchanged.

import { CARD_IDS } from './shareCards.js';
import { buildProfileShareUrl, SHARE_ORIGIN } from './sharing.js';
import { PUBLIC_PROFILES_ENABLED } from './features.js';

/**
 * Which title the sheet carries. The month card has its own ("Share your
 * month", the Figma frame); every other card uses the general one.
 * @param {{ id?: string } | null | undefined} card
 * @returns {'month' | 'card'}
 */
export function shareSheetTitle(card) {
  return card?.id === CARD_IDS.MONTH_WRAP ? 'month' : 'card';
}

/**
 * The sentence under a locked card: what is still needed to unlock it.
 * `copy` is SHARE_CARDS (the unlock* entries); the wording is the live sheet's.
 * @param {{ id: string, need: { have: number, needed: number }, monthName?: string }} card
 * @param {Record<string, any>} copy
 * @returns {string}
 */
export function shareUnlockLine(card, copy) {
  const { have, needed } = card.need;
  if (card.id === CARD_IDS.STREAK) return copy.unlockStreak(needed);
  if (card.id === CARD_IDS.TOP5_MOVIES || card.id === CARD_IDS.TOP5_TV) return copy.unlockTop5(have, needed);
  if (card.id === CARD_IDS.MONTH_WRAP) return copy.unlockMonth(have, needed, card.monthName);
  if (card.id === CARD_IDS.ACTIVITY) return copy.unlockActivity(have, needed);
  if (card.id === CARD_IDS.CROWD) return copy.unlockCrowd(have, needed);
  if (card.id === CARD_IDS.GENRES) return copy.unlockGenres(have, needed);
  if (card.id === CARD_IDS.PERSON) return copy.unlockPerson(have, needed);
  return copy.unlockTitles(have, needed);
}

/** @typedef {'native' | 'copy' | 'download'} ShareRoute */

/**
 * What Share does with the finished image, best first: hand it to the
 * device's own share sheet, else copy it for pasting, else save it.
 * @param {{ canShareFiles?: boolean, canCopyImages?: boolean }} device
 * @returns {ShareRoute[]}
 */
export function shareRoutes({ canShareFiles = false, canCopyImages = false } = {}) {
  /** @type {ShareRoute[]} */
  const routes = [];
  if (canShareFiles) routes.push('native');
  if (canCopyImages) routes.push('copy');
  routes.push('download');
  return routes;
}

/**
 * Move through the carousel without leaving it.
 * @param {number} index @param {number} step @param {number} count
 */
export function shareStep(index, step, count) {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, index + step));
}

/**
 * The link Copy link copies: the owner's profile, or Plot itself while public
 * profiles are switched off, so nobody is sent to a page that only leads Home.
 * The same rule the card captions follow (shareCaption in shareCards.js).
 * @param {{ username?: string | null } | null | undefined} profile
 * @param {boolean} [profilesOn]
 * @returns {string}
 */
export function shareSheetLink(profile, profilesOn = PUBLIC_PROFILES_ENABLED) {
  return (profilesOn && buildProfileShareUrl({ username: profile?.username || '' })) || SHARE_ORIGIN;
}
