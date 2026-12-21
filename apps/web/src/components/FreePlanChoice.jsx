import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { FREE_TYPE_QUESTION_DISMISSED, TYPE_GROUPS, freeTypeQuestionKey, shouldAskFreeType } from '@plot/core/freeType.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { VIEW_TITLES } from '@plot/core/navigation.js';
import { FREE_PLAN } from '../copy/freePlan.js';
import { COMMON } from '../copy/common.js';
import { PLANS_PAGE } from '../copy/plansPage.js';
import { premiumPlansPath } from '../utils/premiumExplore.js';
import { readStorage, writeStorage } from '../utils/storage.js';
import Chip from './Chip.jsx';
import './FreePlanChoice.css';

/* The question asked when the 14 days of everything are over: go Premium, or
   pick the one thing to keep tracking for free. Web-only rendering; when to
   ask, what each answer means and the save itself live in @plot/core
   (useFreePlan, freeType). Mobile's counterpart is
   apps/mobile/components/FreePlanChoice.tsx.

   The same dialog changes an earlier answer from Settings
   (FreePlanSetting.jsx, `change`), where it can be closed.

   The question can be put away (`onDismiss`): asked once the 14 days are over, until it is
   answered or put away on this device. Putting it away changes nothing, because with no
   answer movies and TV stay free (shouldAskFreeType). Its other ways out are the two answers
   and a quiet link to Settings (sign out, export, delete account), where it steps aside.
   /pricing is outside the app shell this is mounted in. */

/**
 * The dialog itself, given what it needs. Apart from the plan read so the
 * smoke test can draw it.
 * @param {object} props
 * @param {(type: string) => Promise<{ ok: boolean, freeType: string|null, alreadyChosen: boolean }>} props.onChoose
 * @param {string} [props.premiumPath]
 * @param {() => void} [props.onDismiss] Puts the question away; not for a change.
 * @param {{ current: string, onClose: () => void }} [props.change] Changing an
 *   earlier answer from Settings: the one kept now is not offered, there is
 *   no pitch, and it can be closed.
 */
export function FreePlanChoiceDialog({ onChoose, premiumPath, onDismiss, change = null }) {
  const [picked, setPicked] = useState(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const titleId = useId();
  const bodyId = useId();
  const pickId = useId();
  const cardRef = useRef(null);
  // Held in a ref so the effect below runs once, not on every render of the
  // row that passes a new `change` object each time.
  const closeRef = useRef(null);
  useEffect(() => { closeRef.current = saving ? null : (change?.onClose ?? onDismiss ?? null); });
  const closable = Boolean(change || onDismiss);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cardRef.current?.focus();
    // Keep the keyboard inside: there is nothing behind it to act on.
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && closable) { event.preventDefault(); closeRef.current?.(); return; }
      if (event.key !== 'Tab') return;
      const focusables = [...(cardRef.current?.querySelectorAll('a[href], button:not([disabled])') ?? [])];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const inside = cardRef.current.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first || document.activeElement === cardRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [closable]);

  const confirm = async () => {
    if (!picked || saving) return;
    setSaving(true);
    setProblem(null);
    const result = await onChoose(picked);
    // On success the plan is read again and the question goes away with it.
    if (result.ok) { change?.onClose(); return; }
    setProblem(!result.alreadyChosen || !result.freeType ? FREE_PLAN.choice.failed
      : change ? FREE_PLAN.settings.tooSoon
        : FREE_PLAN.choice.taken(FREE_PLAN.names[result.freeType]));
    setSaving(false);
  };

  return createPortal(
    <div className="free-plan-choice-overlay">
      <div
        ref={cardRef}
        className="free-plan-choice"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="free-plan-choice-title">{change ? FREE_PLAN.settings.changeTitle : FREE_PLAN.choice.title}</h2>
        <p id={bodyId} className="free-plan-choice-body">
          {change
            ? FREE_PLAN.settings.changeBody(FREE_PLAN.names[change.current])
            : `${FREE_PLAN.choice.body} ${FREE_PLAN.choice.kept}`}
        </p>
        {!change && <Link className="btn btn-primary btn-sm free-plan-choice-premium" to={premiumPath}>{PLANS_PAGE.goPremium.plain}</Link>}

        <h3 id={pickId} className={`free-plan-choice-heading${change ? ' free-plan-choice-heading--first' : ''}`}>{FREE_PLAN.choice.pickHeading}</h3>
        <div className="free-plan-choice-options" role="radiogroup" aria-labelledby={pickId}>
          {TYPE_GROUPS.filter(type => type !== change?.current).map(type => (
            <Chip
              key={type}
              role="radio"
              label={FREE_PLAN.names[type]}
              selected={picked === type}
              disabled={saving}
              onClick={() => { setPicked(type); setProblem(null); }}
            />
          ))}
        </div>
        <p className="free-plan-choice-note">{change ? FREE_PLAN.settings.changeAgain : `${FREE_PLAN.choice.changeLater} ${FREE_PLAN.choice.skipNote}`}</p>
        {problem && <p className="free-plan-choice-error" role="alert">{problem}</p>}
        <div className="free-plan-choice-actions">
          {change
            ? <button type="button" className="free-plan-choice-settings" disabled={saving} onClick={change.onClose}>{COMMON.cancel}</button>
            /* Sign out, export and delete account live there, and stay reachable. */
            : (
              <span className="free-plan-choice-links">
                <Link className="free-plan-choice-settings" to="/settings">{VIEW_TITLES.settings}</Link>
                {onDismiss && <button type="button" className="free-plan-choice-settings" disabled={saving} onClick={onDismiss}>{FREE_PLAN.choice.skip}</button>}
              </span>
            )}
          <button type="button" className="btn btn-secondary btn-sm" disabled={!picked || saving} onClick={confirm}>
            {saving ? FREE_PLAN.choice.saving : picked ? FREE_PLAN.choice.confirm(FREE_PLAN.names[picked]) : FREE_PLAN.choice.pickHeading}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * @param {object} props
 * @param {string|null|undefined} props.userId
 * @param {boolean|null} props.isPremium null while it is still being read.
 * @param {string|null} [props.currentView] The app view on screen.
 * @param {boolean} [props.onboarded] False until onboarding is finished: the
 *   question waits for it.
 */
export default function FreePlanChoice({ userId, isPremium, currentView = null, onboarded = true }) {
  const location = useLocation();
  const { plan, choose } = useFreePlan({ userId, isPremium, source: 'trial_end' });
  // Put away on this device: remembered, and held here so it goes at once.
  const key = userId ? freeTypeQuestionKey(userId) : null;
  const [putAway, setPutAway] = useState(null);
  const dismissed = Boolean(key) && (putAway === key || readStorage(key) === FREE_TYPE_QUESTION_DISMISSED);
  // Settings and the pages under it (settings/themes) stay usable.
  if (!shouldAskFreeType(plan, { isPremium: isPremium === true, dismissed }) || !onboarded || String(currentView || '').startsWith('settings')) return null;
  return (
    <FreePlanChoiceDialog
      onChoose={choose}
      onDismiss={() => { writeStorage(key, FREE_TYPE_QUESTION_DISMISSED); setPutAway(key); }}
      premiumPath={premiumPlansPath(`${location.pathname}${location.search}`)}
    />
  );
}
