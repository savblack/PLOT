// The question when the 14 days of everything are over: the wiring behind
// TrialStageBChoiceView.jsx. It takes the same props as the live
// FreePlanChoice and does the same things with them, through the same code:
// useFreePlan decides when to ask (shouldAskFreeType), `choose` saves the
// answer, and it steps aside on Settings and before onboarding is finished.
// Nothing here talks to the database or to Stripe itself.
//
// One difference in where "go Premium" leads: the live dialog links to the
// plans page; here Keep everything opens the Premium sheet in place (Figma
// "Trial / 9"), whose button is the live PremiumPurchaseAction on usePremium,
// as on the paywall. Not now comes back to the question.
import { useState } from 'react';
import { FREE_TYPE_QUESTION_DISMISSED, freeTypeQuestionKey, shouldAskFreeType } from '@plot/core/freeType.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { usePremium } from '../../hooks/usePremium.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import TrialStageBChoiceView from './TrialStageBChoiceView.jsx';
import TrialStageBPremiumView from './TrialStageBPremiumView.jsx';

/**
 * The Premium sheet for someone whose 14 days are over. Billing is read only
 * once this is on screen.
 * @param {{ onClose: () => void }} props
 */
export function TrialStageBKeep({ onClose }) {
  // Tolerates a missing app context, as the paywall does.
  const { profile } = useApp() ?? {};
  const premium = usePremium(profile);
  return <TrialStageBPremiumView premium={premium} onClose={onClose} />;
}

/**
 * @param {object} props
 * @param {string|null|undefined} props.userId
 * @param {boolean|null} props.isPremium null while it is still being read.
 * @param {string|null} [props.currentView] The app view on screen.
 * @param {boolean} [props.onboarded] False until onboarding is finished: the
 *   question waits for it.
 */
export default function TrialStageBChoice({ userId, isPremium, currentView = null, onboarded = true }) {
  const { plan, choose } = useFreePlan({ userId, isPremium, source: 'trial_end' });
  const [keeping, setKeeping] = useState(false);
  // Put away on this device: remembered, and held here so it goes at once.
  const key = userId ? freeTypeQuestionKey(userId) : null;
  const [putAway, setPutAway] = useState(/** @type {string | null} */ (null));
  const dismissed = Boolean(key) && (putAway === key || readStorage(key) === FREE_TYPE_QUESTION_DISMISSED);
  // Settings and the pages under it (settings/themes) stay usable.
  if (!shouldAskFreeType(plan, { isPremium: isPremium === true, dismissed }) || !onboarded || String(currentView || '').startsWith('settings')) return null;
  if (keeping) return <TrialStageBKeep onClose={() => setKeeping(false)} />;
  return (
    <TrialStageBChoiceView
      onChoose={choose}
      onKeepEverything={() => setKeeping(true)}
      onDismiss={() => { writeStorage(key, FREE_TYPE_QUESTION_DISMISSED); setPutAway(key); }}
    />
  );
}
