/**
 * Content for the in-app Premium upgrade sheet, shared by web and mobile.
 * Each reason is a Free limit someone just hit; the sheet names the Premium
 * feature that lifts it. `also` is a few other Premium rows, which the mobile
 * sheet lists and the web sheet no longer does.
 */
import { PLANS_PAGE } from './copy/plansPage.js';
import { FREE_CUSTOM_LIST_CAP } from './premium.js';

/**
 * 'alerts' came back on 23 Dec 2026 with PERSON_ALERTS_ENABLED. 'seasonAlerts' and 'autoImport' were cut on 2 Dec 2026 ('themes',
 * 'pins' and 'artwork' came back on 21 Dec 2026 with CUSTOM_LOOKS_ENABLED). They stay in this type only so the callers that still
 * pass them keep compiling until they are removed. They have no copy, so
 * upgradeSheetContent returns null for them and no sheet opens.
 *
 * @typedef {'lists' | 'themes' | 'pins' | 'smartLists' | 'allMedia' | 'alerts' | 'seasonAlerts'
 *   | 'artwork' | 'calendarFeed' | 'autoImport' | 'simklAutoSync'
 *   | 'trialAfterOnboarding' | 'trialAfterTraktImport' | 'trialAfterValue'} UpgradeReason
 */

/**
 * @typedef {object} UpgradeSheetContent
 * @property {string} context  what just happened, e.g. "You've used all 5 free lists"
 * @property {number} meter    how many filled segments the limit meter shows (0: no meter)
 * @property {string} title
 * @property {string} body
 * @property {Array<{icon: string, label: string, note?: string}>} also
 * @property {string | null} kept  for 'smartLists' after a Free viewer pressed
 *   Create: "Your rules are kept. Upgrade and the list is ready." (B5)
 * @property {{ family: string, line: string } | null} preview  always null since
 *   the themes sheet was cut. Kept so the web and mobile sheets, which still
 *   read it, need no change.
 */

/**
 * @param {UpgradeReason} reason
 * @param {{ family?: string, kept?: boolean }} [options]  family: unused since the themes sheet was cut;
 *   kept: the viewer's smart list rules were kept for after upgrading
 * @returns {UpgradeSheetContent | null} null for an unknown reason, or one whose feature was cut
 */
export function upgradeSheetContent(reason, { kept = false } = {}) {
  const copy = PLANS_PAGE.upgradeSheet.reasons[reason];
  if (!copy) return null;
  const cap = reason === 'lists' ? FREE_CUSTOM_LIST_CAP : 0;
  return {
    context: copy.context(cap),
    meter: cap,
    title: copy.title,
    body: copy.body,
    kept: kept && copy.kept ? copy.kept : null,
    also: copy.also
      .map(icon => PLANS_PAGE.premiumCard.find(row => row.icon === icon))
      .filter(Boolean),
    preview: null,
  };
}

// Only reasons that still have sheet copy. A cut reason opens no sheet, so it
// must not report a gate that nobody saw.
const UNTRACKED_GATE_FEATURES = {
  calendarFeed: 'calendar_feed',
  // The Premium lock on a For You or Home pick the free plan does not keep.
  allMedia: 'all_media',
  // Follow on a person's page (useFollowPerson opens the sheet, emits nothing itself).
  alerts: 'people_alerts',
  // Upgrade beside Simkl's automatic sync in Settings.
  simklAutoSync: 'simkl_auto_sync',
};

/**
 * The `premium_gate_hit` feature slug for sheet reasons whose callers do not
 * already emit `premium_gate_hit` (`lists` and `smartLists` emit at their
 * action site).
 *
 * @param {UpgradeReason} reason
 * @returns {string | null}
 */
export function upgradeSheetGateFeature(reason) {
  return UNTRACKED_GATE_FEATURES[reason] ?? null;
}

/** @type {Set<(feature: string) => void>} */
const gateHitListeners = new Set();

/**
 * Subscribe to `premium_gate_hit` events from UpgradeSheet (wired in
 * configureCore.ts so mobile UpgradeSheet stays free of posthog-react-native
 * in Storybook).
 *
 * @param {(feature: string) => void} fn
 * @returns {() => void}
 */
export function onUpgradeSheetGateHit(fn) {
  gateHitListeners.add(fn);
  return () => { gateHitListeners.delete(fn); };
}

/**
 * Emit `premium_gate_hit` for sheet reasons whose callers do not already emit
 * at their action site (`lists`, `smartLists`).
 *
 * @param {UpgradeReason} reason
 */
export function reportUpgradeSheetGateHit(reason) {
  const feature = upgradeSheetGateFeature(reason);
  if (!feature) return;
  for (const fn of gateHitListeners) {
    try { fn(feature); } catch { /* analytics must never break the sheet */ }
  }
}

// ── premium_gate_viewed ─────────────────────────────────────────────────────
// Same listener pattern as gate-hit above. The "viewed" event fires when the
// gate is SHOWN, not when it is tapped. For the upgrade sheet this covers every
// reason (tracked and untracked alike), because viewing the sheet means viewing
// the gate. For direct-fire sites (custom_lists, smart_lists, etc.) the caller
// reports both events itself.

/**
 * Map every sheet reason to its feature slug for the viewed event. Unlike
 * UNTRACKED_GATE_FEATURES this includes every reason that shows a gate,
 * because a viewed event always fires when the sheet opens.
 * @type {Record<string, string>}
 */
const ALL_GATE_FEATURES = {
  ...UNTRACKED_GATE_FEATURES,
  lists: 'custom_lists',
  smartLists: 'smart_lists',
};

/**
 * The `premium_gate_viewed` feature slug for a sheet reason. Returns the slug
 * for every reason that represents a gate being shown.
 *
 * @param {UpgradeReason} reason
 * @returns {string | null}
 */
export function upgradeSheetViewedFeature(reason) {
  return ALL_GATE_FEATURES[reason] ?? null;
}

/** @type {Set<(feature: string, surface: string) => void>} */
const gateViewedListeners = new Set();

/**
 * Subscribe to `premium_gate_viewed` events from UpgradeSheet.
 *
 * @param {(feature: string, surface: string) => void} fn
 * @returns {() => void}
 */
export function onUpgradeSheetGateViewed(fn) {
  gateViewedListeners.add(fn);
  return () => { gateViewedListeners.delete(fn); };
}

/**
 * Emit `premium_gate_viewed` when the upgrade sheet is shown.
 *
 * @param {UpgradeReason} reason
 */
export function reportUpgradeSheetGateViewed(reason) {
  const feature = upgradeSheetViewedFeature(reason);
  if (!feature) return;
  for (const fn of gateViewedListeners) {
    try { fn(feature, 'upgrade_sheet'); } catch { /* analytics must never break the sheet */ }
  }
}
