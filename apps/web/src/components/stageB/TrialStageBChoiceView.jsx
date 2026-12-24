// The question when the 14 days of everything are over (Figma "Web / Trial /
// 5 Day 15, choose what stays free" and its phone frame; Stage B): keep
// everything with Premium, or pick the one thing that stays free. Render
// only, so Storybook can draw every state; TrialStageBChoice.jsx hands it the
// live save.
//
// It asks exactly what the live FreePlanChoiceDialog asks, with the same
// answers: `onChoose` is useFreePlan's `choose`, the rows are the ones the
// rule allows (trialChoiceOptions), and nothing is picked until the person
// picks it. As the question it can be put away (`onDismiss`): with no answer,
// movies and TV stay free: "Not now" is a text button at the end of the
// button row. The quiet Settings link stays in the small print, because sign out,
// export and delete account live there. With `change` it is the dialog Settings opens to change an earlier
// answer, which can be closed.
//
// Mobile: apps/mobile/components/FreePlanChoice.tsx (still the older layout).
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TRIAL_STAGE_B } from '@plot/core/copy/trialStageB.js';
import { VIEW_TITLES } from '@plot/core/navigation.js';
import { trialChoiceOptions, trialChoiceProblem } from '@plot/core/trialStageB.js';
import Icon from '../Icon.jsx';
import SettingsStageBDialog from './SettingsStageBDialog.jsx';
import './TrialStageB.css';

const Q = TRIAL_STAGE_B.choice;
const C = TRIAL_STAGE_B.change;
const stay = () => {};

/**
 * @param {{
 *   onChoose: (type: string) => Promise<{ ok: boolean, freeType: string | null, alreadyChosen: boolean }>,
 *   onKeepEverything?: () => void,
 *   onDismiss?: () => void,
 *   counts?: Partial<Record<import('@plot/core/freeType.js').TypeGroup, number>> | null,
 *   change?: { current: string, onClose: () => void } | null,
 * }} props  `counts`: how many titles each row holds, shown at the end of the
 *   row when given. `change`: changing an earlier answer from Settings.
 */
export default function TrialStageBChoiceView({ onChoose, onKeepEverything, onDismiss, counts = null, change = null }) {
  const [picked, setPicked] = useState(/** @type {string | null} */ (null));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(/** @type {string | null} */ (null));
  const titleId = useId();
  const bodyId = useId();
  const options = trialChoiceOptions(change?.current ?? null);

  const confirm = async () => {
    if (!picked || saving) return;
    setSaving(true);
    setProblem(null);
    const result = await onChoose(picked);
    // On success the plan is read again and the question goes away with it.
    if (result.ok) { change?.onClose(); return; }
    const why = trialChoiceProblem(result, { change: Boolean(change) });
    setProblem(why === 'tooSoon' ? C.tooSoon : why === 'taken' ? Q.taken(FREE_PLAN.names[result.freeType]) : Q.failed);
    setSaving(false);
  };

  // Arrow keys move between the rows, as in any radio group.
  const onKey = (event) => {
    const step = ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 0;
    if (!step || saving) return;
    event.preventDefault();
    const at = Math.max(0, options.indexOf(picked));
    const next = options[(at + (picked ? step : 0) + options.length) % options.length];
    setPicked(next);
    setProblem(null);
    event.currentTarget.querySelector(`[data-option="${next}"]`)?.focus();
  };

  return (
    <SettingsStageBDialog variant="sheet" labelledBy={titleId} describedBy={bodyId} onClose={change ? change.onClose : onDismiss ?? stay} busy={saving} className="tr-choice">
      <h2 id={titleId} className="tr-choice-title">{change ? C.title : Q.title}</h2>
      <p id={bodyId} className="tr-choice-body">{change ? C.body(FREE_PLAN.names[change.current]) : Q.body}</p>

      <div className="tr-options" role="radiogroup" aria-label={Q.optionsLabel} onKeyDown={onKey}>
        {options.map((type, index) => {
          const on = picked === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (!picked && index === 0) ? 0 : -1}
              data-option={type}
              className={`tr-option${on ? ' is-on' : ''}`}
              disabled={saving}
              onClick={() => { setPicked(type); setProblem(null); }}
            >
              <span className="tr-option-mark" aria-hidden="true">{on && <Icon name="check" size={12} strokeWidth={2.5} />}</span>
              <span className="tr-option-name">{FREE_PLAN.names[type]}</span>
              {counts && <span className="tr-option-count">{Q.count(counts[type] ?? 0)}</span>}
            </button>
          );
        })}
      </div>

      {problem && <p className="tr-error" role="alert">{problem}</p>}

      {change ? (
        <div className="tr-actions">
          <button type="button" className="btn btn-primary" disabled={!picked || saving} onClick={confirm}>
            {saving ? Q.saving : picked ? C.confirm(FREE_PLAN.names[picked]) : C.pick}
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={change.onClose}>{C.cancel}</button>
        </div>
      ) : (
        <div className="tr-actions">
          <button type="button" className="btn btn-primary" disabled={saving} onClick={onKeepEverything}>{Q.keepEverything}</button>
          <button type="button" className="btn btn-secondary" disabled={!picked || saving} onClick={confirm}>{saving ? Q.saving : Q.stayFree}</button>
          {onDismiss && <button type="button" className="btn btn-text" disabled={saving} onClick={onDismiss}>{Q.skip}</button>}
        </div>
      )}

      <p className="tr-terms">
        <span>{change ? C.note : picked ? `${Q.footnote} ${Q.keeps(FREE_PLAN.names[picked])}` : onDismiss ? `${Q.footnote} ${Q.skipNote}` : Q.footnote}</span>
        {/* Sign out, export and delete account live there, and stay reachable. */}
        {!change && <>{' '}<Link className="tr-settings" to="/settings">{VIEW_TITLES.settings}</Link></>}
      </p>
    </SettingsStageBDialog>
  );
}
