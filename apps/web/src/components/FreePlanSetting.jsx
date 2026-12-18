import { useState } from 'react';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { planDate } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { FREE_PLAN } from '../copy/freePlan.js';
import { SettingsTextAction } from './SettingsPage.jsx';
import { FreePlanChoiceDialog } from './FreePlanChoice.jsx';

/* Settings › Billing, for a free account that has picked what it keeps: what
   that is, and Change. A change is allowed once every 30 days; before that
   the row says from when. Draws nothing for anyone else (Premium, still in
   the 14 days, not asked yet, or while books, games and anime are off). The rule
   and the save live in @plot/core (useFreePlan); mobile's row is
   FreePlanSettings in apps/mobile/app/(app)/settings.tsx. */

/**
 * The row itself, given what it shows. Apart from the plan read so the smoke
 * test can draw it.
 * @param {object} props
 * @param {string} props.freeType 'screen' | 'books' | 'games' | 'anime'
 * @param {boolean} props.canChange
 * @param {string|null} props.canChangeAt ISO
 * @param {(type: string) => Promise<{ ok: boolean, freeType: string|null, alreadyChosen: boolean }>} props.onChange
 */
export function FreePlanSettingRow({ freeType, canChange, canChangeAt, onChange }) {
  const [open, setOpen] = useState(false);
  const from = planDate(canChangeAt);
  return (
    <div className="settings-group">
      <div className="settings-row settings-preference-row">
        <div className="settings-preference-copy">
          <span className="settings-row-label">{FREE_PLAN.settings.label}</span>
          <span className="settings-selection">
            {FREE_PLAN.settings.keeps(FREE_PLAN.names[freeType])}
            {!canChange && from ? ` ${FREE_PLAN.settings.changeFrom(from)}` : ''}
          </span>
        </div>
        {canChange && (
          <SettingsTextAction onClick={() => setOpen(true)}>{FREE_PLAN.settings.change}</SettingsTextAction>
        )}
      </div>
      {open && <FreePlanChoiceDialog onChoose={onChange} change={{ current: freeType, onClose: () => setOpen(false) }} />}
    </div>
  );
}

/** @param {{ profile: { id?: string, is_premium?: boolean } | null | undefined }} props */
export default function FreePlanSetting({ profile }) {
  const { access, plan, choose } = useFreePlan({
    userId: profile?.id ?? null,
    isPremium: profile ? isPremiumProfile(profile) : null,
    source: 'settings',
  });
  if (!access.freeType || !plan) return null;
  return (
    <FreePlanSettingRow
      freeType={access.freeType}
      canChange={plan.canChange}
      canChangeAt={plan.canChangeAt}
      onChange={type => choose(type, { change: true })}
    />
  );
}
