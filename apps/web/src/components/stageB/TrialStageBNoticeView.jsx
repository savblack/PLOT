// The notes about the 14 days of everything (Figma "Web / Trial" 1 to 4 and 6,
// and their "Mobile /" frames; Stage B). Render only: TrialStageBNotice.jsx
// reads the plan.
//
// One card, two uses. On Home it says where the 14 days stand: a plain note on
// the first day, then a reminder with See Premium and Not now from four days
// out. It spans Home's column on the sage tint (Savannah, 23 Dec 2026). On a
// page whose controls are hidden it says the page is read-only, and stays the
// plain cream card: a locked page is not the good news sage stands for.
//
// Mobile: not built yet (the live question is apps/mobile/components/FreePlanChoice.tsx).
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TRIAL_STAGE_B } from '@plot/core/copy/trialStageB.js';
import { trialNoticeCanDismiss } from '@plot/core/trialStageB.js';
import Icon from '../Icon.jsx';
import './TrialStageB.css';

const N = TRIAL_STAGE_B.notice;
const R = TRIAL_STAGE_B.readOnly;

/**
 * @param {{
 *   stage: import('@plot/core/trialStageB.js').TrialNoticeStage,
 *   daysLeft?: number,
 *   onSeePremium: () => void,
 *   onDismiss: () => void,
 * }} props  `daysLeft` is read only for the `days` stage.
 */
export default function TrialStageBNoticeView({ stage, daysLeft = 0, onSeePremium, onDismiss }) {
  const text = stage === 'days' ? { title: N.days.title(daysLeft), body: N.days.body(daysLeft) } : N[stage];
  return (
    <section className="tr-notice tr-notice--trial" aria-label={N.label}>
      <h2 className="tr-notice-title"><Icon name="spark" filled size={18} /><span>{text.title}</span></h2>
      <p className="tr-notice-body">{text.body}</p>
      {trialNoticeCanDismiss(stage) && (
        <div className="tr-notice-actions">
          <button type="button" className="tr-btn tr-btn--primary" onClick={onSeePremium}>{N.seePremium}</button>
          <button type="button" className="tr-btn" onClick={onDismiss}>{N.notNow}</button>
        </div>
      )}
    </section>
  );
}

/**
 * @param {{ group?: 'screen', onSeePremium: () => void }} props  What is
 *   read-only. Stage B has movies, TV and anime, so that is `screen`.
 */
export function TrialStageBReadOnlyView({ group = 'screen', onSeePremium }) {
  const title = R.title(FREE_PLAN.names[group]);
  return (
    <section className="tr-notice" aria-label={title}>
      <h2 className="tr-notice-title"><span>{title}</span></h2>
      <p className="tr-notice-body">{R.body[group]}</p>
      <div className="tr-notice-actions">
        <button type="button" className="tr-btn tr-btn--primary" onClick={onSeePremium}>{R.seePremium}</button>
      </div>
    </section>
  );
}
