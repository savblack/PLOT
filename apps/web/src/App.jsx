import { usePrivateNotes } from '@plot/core/usePrivateNotes.js';
import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { usePanelRoute } from './hooks/usePanelRoute.js';
// The bulk of the app's CSS (~4800 lines: every authenticated view — Discover,
// Settings, Calendar, etc.) lives here instead of the global stylesheet, so
// visitors who never reach the app shell (/login, /terms, /save, ...) don't pay
// for it. Pure/context helpers that other code needs (TMDB image helpers,
// AppContext/useApp, date-display helpers) live in their own modules under
// ./utils and ./hooks so code outside the shell can use them without pulling
// in this chunk.
import './styles/app.css';
import { supabase } from '@plot/core/supabase.js';
import { setTmdbRegion, tmdb } from '@plot/core/tmdb.js';
import { clearTitleMatch } from '@plot/core/searchMatch.js';
import { setUserTimezone } from './utils/date.js';
import AppShell from './components/AppShell.jsx';
import LazyOverlay from './components/LazyOverlay.jsx';
import { loadCollectionPanel, loadPersonPanel, loadSearchPalette } from './routeChunks.js';
import SaveRecommendationPrompt from './components/SaveRecommendationPrompt.jsx';
import { useTheme } from './hooks/useTheme.js';
import { useWatchlist }    from './hooks/useWatchlist.js';
import { usePendingSave }  from './hooks/usePendingSave.js';
import { usePendingPicks } from './hooks/usePendingPicks.js';
import { takePendingSearch } from './utils/pendingSearch.js';
import { usePendingReferral } from './hooks/usePendingReferral.js';
import { useWatching }     from './hooks/useWatching.js';
import { useReminders }    from './hooks/useReminders.js';
import { useTopLists }     from './hooks/useTopLists.js';
import { useFavorites }    from './hooks/useFavorites.js';
import { useCustomLists }  from './hooks/useCustomLists.js';
import UndoToast from './components/UndoToast.jsx';
import ConfirmModal from './components/ConfirmModal.jsx';
import { setRemovalAsker } from '@plot/core/undo.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { COMMON } from './copy/common.js';
import NoticeToast from './components/NoticeToast.jsx';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { screenReadOnly as isScreenReadOnly, premiumExtrasOn, premiumExtrasStatus, premiumLooksOn } from '@plot/core/freeType.js';
import EpisodeAlertsPrompt from './components/EpisodeAlertsPrompt.jsx';
import StreakToast from './components/StreakToast.jsx';
import { FollowToastHost } from './components/PeopleFollow.jsx';
import ShareCardHost from './components/ShareCardHost.jsx';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import { pathForView, viewFromPath } from './navigation.js';
import { readStorage, writeStorage } from './utils/storage.js';
import { readCachedSession, writeCachedSession, clearCachedSession } from './utils/sessionCache.js';
import { markKnownAccountBrowser } from './utils/accountRecognition.js';
import { track, EVENTS, setPersonProps } from './lib/analytics.js';
import { touchLastSeen } from '@plot/core/brevoLifecycleClient.js';
import { personPropsFromProfile } from '@plot/core/analyticsEvents.js';
import { useUiPrefs } from '@plot/core/useUiPrefs.js';
import { onPendingWatchQueued, shouldOpenPendingWatchPanel } from '@plot/core/watchQueued.js';
import { updateProfile } from '@plot/core/profile.js';
import { loadPremiumEntitlement } from '@plot/core/billing.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { ArtworkProvider } from '@plot/core/useUserArtwork.js';
import { PERSON_ALERTS_ENABLED, TOP_FIVE_ENABLED } from '@plot/core/features.js';
import { usePersonAlertsRunner } from '@plot/core/usePersonAlerts.js';

// Where person alerts and what was last seen are kept on this browser
// (usePersonAlerts.js). Private mode or a full store just means no alerts.
const PERSON_ALERTS_STORAGE = {
  read: (key) => { try { return window.localStorage.getItem(key); } catch { return null; } },
  write: (key, value) => { try { window.localStorage.setItem(key, value); } catch { /* nothing to keep */ } },
};

