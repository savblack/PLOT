// The Premium sheet as the 14 days of everything show it (Figma "Web / Trial /
// 8 See Premium, during the trial" and "9 Day 15, after Keep everything: add
// a card", with their phone frames; Stage B). Render only.
//
// Both frames are the paywall's own sheet (Figma "UpgradeSheet") with a
// different sentence under the title, so this draws with the paywall's
// classes (PaywallStageB.css) and reads its feature list, plans and prices.
// - `during`: Premium is already on and nothing is for sale yet. One button,
//   Got it.
// - `ended`: the two plans and the live PremiumPurchaseAction, so what the
//   button says and what it starts are exactly what the paywall's button does.
//
// Mobile: apps/mobile/components/UpgradeSheet.tsx (still the older layout).
import { useEffect, useId, useState } from 'react';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { TRIAL_STAGE_B } from '@plot/core/copy/trialStageB.js';
import { PAYWALL_PLANS, paywallOffer, paywallTerms } from '@plot/core/paywallStageB.js';
import Icon from '../Icon.jsx';
import PremiumPurchaseAction from '../PremiumPurchaseAction.jsx';
import SettingsStageBDialog from './SettingsStageBDialog.jsx';
import './PaywallStageB.css';
import './TrialStageB.css';

const P = SETTINGS_STAGE_B.paywall;
const T = TRIAL_STAGE_B.premium;
// How long the offer waits for the first billing read before showing anyway
// (the same wait as the paywall).
const HOLD_MS = 700;

function Head({ titleId, bodyId, body }) {
  return (
    <>
      <div className="pw-head">
        <Icon name="spark" filled size={28} className="pw-spark" />
        <h2 id={titleId} className="pw-title">{T.title}</h2>
        <p id={bodyId} className="pw-subtitle">{body}</p>
      </div>
      <ul className="pw-features" aria-label={P.featuresLabel}>
        {P.features.map(feature => (
          <li key={feature}><Icon name="spark" size={16} className="pw-spark" /><span>{feature}</span></li>
        ))}
      </ul>
    </>
  );
}

/** While the 14 days run: what Premium is, and that nothing is owed yet. @param {{ onClose: () => void }} props */
export function TrialStageBPremiumDuringView({ onClose }) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <SettingsStageBDialog variant="sheet" labelledBy={titleId} describedBy={bodyId} onClose={onClose} className="pw-sheet">
      <Head titleId={titleId} bodyId={bodyId} body={T.during.body} />
      <div className="pw-actions">
        <button type="button" className="tr-btn tr-btn--outline" onClick={onClose}>{T.during.gotIt}</button>
      </div>
      <p className="pw-terms">{T.during.note}</p>
    </SettingsStageBDialog>
  );
}

/**
 * Once the 14 days are over: the two plans and the purchase button.
 * @param {{
 *   premium: ReturnType<typeof import('../../hooks/usePremium.js').usePremium>,
 *   onClose: () => void,
 * }} props
 */
export default function TrialStageBPremiumView({ premium, onClose }) {
  const titleId = useId();
  const bodyId = useId();
  // Yearly first, as on the paywall and the plans page.
  const [plan, setPlan] = useState(/** @type {import('@plot/core/paywallStageB.js').PaywallPlan} */ ('yearly'));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (premium.billingReady !== false) return undefined;
    const timer = setTimeout(() => setWaited(true), HOLD_MS);
    return () => clearTimeout(timer);
  }, [premium.billingReady]);
  const offer = paywallOffer(premium, waited);
  const terms = paywallTerms(offer, plan);

  // Arrow keys move between the two plans, as in any radio group.
  const onPlanKey = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = plan === 'yearly' ? 'monthly' : 'yearly';
    setPlan(next);
    event.currentTarget.querySelector(`[data-plan="${next}"]`)?.focus();
  };

  return (
    <SettingsStageBDialog variant="sheet" labelledBy={titleId} describedBy={bodyId} onClose={onClose} busy={premium.busy} className="pw-sheet">
      <Head titleId={titleId} bodyId={bodyId} body={T.ended.body} />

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
          <PremiumPurchaseAction premium={premium} plan={plan} className="pw-cta" />
          <button type="button" className="pw-later" onClick={onClose} disabled={premium.busy}>{P.notNow}</button>
        </div>

        {terms && <p className="pw-terms">{terms}</p>}
      </div>
      {!offer.open && <p className="pw-terms" role="status">{PLANS_PAGE.checkoutClosedDetail}</p>}
      {premium.error && <p className="pw-error" role="alert">{premium.error}</p>}
    </SettingsStageBDialog>
  );
}
