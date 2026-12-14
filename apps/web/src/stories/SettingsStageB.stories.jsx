import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, userEvent, within } from 'storybook/test';
import SettingsStageBView from '../components/stageB/SettingsStageBView.jsx';
import ImportsStageBView from '../components/stageB/ImportsStageBView.jsx';
import SettingsPage from '../components/SettingsPage.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { settingsStageBDataGroups, settingsStageBGroups, settingsStageBSummary } from '@plot/core/settingsStageB.js';
import { importsStageBRows } from '@plot/core/importsStageB.js';
import { availableImportSources } from '@plot/core/onboardingSetup.js';
import { figma } from './figma.js';

// Settings (behind STAGE_B_ENABLED, so these stories are the way to see it
// while the switch is off). A made-up account; nothing is saved. A press on a
// row only records which row it was, which is all the page itself does: the
// saves belong to SettingsStageB.jsx.
const C = SETTINGS_STAGE_B;
const person = { name: 'Sam', email: 'you@example.com' };
const everyRow = { track: { name: 'Movies and TV', canChange: true }, canManage: true };

function Preview({ wide, start = 'account', startAll = false, extra = {}, isPremium = true, error = null }) {
  const [at, setAt] = useState({ section: start, all: startAll });
  const [emailOn, setEmailOn] = useState(true);
  const [log, setLog] = useState('');
  const groups = settingsStageBGroups({
    email: person.email, region: 'US', themeMode: 'light',
    ...extra,
    alertEmail: extra.alertEmail ? { on: emailOn } : null,
  });
  return (
    <MemoryRouter>
      <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
        <SettingsStageBView
          wide={wide}
          section={at.section}
          all={at.all}
          groups={groups}
          dataGroups={settingsStageBDataGroups()}
          account={settingsStageBSummary({ ...person, isPremium })}
          onSection={(section) => setAt({ section, all: false })}
          onBack={() => { setLog('back'); setAt({ section: 'account', all: false }); }}
          onRow={(id) => {
            setLog(`row ${id}`);
            if (id === 'importFrom') setAt({ section: 'connections', all: false });
          }}
          onToggle={(id) => { setLog(`toggle ${id}`); setEmailOn(on => !on); }}
          onSummary={() => setLog('summary')}
          imports={(
            <ImportsStageBView rows={importsStageBRows({ sources: availableImportSources({}) })} onImport={(id) => setLog(`import ${id}`)} onFinish={() => {}} />
          )}
          live={(
            // The live page's own shell, with stand-in rows: this page hides
            // its menu, account card, heading and sign out.
            <SettingsPage section={at.section} onSection={() => {}} onSignOut={() => {}} account={{ name: person.name, isPremium }}>
              <div className="settings-group">
                <div className="settings-group-title">Stand-in group</div>
                <div className="settings-row"><span className="settings-row-label">Stand-in row</span></div>
              </div>
            </SettingsPage>
          )}
          error={error}
        />
        <p data-testid="log" style={{ position: 'absolute', left: -9999 }}>{log}</p>
      </div>
    </MemoryRouter>
  );
}

export default {
  title: 'Settings/Settings (Stage B)',
  component: SettingsStageBView,
  parameters: { ...figma('SettingsStageB'), layout: 'fullscreen' },
};

// Follows the window: the desktop frame at 1024px and up, the phone frame under it.
export const Account = { render: () => <Preview extra={{ canManage: true }} /> };
// Every row an account can have: What you track, the email switch, Manage subscription.
export const EveryRow = { render: () => <Preview extra={{ ...everyRow, alertEmail: true }} /> };
export const YourData = { render: () => <Preview start="connections" /> };
export const LiveSection = { render: () => <Preview start="privacy" /> };
export const WithAnError = { render: () => <Preview error="We couldn’t open billing. Try again in a moment." /> };

