// New smart list (Figma "Web / New smart list" and "Mobile / New smart
// list"; Stage B). Render only: SmartListStageBDialog.jsx owns the count and
// the save, so Storybook can draw every state.
//
// A name, then the rules one under another ("Media: Movies"). A row opens
// its choices in place; "Add a rule" offers the filters not set yet. Under
// them, how many titles match right now and the first few covers.
//
// What the rules mean and how one changes is @plot/core/smartLists.js; which
// rows there are is @plot/core/smartListStageB.js.
import { useId, useState } from 'react';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import {
  addableSmartListRules, isRemovableSmartListRule, removeSmartListRule, setSmartListRule, smartListGenres, smartListRuleChoices,
} from '@plot/core/smartLists.js';
import { smartListRuleLabel, smartListRuleRows } from '@plot/core/smartListStageB.js';
import { posterUrl } from '../../utils/images.js';
import DialogActions from '../DialogActions.jsx';
import Icon from '../Icon.jsx';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import './SmartListStageB.css';

const S = SMART_LIST_STAGE_B;

/**
 * @param {{
 *   name: string,
 *   onName: (name: string) => void,
 *   rules: import('@plot/core/smartLists.js').SmartListRules,
 *   onRules: (next: import('@plot/core/smartLists.js').SmartListRules) => void,
 *   catalog: import('@plot/core/smartListStageB.js').GenreCatalog,
 *   hasServices: boolean,
 *   count: number | null,
 *   counting: boolean,
 *   fromTmdb: boolean,
 *   posters: Array<{ id: string, title: string, posterPath: string | null }>,
 *   error?: string,
 *   busy?: boolean,
 *   onSubmit: () => void,
 *   onClose: () => void,
 *   art?: (path: string | null | undefined) => string | null,
 * }} props  `count` is null while counting, or when the count failed.
 */
export default function SmartListStageBDialogView({
  name, onName, rules, onRules, catalog, hasServices, count, counting, fromTmdb, posters, error = '', busy = false, onSubmit, onClose,
  art = (path) => (path ? posterUrl(path, 'w185') : null),
}) {
  const nameId = useId();
  // Which row's choices are showing, and a rule picked from "Add a rule" that has no value yet.
  const [open, setOpen] = useState(/** @type {string | null} */ (null));
  const [adding, setAdding] = useState(/** @type {import('@plot/core/smartLists.js').SmartListRuleKey | null} */ (null));
  const [addOpen, setAddOpen] = useState(false);
  const genres = smartListGenres(catalog, rules.mediaType);
  const set = smartListRuleRows(rules, { genres, hasServices });
  const rows = adding && !set.some(row => row.rule === adding) ? [...set, { rule: adding, label: smartListRuleLabel(adding, rules), value: '' }] : set;
  const addable = addableSmartListRules(rules, { hasServices }).filter(option => option.rule !== adding);

  const toggle = (rule) => {
    setAddOpen(false);
    setAdding(now => (now === rule && open !== rule ? now : null));
    setOpen(now => (now === rule ? null : rule));
  };
  const choose = (rule, value, multi) => {
    // A new media keeps only the genres it offers.
    const offeredGenreIds = rule === 'mediaType' ? smartListGenres(catalog, value).map(genre => genre.id) : undefined;
    onRules(setSmartListRule(rules, rule, value, { offeredGenreIds }));
    if (!multi) { setOpen(null); setAdding(null); }
  };
  const remove = (rule) => { onRules(removeSmartListRule(rules, rule)); setOpen(null); setAdding(null); };
  const add = (rule) => {
    setAddOpen(false);
    if (rule === 'onlyServices') { onRules(setSmartListRule(rules, rule, true)); return; }
    setAdding(rule);
    setOpen(rule);
  };

  return (
    <ResponsiveDialog
      title={SMART_LISTS.newSmartList}
      onClose={onClose}
      tall
      surfaceClassName="sl-dialog"
      footer={<DialogActions busy={busy} error={error} primary={{ label: busy ? S.creating : S.create, onClick: onSubmit, disabled: !name.trim() }} />}
    >
      <div className="sl-form">
        <div className="sl-field">
          <label htmlFor={nameId} className="sl-label">{S.name}</label>
          <input
            id={nameId} type="text" className="sl-input" value={name} disabled={busy} maxLength={80}
            onChange={event => onName(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') onSubmit(); }}
          />
        </div>

        <div className="sl-field">
          <h3 className="sl-section">{S.showMe}</h3>
          <ul className="sl-rules">
            {rows.map(row => {
              const { multi, choices } = smartListRuleChoices(row.rule, rules, { genres });
              const expanded = open === row.rule;
              return (
                <li key={row.rule} className="sl-rule">
                  <button type="button" className="sl-rule-btn" aria-expanded={expanded} onClick={() => toggle(row.rule)}>
                    <span className="sl-rule-label">{row.label}</span>
                    <span className="sl-rule-value">{row.value}</span>
                    <Icon name="chevronRight" size={18} className="sl-chevron" />
                  </button>
                  {expanded && (
                    <div className="sl-choices" role="group" aria-label={S.change(row.label)}>
                      {choices.map(choice => (
                        <button key={String(choice.value)} type="button" className={`sl-choice${choice.selected ? ' is-on' : ''}`} aria-pressed={choice.selected} onClick={() => choose(row.rule, choice.value, multi)}>
                          {choice.label}
                        </button>
                      ))}
                      {isRemovableSmartListRule(row.rule) && row.value && (
                        <button type="button" className="sl-choice sl-choice--remove" onClick={() => remove(row.rule)}>{S.removeRule}</button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {rules.source !== 'history' && (
              <li className="sl-rule sl-rule--switch">
                <span className="sl-rule-label">{S.hideWatched}</span>
                <button
                  type="button" role="switch" className="sl-switch" aria-checked={rules.hideWatched} aria-label={S.hideWatched}
                  onClick={() => onRules(setSmartListRule(rules, 'hideWatched', !rules.hideWatched))}
                />
              </li>
            )}
          </ul>
          {addable.length > 0 && (
            <div className="sl-add">
              <button type="button" className="sl-add-btn" aria-expanded={addOpen} onClick={() => { setOpen(null); setAdding(null); setAddOpen(now => !now); }}>
                <Icon name="plus" size={16} /><span>{S.addRule}</span>
              </button>
              {addOpen && (
                <div className="sl-choices" role="group" aria-label={S.addRule}>
                  {addable.map(option => <button key={option.rule} type="button" className="sl-choice" onClick={() => add(option.rule)}>{smartListRuleLabel(option.rule, rules)}</button>)}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="sl-preview" aria-live="polite">
          <p className="sl-count">
            <span className="sl-count-number">{count == null ? (counting ? S.counting : S.countFailed) : S.matchNow(count)}</span>
            {count != null && fromTmdb && <span className="sl-count-source">{S.countSource}</span>}
          </p>
          {posters.length > 0 && (
            <ul className={`sl-posters${counting ? ' is-stale' : ''}`}>
              {posters.map(poster => (
                <li key={poster.id} className="sl-poster">
                  {art(poster.posterPath) ? <img src={art(poster.posterPath)} alt={poster.title} loading="lazy" /> : <span className="sl-poster-title">{poster.title}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="sl-note">{S.note}</p>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