// The trial-end question and the title page. Loaded on demand so the first download does not grow.
const TrialStageBChoice = lazy(() => import('./components/stageB/TrialStageBChoice.jsx'));
const TitleStageB = lazy(() => import('./components/stageB/TitleStageB.jsx'));
import { AppContext, useApp } from './hooks/useApp.js';
import { useShallowStable } from './hooks/useShallowStable.js';
import { SHOW_SHARED_LISTS } from './launchFeatures.js';
import { useHistory } from '@plot/core/useHistory.js';
import { useAccountSession } from '@plot/core/accountSession.js';
import { useAccountValue } from '@plot/core/useAccountValue.js';
import { clearPremiumTrialPrompt, premiumTrialPromptKey, PREMIUM_TRIAL_PROMPT_SEEN } from '@plot/core/premiumTrialPrompt.js';
import { applyPendingSignupRefusal } from '@plot/core/lifecycleEmailsStore.js';

export { useApp };

/* The overlays. None is needed to draw the first screen, and together they
   were most of the signed-in shell's code (the title panel alone is over two
   thousand lines), so each loads when it is first opened. routeChunks.js
   fetches them in idle time straight after first paint, so by the time anyone
   opens a title or presses Cmd/Ctrl+K the code is normally already here. */
const CollectionPanel = lazy(loadCollectionPanel);
const PersonPanel = lazy(loadPersonPanel);
const SearchPalette = lazy(loadSearchPalette);

/* ── Timezone mismatch banner ─────────── */
const TZ_DISMISS_KEY = 'plot_tz_dismissed';
const TZ_NUDGE_DAYS  = 7;
const readPromptSeen = userId => readStorage(premiumTrialPromptKey(userId)) === PREMIUM_TRIAL_PROMPT_SEEN;

function TimezoneBanner({ deviceTz, onUpdate, onDismiss }) {
  return (
    <div style={{
      position: 'fixed',
      bottom: 'calc(var(--bottom-inset, 0px) + env(safe-area-inset-bottom, 0px) + 0.75rem)',
      // --sidebar-w is 0 below the desktop breakpoint, so this clears the nav
      // rail when there is one and changes nothing when there isn't.
      left: 'calc(var(--sidebar-w, 0px) + 0.75rem)',
      right: '0.75rem',
      maxWidth: '460px',
      background: 'var(--surface-raised)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)',
      padding: '0.85rem 1rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.65rem',
      boxShadow: '0 4px 24px rgba(0,0,0,0.18)',
      zIndex: 900,
    }}>
      <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>
        Looks like you're in <span style={{ fontWeight: 600 }}>{deviceTz}</span>. Want to update your timezone so new releases drop at the right time?
      </div>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={onUpdate}>
          Update to {deviceTz}
        </button>
        <button className="btn btn-text btn-sm" onClick={onDismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}

/* ── Save-to-watchlist confirmation toast ───── */
function SaveToast({ toast, onClose }) {
  const isError = toast.status === 'error';
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)',
        // Centred on the content area, not the viewport, so the desktop nav
        // rail doesn't push it visibly off-centre.
        left: 'calc(50% + var(--sidebar-w, 0px) / 2)',
        transform: 'translateX(-50%)',
        maxWidth: 'min(92vw, 420px)',
        background: 'var(--surface-raised)',
        border: `1px solid ${isError ? 'var(--danger-border)' : 'var(--success-border)'}`,
        borderRadius: 'var(--radius-lg)',
        padding: '0.7rem 1rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.6rem',
        boxShadow: '0 8px 32px rgba(0,0,0,0.28)',
        zIndex: 1200,
        cursor: 'pointer',
      }}
    >
      <span aria-hidden="true" style={{ color: isError ? 'var(--danger)' : 'var(--success)', fontSize: '1rem', flexShrink: 0 }}>
        {isError ? '✕' : '✓'}
      </span>
      <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
        {toast.message}
      </span>
    </div>
  );
}

