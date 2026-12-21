// The profile row at the foot of the desktop rail and of the phone drawer
// opens this account menu. Top to bottom: the Light / Dark / System control, a
// ThemeChip per theme family, the account links, the "Help build Plot" links,
// then Sign out. A Premium family applies at once for Premium viewers and
// shows the Premium mark for Free ones, where a tap opens the upgrade sheet
// instead (it never applies or trials the family). DOM-only popover; the
// mobile app draws its own in apps/mobile/components/DrawerMenu.tsx from the
// same copy and theme rules.
import { useEffect, useId, useRef, useState } from 'react';
import { THEME_FAMILIES, THEME_MODES, isPremiumFamily } from '@plot/core/themes.js';
import ThemeChip from './ThemeChip.jsx';
import { CUSTOM_LOOKS_ENABLED, PUBLIC_PROFILES_ENABLED, SUPPORT_LINK_ENABLED } from '@plot/core/features.js';
import { IconSettings } from './navIcons.jsx';
import Icon from './Icon.jsx';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { APP_SHELL } from '../copy/appShell.js';
import './AccountMenu.css';
import { PremiumBadge } from './ProfileBadges.jsx';
import PremiumMark from './PremiumMark.jsx';
import Avatar from './Avatar.jsx';
import GoPremiumLink from './GoPremiumLink.jsx';

const A = SETTINGS_VIEW.appearance;
const S = A.switcher;
const SUPPORT_URL = 'https://ko-fi.com/J7P123TYGK';
const ITEM_SELECTOR = '[role="menuitem"], [role="menuitemradio"]';

function IconProfile() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

function IconFeedback() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 14a3 3 0 0 1-3 3H8l-5 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z" />
      <path d="M12 7.5v6M9 10.5h6" />
    </svg>
  );
}

function IconSupport() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.8 5.6a5.4 5.4 0 0 0-7.7 0L12 6.7l-1.1-1.1a5.4 5.4 0 1 0-7.7 7.7l8.8 8.7 8.8-8.7a5.4 5.4 0 0 0 0-7.7Z" />
    </svg>
  );
}

/**
 * @param {{
 *   profile: { username: string, display_name?: string | null, avatar_url?: string | null },
 *   active?: boolean,
 *   current?: boolean,
 *   settingsLabel: string,
 *   onViewProfile: () => void,
 *   onSettings: () => void,
 *   onFeedback: () => void,
 *   onSignOut: () => void,
 *   mode?: import('@plot/core/themes.js').ThemeMode,
 *   family?: import('@plot/core/themes.js').ThemeFamily,
 *   onPickMode?: (mode: import('@plot/core/themes.js').ThemeMode) => boolean,
 *   onPickFamily?: (family: import('@plot/core/themes.js').ThemeFamily) => boolean,
 *   isPremium: boolean,
 *   onLocked?: (family: string) => void,
 *   defaultOpen?: boolean,
 *   variant?: 'row' | 'avatar',
 *   unread?: number,
 *   onNotifications?: () => void,
 * }} props  active: the row reads as selected (own profile, or a Settings
 *   page now that Settings lives in this menu). current: also mark it
 *   aria-current="page". The theme section only
 *   renders when onPickFamily is given. onPickFamily returns false for a family
 *   the viewer cannot use; onLocked then opens the upgrade sheet for it.
 *   defaultOpen is for Storybook. variant "avatar" draws the avatar alone as
 *   the trigger, for Stage B's top bar. With `onNotifications` the menu has a
 *   Notifications row, and `unread` shows as a count chip on the avatar (the
 *   bell is gone from the top bar; Figma "Proposal / Profile badge").
 */
