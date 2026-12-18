// The Premium paywall: the billing behind PaywallStageBView.jsx. It takes the
// same props as the live UpgradeSheet and does the same three things with
// them, through the same code: reads billing with usePremium, reports the
// gate (premium_gate_hit / premium_gate_viewed), and starts checkout with
// premium.startCheckout. Nothing here talks to Stripe or the database itself.
import { useEffect } from 'react';
import { upgradeSheetContent, upgradeSheetGateFeature, upgradeSheetViewedFeature } from '@plot/core/upgradeSheet.js';
import { upgradeReasonAllowed } from '@plot/core/features.js';
import { EVENTS, track } from '../../lib/analytics.js';
import { useApp } from '../../hooks/useApp.js';
import { usePremium } from '../../hooks/usePremium.js';
import PaywallStageBView from './PaywallStageBView.jsx';

/**
 * @param {{
 *   reason: import('@plot/core/upgradeSheet.js').UpgradeReason,
 *   onClose: () => void,
 *   returnFocusRef?: { current: HTMLElement | null },
 *   family?: string,
 *   kept?: boolean,
 *   onAction?: (target: 'checkout' | 'plans', plan?: string) => void,
 * }} props  The live sheet's props. `family` and `kept` are accepted so a
 *   caller can pass the same ones; the new sheet has one message and does not
 *   show them.
 */
export default function PaywallStageB({ reason, onClose, returnFocusRef, onAction }) {
  // Tolerates a missing app context, as the live sheet does.
  const { profile } = useApp() ?? {};
  const premium = usePremium(profile);
  // The same two rules as the live sheet for when nothing opens: a hidden
  // feature, and a reason that was cut and has no copy.
  const shown = upgradeReasonAllowed(reason) && !!upgradeSheetContent(reason);

  useEffect(() => {
    // Nothing opened, so no gate was seen.
    if (!shown) return;
    const feature = upgradeSheetGateFeature(reason);
    if (feature) track(EVENTS.PREMIUM_GATE_HIT, { feature });
    const viewedFeature = upgradeSheetViewedFeature(reason);
    if (viewedFeature) track(EVENTS.PREMIUM_GATE_VIEWED, { feature: viewedFeature, surface: 'upgrade_sheet' });
  }, [reason, shown]);

  if (!shown) return null;
  return <PaywallStageBView premium={premium} onClose={onClose} returnFocusRef={returnFocusRef} onAction={onAction} />;
}
