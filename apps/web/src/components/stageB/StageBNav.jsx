// Stage B navigation (Figma "WebNav" and the phone tab bar, issue #1874): a
// bar across the top with the wordmark, the five destinations in a pill, and
// notifications and the account on the right. Phones keep the wordmark, bell
// and account at the top and get the same five destinations in a floating
// glass bar at the bottom, icons only. Replaces the sidebar, the phone header,
// the More drawer and the old tab bar while STAGE_B_ENABLED is on.
//
// Everything the sidebar's extra rows led to stays reachable: Settings, theme,
// feedback and sign out are behind the avatar (AccountMenu), notifications
// behind the bell.
//
// Mobile: apps/mobile/app/(app)/_layout.tsx (the same five items from
// STAGE_B_NAV_ITEMS).
import { STAGE_B_NAV_ITEMS, isActiveView, pathForView } from '@plot/core/navigation.js';
import { APP_SHELL } from '../../copy/appShell.js';
import Icon from '../Icon.jsx';
import PlotLogo from '../PlotLogo.jsx';
import './StageBNav.css';

// Pages are real links, so Cmd/Ctrl-click, middle-click and "Open in new tab"
// work. A plain click goes through onNavigate, which keeps the app's own
// navigation. Same rule as AppSidebar.
function followLink(event, go) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go();
}

// Search is a round button next to the bell (Savannah, 18 Dec 2026), not one of the destinations.
const NAV_ITEMS = STAGE_B_NAV_ITEMS.filter(item => item.id !== 'search');

function NavLinks({ currentView, onNavigate, className, labelled }) {
  return (
    <ul className={className}>
      {NAV_ITEMS.map(({ id, label, icon }) => {
        const active = isActiveView(currentView, id);
        return (
          <li key={id}>
            <a
              href={pathForView(id)}
              className={`sbn-item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              aria-label={labelled ? undefined : label}
              onClick={(event) => followLink(event, () => onNavigate(id))}
            >
              <Icon name={icon} size={labelled ? 18 : 24} />
              {labelled && <span>{label}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * @param {{
 *   currentView: string,
 *   onNavigate: (id: string) => void,
 *   unread?: number,
 *   signedIn?: boolean,
 *   account?: import('react').ReactNode,
 * }} props `account` is the avatar and its menu (AccountMenu, variant "avatar").
 */
export default function StageBNav({ currentView, onNavigate, unread = 0, signedIn = true, account = null }) {
  const bellActive = isActiveView(currentView, 'notifications');
  const searchActive = isActiveView(currentView, 'search');
  return (
    <>
      <header className="sbn-top">
        <div className="sbn-brand">
          <a href={pathForView('home')} className="sbn-logo" aria-label={APP_SHELL.goToHome} onClick={(event) => followLink(event, () => onNavigate('home'))}>
            <PlotLogo inherit />
          </a>
        </div>
        <nav className="sbn-pill-nav" aria-label={APP_SHELL.tabBar}>
          <NavLinks currentView={currentView} onNavigate={onNavigate} className="sbn-pill" labelled />
        </nav>
        <div className="sbn-right">
          <a
            href={pathForView('search')}
            className={`sbn-round${searchActive ? ' is-active' : ''}`}
            aria-label={APP_SHELL.search}
            aria-current={searchActive ? 'page' : undefined}
            onClick={(event) => followLink(event, () => onNavigate('search'))}
          >
            <Icon name="search" size={20} />
          </a>
          {signedIn && (
            <a
              href={pathForView('notifications')}
              className={`sbn-round${bellActive ? ' is-active' : ''}`}
              aria-label={unread > 0 ? APP_SHELL.notificationsUnread(unread) : APP_SHELL.notifications}
              aria-current={bellActive ? 'page' : undefined}
              onClick={(event) => followLink(event, () => onNavigate('notifications'))}
            >
              <Icon name="bell" size={20} />
              {unread > 0 && <span className="sbn-dot" aria-hidden="true" />}
            </a>
          )}
          {account}
        </div>
      </header>
      <nav className="sbn-tabs" aria-label={APP_SHELL.tabBarPhone}>
        <NavLinks currentView={currentView} onNavigate={onNavigate} className="sbn-tabs-list" />
      </nav>
    </>
  );
}
