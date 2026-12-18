import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import StageBNav from '../components/stageB/StageBNav.jsx';
import AccountMenu from '../components/AccountMenu.jsx';
import { APP_SHELL } from '../copy/appShell.js';
import { STAGE_B_NAV_ITEMS } from '@plot/core/navigation.js';
import { figma } from './figma.js';

// Stage B navigation (behind STAGE_B_ENABLED, so this story is the way to see
// it while the switch is off): the top bar on desktop, and on phones the top
// bar plus the floating five-icon bar. The profile is made up.
const noop = () => {};
const PROFILE = { username: 'sam', display_name: 'Sam', avatar_url: null };

function Preview({ start = 'home', unread = 0 }) {
  const [view, setView] = useState(start);
  return (
    <div className="app-shell app-shell--stage-b" style={{ minHeight: 320, background: 'var(--bg)' }}>
      <StageBNav
        currentView={view}
        onNavigate={setView}
        account={(
          <AccountMenu
            variant="avatar"
            unread={unread}
            onNotifications={() => setView('notifications')}
            profile={PROFILE}
            settingsLabel="Settings"
            onViewProfile={noop}
            onSettings={() => setView('settings')}
            onFeedback={noop}
            onSignOut={noop}
            mode="system"
            family="plot"
            onPickMode={() => true}
            onPickFamily={() => true}
            isPremium={false}
          />
        )}
      />
      <p style={{ padding: '120px 40px 0', color: 'var(--text-secondary)' }} data-testid="view">{view}</p>
    </div>
  );
}

export default {
  title: 'Shell/Navigation (Stage B)',
  component: StageBNav,
  parameters: { ...figma('StageBNav'), layout: 'fullscreen' },
};

export const Home = { render: () => <Preview /> };
export const UnreadNotifications = { render: () => <Preview unread={3} /> };

// Each destination is a link that marks itself as the current page.
export const MovesBetweenPages = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const { id, label } of STAGE_B_NAV_ITEMS) {
      // The top bar's link on desktop, the bottom bar's on phones: use whichever is drawn.
      const link = canvas.getAllByRole('link', { name: label }).find(el => el.offsetParent !== null);
      await userEvent.click(link);
      await expect(canvas.getByTestId('view')).toHaveTextContent(id);
      await expect(link).toHaveAttribute('aria-current', 'page');
    }
  },
};

// The avatar says how many are unread; Notifications and Settings are in its menu.
export const BellAndAccount = {
  tags: ['interaction-test'],
  render: () => <Preview unread={3} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: APP_SHELL.openAccountMenuUnread(3) }));
    await userEvent.click(canvas.getByRole('menuitem', { name: new RegExp(APP_SHELL.notifications) }));
    await expect(canvas.getByTestId('view')).toHaveTextContent('notifications');
    await userEvent.click(canvas.getByRole('button', { name: APP_SHELL.openAccountMenuUnread(3) }));
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Settings' }));
    await expect(canvas.getByTestId('view')).toHaveTextContent('settings');
  },
};