export default function AccountMenu({
  profile,
  active = false,
  current = false,
  settingsLabel,
  onViewProfile,
  onSettings,
  onFeedback,
  onSignOut,
  mode,
  family,
  onPickMode,
  onPickFamily,
  isPremium,
  onLocked,
  defaultOpen = false,
  variant = 'row',
  unread = 0,
  onNotifications,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  // Set when the viewer opens the menu, so the Storybook-seeded open state
  // doesn't steal focus on render.
  const focusFirstRef = useRef(false);
  const panelId = useId();
  const helpId = `${panelId}-help`;

  const close = ({ returnFocus = false } = {}) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    if (focusFirstRef.current) {
      focusFirstRef.current = false;
      panelRef.current?.querySelector(ITEM_SELECTOR)?.focus();
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const toggle = () => {
    if (!open) focusFirstRef.current = true;
    setOpen(o => !o);
  };

  // Arrow keys walk every item in reading order; Home and End jump to the
  // ends. Tab also moves through the items, and leaving the menu closes it.
  const onPanelKeyDown = (e) => {
    const items = [...(panelRef.current?.querySelectorAll(ITEM_SELECTOR) ?? [])];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    let next = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = items[(index + 1) % items.length];
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = items[(index - 1 + items.length) % items.length];
    else if (e.key === 'Home') next = items[0];
    else if (e.key === 'End') next = items[items.length - 1];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  const onRootBlur = (e) => {
    if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) setOpen(false);
  };

  const pickFamily = (id) => {
    if (onPickFamily(id)) return;
    // Focus the profile row first: the upgrade sheet returns focus to
    // whatever had it when it opened, and the chip is about to unmount.
    close({ returnFocus: true });
    onLocked?.(id);
  };

  // Items that leave the menu close it first; theme picks keep it open so the
  // viewer can try a few.
  const select = (fn) => { close(); fn?.(); };

  const name = profile.display_name || profile.username;

  return (
    <div className="account-menu" ref={rootRef} onBlur={onRootBlur}>
      {open && (
        <div
          ref={panelRef}
          className="account-menu-panel"
          id={panelId}
          role="menu"
          aria-label={APP_SHELL.accountMenu}
          onKeyDown={onPanelKeyDown}
        >
          {onPickFamily && (
            <div className="account-menu-appearance">
              <div className="account-menu-head" aria-hidden="true">
                <span className="account-menu-title">{S.mode}</span>
                <span className="account-menu-note">{S.thisBrowser}</span>
              </div>
              <div className="account-menu-modes" role="group" aria-label={`${S.mode}, ${S.thisBrowser}`}>
                {THEME_MODES.map(m => (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={mode === m}
                    className={mode === m ? 'is-active' : undefined}
                    onClick={() => onPickMode(m)}
                  >
                    {A.modes[m]}
                  </button>
                ))}
              </div>
              {/* Premium theme chips are hidden with CUSTOM_LOOKS_ENABLED; Light, Dark and System stay. */}
              {CUSTOM_LOOKS_ENABLED && <><div className="account-menu-head" aria-hidden="true">
                <span className="account-menu-title">{A.themesLabel}</span>
                <span className="account-menu-note">{S.current(A.families[family], isPremiumFamily(family))}</span>
              </div>
              <div className="account-menu-swatches" role="group" aria-label={A.themesOptionsLabel}>
                {THEME_FAMILIES.map(id => {
                  const familyName = A.families[id];
                  const locked = isPremiumFamily(id) && !isPremium;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={family === id}
                      aria-label={locked ? A.lockedTheme(familyName) : familyName}
                      title={familyName}
                      className="account-menu-swatch"
                      onClick={() => pickFamily(id)}
                    >
                      <ThemeChip family={id} selected={family === id} />
                      {locked && <PremiumMark className="account-menu-lock" />}
                    </button>
                  );
                })}
              </div></>}
            </div>
          )}

          <div className="account-menu-section" role="group">
            {variant === 'avatar' && <GoPremiumLink profile={profile} placement="account_menu" role="menuitem" className="account-menu-item" onBeforeNavigate={() => close()} />}
            {onNotifications && <button type="button" role="menuitem" className="account-menu-item" onClick={() => select(onNotifications)}>
              <Icon name="bell" size={16} />
              {APP_SHELL.notifications}
              {unread > 0 && <span className="account-menu-count">{unread}</span>}
            </button>}
            {PUBLIC_PROFILES_ENABLED && <button type="button" role="menuitem" className="account-menu-item" onClick={() => select(onViewProfile)}>
              <IconProfile />
              {APP_SHELL.viewYourProfile}
            </button>}
            <button type="button" role="menuitem" className="account-menu-item" onClick={() => select(onSettings)}>
              <IconSettings />
              {settingsLabel}
            </button>
          </div>

          <div className="account-menu-section" role="group" aria-labelledby={helpId}>
            <span className="account-menu-caption" id={helpId}>{APP_SHELL.helpBuild}</span>
            <button type="button" role="menuitem" className="account-menu-item" onClick={() => select(onFeedback)}>
              <IconFeedback />
              {APP_SHELL.giveFeedback}
            </button>
            {SUPPORT_LINK_ENABLED && <a
              role="menuitem"
              className="account-menu-item"
              href={SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${SETTINGS_VIEW.support.supportPlot} (${APP_SHELL.opensNewTab})`}
              onClick={() => close()}
            >
              <IconSupport />
              {SETTINGS_VIEW.support.supportPlot}
            </a>}
          </div>

          <div className="account-menu-section" role="group">
            <button type="button" role="menuitem" className="account-menu-item account-menu-signout" onClick={() => select(onSignOut)}>
              {SETTINGS_VIEW.signOut}
            </button>
          </div>
        </div>
      )}
      {variant === 'avatar' ? (
        // Stage B top bar: the avatar alone is the trigger (StageBNav.jsx).
        <button
          ref={triggerRef}
          type="button"
          className="account-menu-avatar-trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={unread > 0 ? APP_SHELL.openAccountMenuUnread(unread) : APP_SHELL.openAccountMenu}
          onClick={toggle}
        >
          <Avatar src={profile.avatar_url} name={name} size={40} tone="accent" />
          {unread > 0 && <span className="account-menu-chip" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className={`app-sidebar-item app-sidebar-profile interactive-surface${active || open ? ' active' : ''}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-current={current ? 'page' : undefined}
          aria-controls={open ? panelId : undefined}
          onClick={toggle}
        >
          <Avatar src={profile.avatar_url} name={name} size={24} tone="raised" className="app-sidebar-avatar" />
          <span className="app-sidebar-profile-copy">
            <span className="app-sidebar-profile-name"><span className="app-sidebar-label">{name}</span>{isPremium && <PremiumBadge className="app-sidebar-verified" />}</span>
            <small>{APP_SHELL.accountAndSettings}</small>
          </span>
        </button>
      )}
    </div>
  );
}