/* ── Interaction tests ── */
export const DesktopSectionsAndRows = {
  tags: ['interaction-test'],
  render: () => <Preview wide extra={{ ...everyRow, alertEmail: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: C.title })).toBeInTheDocument();
    const nav = within(canvas.getByRole('navigation', { name: C.navigation }));
    await expect(nav.getAllByRole('button').map(button => button.textContent)).toEqual(['Account', 'Preferences', 'Your data', 'Plot Premium', 'Privacy', 'Help']);
    await expect(nav.getByRole('button', { name: 'Account' })).toHaveAttribute('aria-current', 'page');
    // "Web / Settings": Account, Preferences and Danger zone. The phone-only cards are not drawn.
    await expect(canvas.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([C.groups.account, C.groups.preferences, C.groups.more, C.groups.danger]);
    const account = within(canvas.getByRole('region', { name: C.groups.account }));
    await expect(account.getAllByRole('button').map(button => button.textContent)).toEqual(['Emailyou@example.com', 'RegionUnited States', 'AppearanceLight']);
    await expect(canvas.queryByRole('button', { name: C.openAccount })).toBeNull();
    await expect(canvas.queryByRole('button', { name: C.back })).toBeNull();
    await userEvent.click(account.getByRole('button', { name: /^Region/ }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('row region');
    await userEvent.click(canvas.getByRole('button', { name: C.rows.deleteAccount }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('row deleteAccount');
    // Your data: the import list, then Export.
    await userEvent.click(nav.getByRole('button', { name: 'Your data' }));
    await expect(nav.getByRole('button', { name: 'Your data' })).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('heading', { name: C.imports.title })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: C.rows.exportData }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('row exportData');
  },
};

export const PhoneIsOneList = {
  tags: ['interaction-test'],
  render: () => <Preview wide={false} extra={{ canManage: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // "Mobile / Settings": every card in one list, and no section menu.
    await expect(canvas.queryByRole('navigation', { name: C.navigation })).toBeNull();
    await expect(canvas.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      C.groups.account, C.groups.preferences, C.groups.data, C.groups.premium, C.groups.more, C.groups.danger,
    ]);
    const summary = canvas.getByRole('button', { name: C.openAccount });
    await expect(summary).toHaveTextContent('Sam');
    await expect(summary).toHaveTextContent('you@example.com · Premium');
    await userEvent.click(summary);
    await expect(canvas.getByTestId('log')).toHaveTextContent('summary');
    await userEvent.click(canvas.getByRole('button', { name: C.rows.manage }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('row manage');
    // Import from another app opens its own screen, with a way back.
    await userEvent.click(canvas.getByRole('button', { name: C.rows.importFrom }));
    await expect(canvas.getByRole('heading', { level: 1, name: C.imports.title })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: C.openAccount })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: C.back }));
    await expect(canvas.getByRole('heading', { level: 1, name: C.title })).toBeInTheDocument();
  },
};

export const TheSwitchFlipsAndSaysSaved = {
  tags: ['interaction-test'],
  render: () => <Preview wide extra={{ alertEmail: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('switch', { name: C.rows.alertEmail });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(canvas.getByTestId('log')).toHaveTextContent('toggle alertEmail');
  },
};

export const DeleteIsRedAndRowsWithNothingBehindThemAreLeftOut = {
  tags: ['interaction-test'],
  render: () => <Preview wide={false} isPremium={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(C.rows.track)).toBeNull();
    await expect(canvas.queryByRole('switch')).toBeNull();
    await expect(canvas.queryByRole('button', { name: C.rows.manage })).toBeNull();
    // A free account: the summary names no plan.
    await expect(canvas.getByRole('button', { name: C.openAccount })).not.toHaveTextContent('Premium');
    const probe = document.createElement('span');
    probe.style.color = 'var(--danger)';
    canvasElement.appendChild(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();
    await expect(getComputedStyle(canvas.getByRole('heading', { name: C.groups.danger })).color).toBe(danger);
    await expect(getComputedStyle(canvas.getByText(C.rows.deleteAccount)).color).toBe(danger);
  },
};

export const TheLiveSectionKeepsOnlyItsRows = {
  tags: ['interaction-test'],
  render: () => <Preview wide start="privacy" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Stand-in row')).toBeVisible();
    // The live page's own menu, heading and sign out are hidden: this page has its own.
    for (const hidden of canvasElement.querySelectorAll('.settings-side, .settings-mobile-head, .settings-mobile-foot, .settings-section-head')) {
      await expect(hidden).not.toBeVisible();
    }
    await expect(canvas.getAllByRole('navigation', { name: C.navigation })).toHaveLength(1);
  },
};