/* ═══════════════════════════════════════
   App Component (layout shell)
═══════════════════════════════════════ */
export default function App() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const [sessionActivityAt, setSessionActivityAt] = useState(0);
  useEffect(() => {
    let lastSignal = 0;
    const signal = () => {
      const now = Date.now();
      if (now - lastSignal < 60_000) return;
      lastSignal = now;
      setSessionActivityAt(now);
    };
    const update = () => {
      const next = document.visibilityState !== 'hidden';
      setVisible(next);
      if (next) signal();
    };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', signal);
    document.addEventListener('pointerdown', signal);
    document.addEventListener('keydown', signal);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', signal);
      document.removeEventListener('pointerdown', signal);
      document.removeEventListener('keydown', signal);
    };
  }, []);

  const [user,    setUser]    = useState(() => {
    const cached = readCachedSession();
    return cached ? { id: cached.userId } : null;
  });
  const [profile, setProfile] = useState(() => readCachedSession()?.profile ?? null);
  const [loading, setLoading] = useState(() => !readCachedSession());
  // The free plan (core freeType.js): what each media can do, and whether the
  // 14 days are still running.
  const { access: planAccess, plan: freePlan, pending: freePlanPending } = useFreePlan({ userId: user?.id, isPremium: profile ? isPremiumProfile(profile) : null });
  // Every Premium extra asks this one answer: null while it loads (the
  // stored theme keeps showing, nothing is taken away on a guess), false once
  // signed out or neither Premium nor inside the 14 days ("Premium is on for
  // 14 days"; core premiumExtrasOn). useApp().premiumExtras hands it on.
  const premiumExtras = user
    ? premiumExtrasOn(profile ? isPremiumProfile(profile) : null, freePlan, { planPending: freePlanPending })
    : (loading ? null : false);
  // Person alerts: once a day when the app opens, for Premium's extras only.
  usePersonAlertsRunner({ userId: user?.id, premium: premiumExtras, storage: PERSON_ALERTS_STORAGE });
  // Themes ask their own answer: the same, plus the rule they followed before
  // the 14 days of everything begin on 1 Jan 2027 (core premiumLooksOn), so a
  // theme picked since 18 Dec stays until the 14 days end.
  const premiumLooks = user
    ? premiumLooksOn(profile ? isPremiumProfile(profile) : null, freePlan, { planPending: freePlanPending })
    : (loading ? null : false);
  const premiumThemes = premiumLooks === true;
  // 'ended' (the 14 days over without Premium, by the plan the database
  // returned) clears a Premium theme back to the default for good.
  const premiumExtrasNow = user && profile
    ? premiumExtrasStatus(isPremiumProfile(profile), freePlan, { planPending: freePlanPending })
    : 'unknown';
  const { mode: themeMode, family: themeFamily, setMode: setThemeMode, setFamily: setThemeFamily } = useTheme({
    isPremium: premiumLooks,
    planStatus: premiumExtrasNow,
  });

  // Media panel state
  const [savePrompt, setSavePrompt] = useState(null);

  // Search palette. One box for titles, people and friends, opened from the
  // Search nav item, the header icon, or Cmd/Ctrl+K anywhere in the app.
  const [searchOpen, setSearchOpen] = useState(false);
  // A title typed into the theplot.tv homepage before signup; it fills the
  // palette the first time it opens, then later opens start empty.
  const [searchSeed, setSearchSeed] = useState('');
  // Every open other than the seeded one starts empty, however the palette
  // was closed (Escape, a click outside, a pick, or Cmd/Ctrl+K).
  const openSearch  = useCallback(() => { setSearchSeed(''); setSearchOpen(true); }, []);
  const closeSearch = useCallback(() => { setSearchOpen(false); setSearchSeed(''); }, []);
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchSeed('');
        setSearchOpen(open => !open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const [tzCheckTime, setTzCheckTime] = useState(() => Date.now());
  const activeUserIdRef = useRef(null);

  // Confirmation toast for "save to watchlist" deep links
  const [saveToast, setSaveToast] = useState(null);

  /* ── Profile loader ── */
  const loadProfile = useCallback(async (userId) => {
    // Both reads go out together: the entitlement does not depend on the row,
    // and awaiting them in turn held the startup loader for a second round
    // trip to the database region (~0.4s from Australia, more from the US).
    const [{ data }, entitled] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, region, timezone, first_name, onboarding_complete, guide_channels, streaming_providers, genres, include_kids_content, marketing_emails, digest_prompt_dismissed_at, calendar_token, username, display_name, is_public, is_premium, avatar_url, bio, links, home_layout, show_parental_guide, ui_prefs')
        .eq('id', userId)
        .maybeSingle(),
      loadPremiumEntitlement(),
    ]);
    if (data) data.is_premium = entitled;
    if (activeUserIdRef.current !== userId) return;
    setProfile(data);
    if (data?.region) setTmdbRegion(data.region);
    setUserTimezone(data?.timezone || null);
    // Keep all badges on the PostHog person so any event can be segmented by
    // them — paying and tipping are different behaviours worth telling apart.
    if (data) setPersonProps(personPropsFromProfile(data));
    setLoading(false);
    if (data) writeCachedSession(userId, data);
    else clearCachedSession();
  }, []);

  /* ── Auth ── */
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      activeUserIdRef.current = session?.user?.id ?? null;
      setUser(session?.user ?? null);
      if (session?.user) {
        markKnownAccountBrowser();
        loadProfile(session.user.id);
      }
      else { setLoading(false); clearCachedSession(); }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      if (activeUserIdRef.current && activeUserIdRef.current !== (session?.user?.id ?? null)) clearPremiumTrialPrompt();
      activeUserIdRef.current = session?.user?.id ?? null;
      setUser(session?.user ?? null);
      if (session?.user) {
        markKnownAccountBrowser();
        loadProfile(session.user.id);
      }
      else { setProfile(null); setLoading(false); clearCachedSession(); }
    });
    return () => {
      activeUserIdRef.current = null;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  // "Don't email me tips and updates" ticked on the sign-in or sign-up page
  // in the last hour (lifecycleEmails.js). One localStorage read when there
  // is nothing to do.
  useEffect(() => {
    if (!user?.id) return;
    void applyPendingSignupRefusal({ userId: user.id, store: globalThis.localStorage });
  }, [user?.id]);

  // Once a day (the RPC no-ops after the first call of the UTC day). The
  // hourly job copies this onto the Brevo contact.
  useEffect(() => {
    if (!user?.id) return;
    void touchLastSeen();
  }, [user?.id]);

  // DOM focus/visibility belongs to web; the entitlement read lives in core.
  // Recheck on return from Stripe and while open, even without a new webhook.
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      const entitled = await loadPremiumEntitlement();
      // The same object back unless the answer changed. A fresh copy every
      // minute redrew every reader of the app context for nothing.
      if (active) setProfile(current => current?.id === user.id && current.is_premium !== entitled
        ? { ...current, is_premium: entitled } : current);
    };
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [user?.id]);

  /* ── Timezone mismatch check ── */
  const tzBanner = useMemo(() => {
    if (!profile?.timezone) return null; // no saved tz yet — onboarding will set it
    let deviceTz = 'UTC';
    try { deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* unsupported */ }
    if (deviceTz === profile.timezone) return null; // matches — no nudge needed

    // Check dismissal
    try {
      const raw = readStorage(TZ_DISMISS_KEY);
      if (raw) {
        const { at, deviceTz: dismissedFor } = JSON.parse(raw);
        const daysSince = (tzCheckTime - at) / 86400000;
        if (dismissedFor === deviceTz && daysSince < TZ_NUDGE_DAYS) return null;
      }
    } catch { /* corrupt storage — ignore */ }

    return { deviceTz };
  }, [profile, tzCheckTime]);

  const handleTzUpdate = useCallback(async () => {
    if (!tzBanner || !user) return;
    await updateProfile({ userId: user.id, patch: { timezone: tzBanner.deviceTz } });
    loadProfile(user.id);
  }, [tzBanner, user, loadProfile]);

  const handleTzDismiss = useCallback(() => {
    if (!tzBanner) return;
    const dismissedAt = Date.now();
    writeStorage(TZ_DISMISS_KEY, JSON.stringify({ at: dismissedAt, deviceTz: tzBanner.deviceTz }));
    setTzCheckTime(dismissedAt);
  }, [tzBanner]);

  /* ── Media Panel ──
     The open panel has an address (`?panel=movie-123`), kept in step with
     the browser history by usePanelRoute. */
  const trackPanelView = useCallback((id, type, source) => {
    // Canonical "opened a title" action — every surface (rails, search, feed,
    // deep links) routes through here, so one call covers them all. A
    // collection is not a title, so it gets its own event.
    if (type === 'collection') track(EVENTS.COLLECTION_VIEWED, { collection_id: id, source });
    else if (type === 'person') track(EVENTS.PERSON_VIEWED, { person_id: id, source });
    else track(EVENTS.TITLE_VIEWED, { tmdb_id: id, media_type: type, source });
  }, []);
  const { panelItem, panelClosing, openPanel, closePanel, hidePanel } = usePanelRoute({ onView: trackPanelView });
  const panelItemRef = useRef(panelItem);
  useEffect(() => { panelItemRef.current = panelItem; }, [panelItem]);

  // Out-of-panel save (Discover card, search row, …): open the title so the
  // watch prompt can show in the same session. Skip if that title is already open.
  useEffect(() => onPendingWatchQueued(({ tmdb_id, media_type, source }) => {
    // Calendar suggestions stay on their own surface.
    if (!shouldOpenPendingWatchPanel(source)) return;
    const open = panelItemRef.current;
    if (open && Number(open.id) === Number(tmdb_id) && open.type === media_type) return;
    openPanel(tmdb_id, media_type, 'engagement_prompt');
  }), [openPanel]);

  // Genre and keyword chips on a title: close the panel and open the browse page.
  // The browse page is a new history entry, so Back from it returns to this
  // title. Only the animation runs here: closePanel would also step back in
  // history, which races the navigation.
  const handleBrowse = useCallback((path) => {
    hidePanel();
    navigate(path);
  }, [hidePanel, navigate]);

  /* ── Navigation ── */
  const navigateTo = useCallback((view) => navigate(pathForView(view)), [navigate]);

  const currentView = viewFromPath(location.pathname);

  /* ── Global data hooks ──
     Each result goes through useShallowStable: the hooks return a new object
     on every render, and the context value below is only worth memoising if
     the things inside it keep their identity while nothing in them changed. */
  const watchlist    = useShallowStable(useWatchlist(user?.id));
  const privateNotes = useShallowStable(usePrivateNotes(user?.id));
  const watching     = useShallowStable(useWatching(user?.id));
  const history      = useHistory(user?.id);
  const sessionCount = useAccountSession(user?.id && profile?.id === user.id ? user.id : null, profile?.timezone, visible, sessionActivityAt);
  const accountValue = useShallowStable(useAccountValue({
    userId: user?.id, watchlist, watching, history, sessionCount,
    readPromptSeen,
  }));
  const reminders    = useShallowStable(useReminders(user?.id));
  // Not read while Top 5 is hidden (TOP_FIVE_ENABLED): every surface that draws it is gone.
  const topLists     = useShallowStable(useTopLists(TOP_FIVE_ENABLED ? user?.id : null));
  // Favourites still load while the heart is hidden (FAVOURITES_ENABLED): My
  // Lists counts an old favourite towards "started", so skipping the read would
  // show the activation nudge to someone who has already begun.
  const favorites    = useShallowStable(useFavorites(user?.id, { watching, watchlist }));
  const customLists  = useShallowStable(useCustomLists(user?.id, { includeShared: SHOW_SHARED_LISTS }));
  // Their free plan keeps Books, Games or Anime: movie and TV controls that add or
  // change are not drawn (the database refuses them). Always false while
  // MEDIA_CATALOG_ENABLED is off.
  const screenReadOnly = isScreenReadOnly(planAccess);
  // That account cannot put a removed title back (Undo would be an add), so
  // it is asked before a removal instead. Core calls the asker (undo.js).
  const [removeAsk, setRemoveAsk] = useState(null);
  useEffect(() => {
    if (!screenReadOnly) return undefined;
    setRemovalAsker(() => new Promise((resolve) => setRemoveAsk({ resolve })));
    return () => setRemovalAsker(null);
  }, [screenReadOnly]);

  /* ── Pending "save to watchlist" deep link (newsletter / chart page) ── */
  const handleSaveResult = useCallback((result) => {
    setSaveToast(result);
  }, []);
  const openSavePrompt = useCallback((itemId, itemType, source) => {
    setSavePrompt({ itemId, itemType, source });
  }, []);
  usePendingSave({ user, watchlist, openPanel, openSavePrompt, onResult: handleSaveResult });
  /* ── Titles picked on the theplot.tv homepage before signing up ── */
  usePendingPicks({ user, watchlist, onResult: handleSaveResult });

  /* ── Pending homepage search (theplot.tv search bar → signup → here) ── */
  useEffect(() => {
    if (!user?.id) return;
    // Read on the next tick, like the pending save: the storage read is the
    // external input, and a cancelled run (Strict Mode's double effect) never
    // takes the title, so it opens exactly once. One clear match opens that
    // title; anything else (several, none, a failed lookup) opens search with
    // the title typed so they can choose.
    let cancelled = false;
    const timer = setTimeout(() => {
      const query = takePendingSearch();
      if (!query) return;
      tmdb.search(query)
        .then((res) => clearTitleMatch(res?.results, query))
        .catch(() => null)
        .then((match) => {
          if (cancelled) return;
          if (match) {
            openPanel(match.id, match.media_type, 'hero_search');
          } else {
            setSearchSeed(query);
            setSearchOpen(true);
          }
          track(EVENTS.SIGNUP_SEARCH_RESUMED, { query_length: query.length, opened: match ? 'title' : 'search' });
        });
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [user?.id, openPanel]);
  usePendingReferral({ user });

  // Auto-dismiss the save confirmation toast
  useEffect(() => {
    if (!saveToast) return;
    const t = setTimeout(() => setSaveToast(null), 4500);
    return () => clearTimeout(t);
  }, [saveToast]);

  const refreshProfile = useCallback(() => {
    if (user?.id) loadProfile(user.id);
  }, [user, loadProfile]);

  // Density, card style and sidebar order. Held here, once, so the sidebar,
  // Home and Settings all read and change the same value.
  const uiPrefs = useShallowStable(useUiPrefs({ userId: user?.id, saved: profile?.ui_prefs, onPersisted: refreshProfile }));

  // What every useApp() reader gets. One object until something in it changes:
  // built inline it was new on every render of this component (a toast, the
  // search box opening, the once-a-minute session tick), and each of those
  // redrew every reader in the app.
  const ctx = useMemo(() => ({
    user,
    profile,
    themeMode,
    themeFamily,
    setThemeMode,
    setThemeFamily,
    premiumThemes,
    premiumExtras,
    openPanel,
    closePanel,
    openSearch,
    navigateTo,
    watchlist,
    privateNotes,
    watching,
    history,
    accountValue,
    reminders,
    topLists,
    favorites,
    customLists,
    refreshProfile,
    uiPrefs,
    screenReadOnly,
    planAccess,
  }), [
    user, profile, themeMode, themeFamily, setThemeMode, setThemeFamily, premiumThemes, premiumExtras,
    openPanel, closePanel, openSearch, navigateTo, watchlist, privateNotes, watching, history,
    accountValue, reminders, topLists, favorites, customLists, refreshProfile, uiPrefs, screenReadOnly, planAccess,
  ]);

  if (loading) {
    return (
      <div className="app-boot-loader">
        <PlotLoader />
      </div>
    );
  }

  return (
    <AppContext.Provider value={ctx}>
      <ArtworkProvider userId={user?.id ?? null} premium={premiumExtras === true}>
      {/* panelOpen drops on the first frame of the close animation so the
          content column and the outgoing panel travel together. */}
      <AppShell
        currentView={currentView}
        navigateTo={navigateTo}
        profile={profile}
        user={user}
        panelOpen={!!panelItem && !panelClosing}
      >
        <Outlet />
      </AppShell>

      {/* Open state lives here, so Cmd/Ctrl+K pressed before the code has
          arrived still opens the box the moment it does. */}
      {searchOpen && (
        <LazyOverlay onFail={closeSearch}>
          <SearchPalette onClose={closeSearch} initialQuery={searchSeed} />
        </LazyOverlay>
      )}

      {savePrompt && !screenReadOnly && (
        <SaveRecommendationPrompt
          {...savePrompt}
          watchlist={watchlist}
          onClose={() => setSavePrompt(null)}
          onSaved={handleSaveResult}
          onChooseList={() => {
            const { itemId, itemType } = savePrompt;
            setSavePrompt(null);
            openPanel(itemId, itemType, 'editorial_save', { initialListOpen: true });
          }}
        />
      )}

      {panelItem && panelItem.type === 'collection' && (
        <LazyOverlay onFail={closePanel}>
          <CollectionPanel
            collectionId={panelItem.id}
            closing={panelClosing}
            onClose={closePanel}
          />
        </LazyOverlay>
      )}

      {panelItem && panelItem.type === 'person' && (
        <LazyOverlay onFail={closePanel}>
          <PersonPanel
            personId={panelItem.id}
            closing={panelClosing}
            onClose={closePanel}
          />
        </LazyOverlay>
      )}

      {panelItem && panelItem.type !== 'collection' && panelItem.type !== 'person' && (
        <Suspense fallback={null}>
          <TitleStageB
            itemId={panelItem.id}
            itemType={panelItem.type}
            initialListOpen={panelItem.initialListOpen}
            closing={panelClosing}
            onClose={closePanel}
            onBrowse={handleBrowse}
          />
        </Suspense>
      )}

      {saveToast && (
        <SaveToast toast={saveToast} onClose={() => setSaveToast(null)} />
      )}

      <UndoToast />
      {removeAsk && (
        <ConfirmModal
          title={FREE_PLAN.removeAsk.title}
          message={FREE_PLAN.removeAsk.message}
          confirmLabel={COMMON.remove}
          danger
          onConfirm={() => { removeAsk.resolve(true); }}
          onClose={() => { removeAsk.resolve(false); setRemoveAsk(null); }}
        />
      )}
      <NoticeToast />
      <Suspense fallback={null}><TrialStageBChoice userId={user?.id} isPremium={profile ? isPremiumProfile(profile) : null} currentView={currentView} onboarded={profile?.onboarding_complete === true} dismissed={uiPrefs.prefs.freeTypeQuestionDismissed} onDismiss={uiPrefs.putFreeTypeQuestionAway} /></Suspense>
      <EpisodeAlertsPrompt userId={user?.id} />
      <StreakToast />
      {PERSON_ALERTS_ENABLED && <FollowToastHost />}
      <ShareCardHost />

      {tzBanner && (
        <TimezoneBanner
          deviceTz={tzBanner.deviceTz}
          onUpdate={handleTzUpdate}
          onDismiss={handleTzDismiss}
        />
      )}
      </ArtworkProvider>
    </AppContext.Provider>
  );
}
