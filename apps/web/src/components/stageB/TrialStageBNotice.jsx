// The notes about the 14 days of everything: the wiring behind
// TrialStageBNoticeView.jsx. Both read what the app already knows and save
// nothing to the account.
//
// - TrialStageBNotice (Home): where the 14 days stand, from the plan
//   useFreePlan already reads for the app (FreePlan.trialEndsAt). Not now is
//   remembered on this device only, one reminder at a time. See Premium opens
//   the sheet that says Premium is on and nothing is owed yet.
// - TrialStageBReadOnly (Library): shown when the app says movies and TV are
//   read-only (useApp().screenReadOnly, the flag the page already hides its
//   controls on). See Premium opens the Premium sheet with the plans.
//
// Both are idle while MEDIA_CATALOG_ENABLED is off, as useFreePlan is: there
// is no plan to read, so neither draws anything.
import { useState } from 'react';
import { isPremiumProfile } from '@plot/core/premium.js';
import { TRIAL_NOTICE_DISMISSED, trialDaysLeft, trialNoticeCanDismiss, trialNoticeDismissKey, trialNoticeStage } from '@plot/core/trialStageB.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { TrialStageBKeep } from './TrialStageBChoice.jsx';
import TrialStageBNoticeView, { TrialStageBReadOnlyView } from './TrialStageBNoticeView.jsx';
import { TrialStageBPremiumDuringView } from './TrialStageBPremiumView.jsx';

export default function TrialStageBNotice() {
  const { user, profile } = useApp();
  // The same arguments as the app's own read (App.jsx), so this shares it.
  const isPremium = profile ? isPremiumProfile(profile) : null;
  const { plan } = useFreePlan({ userId: user?.id, isPremium });
  // The time this page opened. The plan is read again when the days run out
  // (useFreePlan), so a stale "today" cannot outlive them.
  const [now] = useState(() => Date.now());
  const [putAway, setPutAway] = useState(/** @type {string | null} */ (null));
  const [open, setOpen] = useState(false);

  const stage = trialNoticeStage(plan, { isPremium: isPremium === true, now });
  if (!stage || !user?.id) return null;
  const key = trialNoticeDismissKey(user.id, stage);
  const hidden = trialNoticeCanDismiss(stage) && (putAway === key || readStorage(key) === TRIAL_NOTICE_DISMISSED);
  if (hidden) return null;
  return (
    <>
      <TrialStageBNoticeView
        stage={stage}
        daysLeft={trialDaysLeft(plan?.trialEndsAt, now) ?? 0}
        onSeePremium={() => setOpen(true)}
        onDismiss={() => { writeStorage(key, TRIAL_NOTICE_DISMISSED); setPutAway(key); }}
      />
      {open && <TrialStageBPremiumDuringView onClose={() => setOpen(false)} />}
    </>
  );
}

export function TrialStageBReadOnly() {
  const { screenReadOnly } = useApp();
  const [open, setOpen] = useState(false);
  if (!screenReadOnly) return null;
  return (
    <>
      <TrialStageBReadOnlyView group="screen" onSeePremium={() => setOpen(true)} />
      {open && <TrialStageBKeep onClose={() => setOpen(false)} />}
    </>
  );
}
