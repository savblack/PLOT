// Settings (Figma "Web / Settings" and "Mobile / Settings"; Stage B). Render
// only: SettingsStageB.jsx owns the account, the saves and where a row leads,
// so Storybook can draw every state with a made-up account.
// Shown at /settings while STAGE_B_ENABLED is on.
//
// Desktop: the sections down the left, and one section's cards beside them.
// A phone: every card in one list, and a tap opens one screen at a time with
// a way back. Which cards and rows there are is decided in
// @plot/core/settingsStageB.js.
//
// The frames draw Account and Your data. The other sections, and the editors
// behind Email, Region and Appearance, are the live Settings sections, handed
// in as `live` and shown inside this page.
//
// Mobile: apps/mobile/app/(app)/settings.tsx (still the live layout).
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { SETTINGS_STAGE_B_SECTIONS, settingsStageBForWidth, settingsStageBMode, settingsStageBPhoneTitle } from '@plot/core/settingsStageB.js';
import { useWide } from '../../hooks/useWide.js';
import Avatar from '../Avatar.jsx';
import Icon from '../Icon.jsx';
import { SettingsSwitch } from '../SettingsPage.jsx';
import './SettingsStageB.css';

const C = SETTINGS_STAGE_B;

function Row({ row, onRow, onToggle }) {
  if (row.kind === 'switch') {
    return (
      <div className="st-row st-row--switch">
        <span className="st-row-label">{row.label}</span>
        <SettingsSwitch label={row.label} checked={!!row.checked} disabled={!!row.disabled} onChange={() => onToggle(row.id)} saves />
      </div>
    );
  }
  if (row.kind === 'text') {
    return (
      <div className="st-row st-row--text">
        <span className="st-row-main">
          <span className="st-row-label">{row.label}</span>
          {row.note && <span className="st-row-note">{row.note}</span>}
        </span>
        <span className="st-row-value">{row.value}</span>
      </div>
    );
  }
  return (
    <button type="button" className={`st-row st-row--tap${row.kind === 'danger' ? ' st-row--danger' : ''}`} onClick={() => onRow(row.id)} disabled={!!row.disabled}>
      {row.note ? (
        <span className="st-row-main">
          <span className="st-row-label">{row.label}</span>
          <span className="st-row-note">{row.note}</span>
        </span>
      ) : <span className="st-row-label">{row.label}</span>}
      {row.value && <span className="st-row-value">{row.value}</span>}
      <Icon name="chevronRight" size={18} className="st-chevron" />
    </button>
  );
}

function Group({ group, onRow, onToggle }) {
  const titleId = `st-group-${group.id}`;
  return (
    <section className={`st-group${group.danger ? ' st-group--danger' : ''}`} aria-labelledby={titleId}>
      <h2 id={titleId} className="st-group-title">{group.title}</h2>
      <div className="st-card">
        {group.rows.map(row => <Row key={row.id} row={row} onRow={onRow} onToggle={onToggle} />)}
      </div>
    </section>
  );
}

/**
 * @param {{
 *   section: import('@plot/core/settingsStageB.js').SettingsSectionId,
 *   all?: boolean,
 *   groups: import('@plot/core/settingsStageB.js').SettingsStageBGroup[],
 *   dataGroups?: import('@plot/core/settingsStageB.js').SettingsStageBGroup[],
 *   account: { name: string, line: string, avatarUrl?: string | null },
 *   onSection: (id: import('@plot/core/settingsStageB.js').SettingsSectionId) => void,
 *   onBack: () => void,
 *   onRow: (rowId: string) => void,
 *   onToggle: (rowId: string) => void,
 *   onSummary: () => void,
 *   imports?: import('react').ReactNode,
 *   live?: import('react').ReactNode,
 *   error?: string | null,
 *   wide?: boolean,
 * }} props
 *   all: the section as Settings has it today, in full.
 *   groups: the cards on the first screen; dataGroups: the ones under the import list.
 *   imports: Import your history (ImportsStageB). live: the live Settings section.
 *   wide: desktop layout. Read from the window when not given.
 */
export default function SettingsStageBView({ section, all = false, groups, dataGroups = [], account, onSection, onBack, onRow, onToggle, onSummary, imports = null, live = null, error = null, wide }) {
  const windowWide = useWide();
  const desktop = wide ?? windowWide;
  const width = desktop ? 'desktop' : 'phone';
  const mode = settingsStageBMode({ section, all });
  return (
    <div className={`st-page st-page--${mode}${desktop ? ' st-page--wide' : ''}`}>
      <div className="st-head">
        {!desktop && (
          <button type="button" className="st-back" onClick={onBack} aria-label={C.back}>
            <Icon name="chevronRight" size={20} className="st-flip" />
          </button>
        )}
        <h1 className="st-heading">{desktop ? C.title : settingsStageBPhoneTitle({ section, all })}</h1>
      </div>
      <div className="st-body">
        {desktop && (
          <nav className="st-sections" aria-label={C.navigation}>
            {SETTINGS_STAGE_B_SECTIONS.map(item => (
              <button key={item.id} type="button" className="st-section" aria-current={item.id === section ? 'page' : undefined} onClick={() => onSection(item.id)}>
                {item.label}
              </button>
            ))}
          </nav>
        )}
        <div className="st-panel">
          {error && <p className="st-error" role="alert">{error}</p>}
          {mode === 'home' && (
            <>
              {!desktop && (
                <button type="button" className="st-summary" onClick={onSummary} aria-label={C.openAccount}>
                  <Avatar src={account.avatarUrl} name={account.name} size={40} tone="raised" />
                  <span className="st-summary-text">
                    <span className="st-summary-name">{account.name}</span>
                    {account.line && <span className="st-summary-line">{account.line}</span>}
                  </span>
                  <Icon name="chevronRight" size={18} className="st-chevron" />
                </button>
              )}
              {settingsStageBForWidth(groups, width).map(group => <Group key={group.id} group={group} onRow={onRow} onToggle={onToggle} />)}
            </>
          )}
          {mode === 'imports' && (
            <>
              {imports}
              {settingsStageBForWidth(dataGroups, width).map(group => <Group key={group.id} group={group} onRow={onRow} onToggle={onToggle} />)}
            </>
          )}
          {mode === 'live' && <div className="st-live">{live}</div>}
        </div>
      </div>
    </div>
  );
}
