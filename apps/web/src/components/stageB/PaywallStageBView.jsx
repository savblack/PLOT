// The Premium paywall (Figma "UpgradeSheet", in "Web / Premium / Paywall" and
// "Mobile / Premium / Paywall"; Stage B). Render only: it is handed the
// billing state to show, the way the live UpgradeSheetView is, so Storybook
// can draw every state with a made-up one. PaywallStageB.jsx passes the real
// one.
//
// The button is the live PremiumPurchaseAction, so what it says (Start free
// trial, Upgrade to Premium, Join the waitlist) and what it starts are exactly
// what the live sheet's button does. The prices and the line under the button
// come from the same copy the live sheet reads.
//
// Mobile: apps/mobile/components/UpgradeSheet.tsx (still the older layout).
import { useEffect, useId, useState } from 'react';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { PAYWALL_PLANS, paywallOffer, paywallTerms } from '@plot/core/paywallStageB.js';
import Icon from '../Icon.jsx';
import PremiumPurchaseAction from '../PremiumPurchaseAction.jsx';
import SettingsStageBDialog from './SettingsStageBDialog.jsx';
import './PaywallStageB.css';

const P = SETTINGS_STAGE_B.paywall;
// How long the offer waits for the first billing read before showing anyway
// (the same wait as the live sheet).
const HOLD_MS = 700;

/**
 * @param {{
 *   premium: ReturnType<typeof import('../../hooks/usePremium.js').usePremium>,
 *   onClose: () => void,
 *   returnFocusRef?: { current: HTMLElement | null },
 *   onAction?: (target: 'checkout' | 'plans', plan?: string) => void,
 * }} props  onAction: told when the viewer presses the purchase button, before
 *   checkout starts (the trial prompt counts that as a click, not a dismissal).
 */
export default function PaywallStageBView({ premium, onClose, returnFocusRef, onAction }) {
  const titleId = useId();
  const subtitleId = useId();
  // Yearly first, as on the live sheet and the plans page.
  const [plan, setPlan] = useState(/** @type {import('@plot/core/paywallStageB.js').PaywallPlan} */ ('yearly'));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (premium.billingReady !== false) return undefined;
    const timer = setTimeout(() => setWaited(true), HOLD_MS);
    return () => clearTimeout(timer);
  }, [premium.billingReady]);
  const offer = paywallOffer(premium, waited);
  const terms = paywallTerms(offer, plan);
  const purchase = onAction
    ? { ...premium, startCheckout: (chosen) => { onAction('checkout', chosen); return premium.startCheckout(chosen); } }
    : premium;

  // Arrow keys move between the two plans, as in any radio group.
  const onPlanKey = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = plan === 'yearly' ? 'monthly' : 'yearly';
    setPlan(next);
    event.currentTarget.querySelector(`[data-plan="${next}"]`)?.focus();
  };

  return (
    <SettingsStageBDialog variant="sheet" labelledBy={titleId} describedBy={subtitleId} onClose={onClose} busy={premium.busy} returnFocusRef={returnFocusRef} className="pw-sheet">
      <div className="pw-head">
        <Icon name="spark" filled size={28} className="pw-spark" />
        <h2 id={titleId} className="pw-title">{P.title}</h2>
        <p id={subtitleId} className="pw-subtitle">{P.subtitle}</p>
      </div>

      <ul className="pw-features" aria-label={P.featuresLabel}>
        {P.features.map(feature => (
          <li key={feature}><Icon name="spark" size={16} className="pw-spark" /><span>{feature}</span></li>
        ))}
      </ul>

      <div className={`pw-offer${offer.pending ? ' is-pending' : ''}`} aria-busy={offer.pending || undefined}>
        {offer.open && (
          <div className="pw-plans" role="radiogroup" aria-label={P.planLabel} onKeyDown={onPlanKey}>
            {PAYWALL_PLANS.map(option => {
              const on = plan === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  data-plan={option.id}
                  className={`pw-plan${on ? ' is-on' : ''}`}
                  disabled={premium.busy}
                  onClick={() => setPlan(option.id)}
                >
                  <span className="pw-plan-name">{option.name}</span>
                  <span className="pw-plan-price">{option.price}</span>
                  <span className="pw-plan-mark" aria-hidden="true">{on && <Icon name="check" size={12} strokeWidth={2.5} />}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="pw-actions">
          <PremiumPurchaseAction premium={purchase} plan={plan} />
          <button type="button" className="btn btn-text" onClick={onClose} disabled={premium.busy}>{P.notNow}</button>
        </div>

        {/* Stripe Managed Payments charges in the buyer's local currency, as
            the Plans page says under its price (PLANS_PAGE.premium.localCurrency). */}
        {terms && <p className="pw-terms">{terms} <span>{PLANS_PAGE.premium.localCurrency}</span></p>}
      </div>
      {!offer.open && <p className="pw-terms" role="status">{PLANS_PAGE.checkoutClosedDetail}</p>}
      {premium.error && <p className="pw-error" role="alert">{premium.error}</p>}
    </SettingsStageBDialog>
  );
}
