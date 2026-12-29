import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { preloadAppViews } from '../routeChunks.js';
import { APP_NAV_ITEMS, documentTitle, titleForView } from '../navigation.js';
import { useNotifications } from '../hooks/useNotifications.js';
import { APP_SHELL } from '../copy/appShell.js';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useSimklAutoSync } from '@plot/core/simklSync.js';
import { track } from '../lib/analytics.js';
import AccountMenu from './AccountMenu.jsx';
import UpgradeSheet from './UpgradeSheet.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import PremiumTrialPrompt from './PremiumTrialPrompt.jsx';
import { useApp } from '../hooks/useApp.js';
import { IconArrowUp } from './navIcons.jsx';
import { INSIGHTS_ENABLED } from '@plot/core/features.js';
import StageBNav from './stageB/StageBNav.jsx';

const FeedbackPanel = lazy(() => import('./SettingsView.jsx').then(module => ({ default: module.FeedbackPanel })));

// Pages that draw their own h1, so the shell does not add a second.
// A profile's view id carries the username (u/<name>); its sub-pages keep the shell heading.
const PROFILE_VIEW = /^u\/[^/]+$/;
const OWN_HEADING_VIEWS = new Set(['home', 'for-you', 'search', 'calendar', 'my-lists', 'settings', 'notifications', 'history', 'smart-lists', 'settings/people']);
// A person's page draws its name as its h1 (TalentPage.jsx).
const PERSON_VIEW = /^person\/\d+$/;

export default function AppShell({ currentView, navigateTo, children, profile, user, panelOpen }) {
  const navigate = useNavigate();
  // Premium: bring new Simkl watches in when Plot opens or comes back on screen.
  // The profile can be a cached one from the last visit: only trust it for this account.
  useSimklAutoSync({ userId: user?.id, isPremium: !!profile && profile.id === user?.id && isPremiumProfile(profile), track });
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const mainRef = useRef(null);

  const { unread, refreshCount } = useNotifications(user?.id);
  const { themeMode, themeFamily, setThemeMode, setThemeFamily, premiumThemes } = useApp() ?? {};
  // Sign out asks first from every place the shell offers it, as Settings and
  // the iPhone app do. /logout itself stays a direct link.
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [themeUpgrade, setThemeUpgrade] = useState(null); // Premium family a Free viewer tapped in the account menu

  // Warm the other pages' chunks while idle so navigating doesn't wait on them.
  useEffect(() => { preloadAppViews(); }, []);

  // Keep the bell badge fresh as the user navigates (e.g. after viewing the feed).
  useEffect(() => { refreshCount(); }, [currentView, refreshCount]);

  // Show a "back to top" button once the main content has scrolled more than a
  // full screen — the point where scrolling back by hand becomes tedious. Tying
  // the threshold to the viewport height means short pages (that never scroll a
  // whole screen) never show it, so it only appears when it's actually needed.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return undefined;

    const handleScroll = () => setShowScrollTop(el.scrollTop > el.clientHeight);
    handleScroll();
    el.addEventListener('scroll', handleScroll, { passive: true });

    // Content height changes without a scroll event when switching sub-tabs
    // (Feed / Discover / Releases) or as data loads in — re-check then too.
    const observer = new ResizeObserver(handleScroll);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      observer.disconnect();
    };
  }, [currentView]);

  const scrollToTop = () => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Search is one of the five destinations and opens its page.
  const go = (id) => navigateTo(id);

  const pageTitle = titleForView(currentView);
  const isListDetail = currentView?.startsWith('my-lists/');

  // The title is the page's h1 (.app-page-heading) for pages that do not draw
  // their own. Profile sub-pages (u/:username/history, /lists, ...) keep the
  // handle as their title: the page under it names the section. Taking only the
  // second segment stops the rest of the path leaking into the displayed name.
  const isProfileView = (currentView || '').startsWith('u/');
  const profileHandle = isProfileView ? currentView.split('/')[1] : null;
  const desktopTitle = isProfileView
    ? (profile?.username && profileHandle === profile.username ? APP_SHELL.profile : `@${profileHandle}`)
    : (APP_NAV_ITEMS.find(item => item.id === currentView)?.label ?? pageTitle);

  // The browser tab names the page ("Library · Plot"), not the whole app.
  useEffect(() => { document.title = documentTitle(desktopTitle); }, [desktopTitle]);

  // A bar across the top (stageB/StageBNav.jsx, issue #1874).
  return (
    <div className={`app-shell app-shell--stage-b${panelOpen ? ' panel-docked' : ''}`}>
      <StageBNav
        currentView={currentView}
        onNavigate={go}
        account={profile?.username ? (
          <AccountMenu
            variant="avatar"
            unread={unread}
            onNotifications={() => navigateTo('notifications')}
            onInsights={INSIGHTS_ENABLED ? () => navigateTo('insights') : undefined}
            profile={profile}
            settingsLabel={SETTINGS_VIEW.page.title}
            onViewProfile={() => navigate(`/u/${profile.username}`)}
            onSettings={() => navigateTo('settings')}
            onFeedback={() => setFeedbackOpen(true)}
            onSignOut={() => setConfirmSignOut(true)}
            mode={themeMode}
            family={themeFamily}
            onPickMode={setThemeMode}
            onPickFamily={setThemeFamily}
            isPremium={isPremiumProfile(profile)}
            themesUnlocked={premiumThemes === true}
            onLocked={setThemeUpgrade}
          />
        ) : null}
      />
      {confirmSignOut && (
        <ConfirmModal
          title={SETTINGS_VIEW.page.signOutTitle}
          message={SETTINGS_VIEW.page.signOutMessage}
          confirmLabel={SETTINGS_VIEW.signOut}
          onConfirm={() => { navigate('/logout'); return true; }}
          onClose={() => setConfirmSignOut(false)}
        />
      )}
      {themeUpgrade && <UpgradeSheet reason="themes" family={themeUpgrade} onClose={() => setThemeUpgrade(null)} />}
      {/* Once, after onboarding or a Trakt import: the 7-day trial offer. */}
      {user && <PremiumTrialPrompt profile={profile} currentView={currentView} />}

      {feedbackOpen && user && (
        <Suspense fallback={null}>
          <FeedbackPanel user={user} allTypes onClose={() => setFeedbackOpen(false)} />
        </Suspense>
      )}
      <main className="app-main animate-in" ref={mainRef}>
        <div className="app-main-inner">
          {/* These pages draw their own h1. */}
          {!isListDetail && !OWN_HEADING_VIEWS.has(currentView) && !PROFILE_VIEW.test(currentView || '') && !PERSON_VIEW.test(currentView || '') && <h1 className="app-page-heading">{desktopTitle}</h1>}
          {children}
        </div>
      </main>
      <button
        type="button"
        className={`scroll-top-btn${showScrollTop ? ' visible' : ''}`}
        onClick={scrollToTop}
        aria-label={APP_SHELL.scrollToTop}
        aria-hidden={!showScrollTop}
        tabIndex={showScrollTop ? 0 : -1}
      >
        <IconArrowUp />
      </button>
    </div>
  );
}
