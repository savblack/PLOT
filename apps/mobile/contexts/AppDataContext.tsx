import { usePrivateNotes } from '@plot/core/usePrivateNotes.js';
import { ArtworkProvider } from '@plot/core/useUserArtwork.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useSimklAutoSync } from '@plot/core/simklSync.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { premiumExtrasOn, premiumExtrasStatus, premiumLooksOn, screenReadOnly as isScreenReadOnly, type FreePlan, type PremiumExtrasStatus, type TypeAccess } from '@plot/core/freeType.js';
/**
 * App-wide user data — mirrors web's AppProvider (src/App.jsx): the shared
 * core hooks are instantiated ONCE here and every screen consumes them via
 * useAppData(). Data loads once after login; navigating between screens never
 * refetches or shows a loading screen (mutations update the shared state).
 */
import { createContext, useContext, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { setRemovalAsker } from '@plot/core/undo.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { COMMON } from '@plot/core/copy/common.js';
import { shouldRecheckAccountSession, useAccountSession } from '@plot/core/accountSession.js';
import { useAccountValue } from '@plot/core/useAccountValue.js';
import { premiumTrialPromptKey, PREMIUM_TRIAL_PROMPT_SEEN } from '@plot/core/premiumTrialPrompt.js';
import { readStorage } from '../lib/storage';
import { track } from '../lib/analytics';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useWatchlist } from '../hooks/useWatchlist';
import { useWatching } from '../hooks/useWatching';
import { useFavorites } from '../hooks/useFavorites';
import { useCustomLists } from '../hooks/useCustomLists';
import { useTopLists } from '../hooks/useTopLists';
import { useHistory } from '../hooks/useHistory';
import { SHOW_SHARED_LISTS } from '../lib/launchFeatures';
import { TOP_FIVE_ENABLED } from '@plot/core/features.js';

const readPromptSeen = async (id: string) => (await readStorage(premiumTrialPromptKey(id))) === PREMIUM_TRIAL_PROMPT_SEEN;

interface AppData {
  userId: string | null;
  user: any;
  profile: any;
  refreshProfile: () => void;
  privateNotes: ReturnType<typeof usePrivateNotes>;
  watchlist: any;
  watching: any;
  favorites: any;
  customLists: any;
  topLists: any;
  history: any;
  accountValue: { titleCount: number | null; sessionCount: number | null; feltValue: boolean; importRefreshReady: boolean };
  /** Their free plan keeps Books, Games or Anime: movie and TV controls that add or
   *  change are hidden, because the database refuses them. Removing stays.
   *  Always false while MEDIA_CATALOG_ENABLED is off. */
  screenReadOnly: boolean;
  /** What each of their free plan's media can do (typeAccess): 'full' or 'read_only'. */
  planAccess: TypeAccess;
  /** Premium's extras (themes, the app icon) are on: a member, or inside the
   *  first 14 days (@plot/core/freeType.js premiumExtrasOn, as web's App.jsx).
   *  null while the profile or the plan is still loading. */
  premiumExtras: boolean | null;
  /** Premium themes and the app icon: premiumExtras, plus the rule they
   *  followed before the 14 days of everything begin on 1 Jan 2027
   *  (@plot/core/freeType.js premiumLooksOn). */
  premiumLooks: boolean | null;
  /** The same, with "the 14 days are over" told apart from "not known"
   *  (premiumExtrasStatus). Only 'ended' clears a saved Premium theme or icon. */
  premiumStatus: PremiumExtrasStatus;
  /** useFreePlan's read, shared so Home's hints do not read it again. */
  freePlan: FreePlan | null;
  freePlanPending: boolean;
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ children, initialUser = null }: {
  children: ReactNode;
  /** The session's user, when the root layout already has it (useCurrentUser). */
  initialUser?: { id: string } | null;
}) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [sessionActivityAt, setSessionActivityAt] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const foreground = state === 'active';
      setActive(foreground);
      if (foreground) setSessionActivityAt(Date.now());
    });
    return () => subscription.remove();
  }, []);
  const { userId, user, profile, refreshProfile } = useCurrentUser(initialUser);
  // The account whose sessions are counted: none until its profile has loaded.
  const sessionUserId = profile?.id === userId ? userId : null;
  const sessionTimezone = profile?.timezone;
  // The minute tick exists so useAccountSession can notice a session boundary
  // (30 minutes, or a new local day) while the app stays open. Setting state
  // every minute re-rendered this provider, and with it every screen reading
  // the context. So the tick asks the same question the hook will ask, and
  // only changes state when the answer is yes. The ref follows the hook's own
  // "last check" (same rule, same inputs, same moments).
  const sessionCheck = useRef<{ userId: string | null; at: number | null }>({ userId: null, at: null });
  useEffect(() => {
    if (!active || !sessionUserId) return undefined;
    const due = (now: number) => {
      const previous = sessionCheck.current.userId === sessionUserId ? sessionCheck.current.at : null;
      if (!shouldRecheckAccountSession(previous, now, sessionTimezone || 'UTC')) return false;
      sessionCheck.current = { userId: sessionUserId, at: now };
      return true;
    };
    // The hook checks for itself when these inputs change. Only note the time.
    due(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      if (due(now)) setSessionActivityAt(now);
    }, 60_000);
    return () => clearInterval(timer);
  }, [active, sessionUserId, sessionTimezone]);
  const { access, plan: freePlan, pending: freePlanPending } = useFreePlan({ userId, isPremium: profile ? isPremiumProfile(profile) : null });
  const planAccess = access;
  const premiumExtras: boolean | null = userId
    ? premiumExtrasOn(profile ? isPremiumProfile(profile) : null, freePlan, { planPending: freePlanPending })
    : false;
  const premiumLooks: boolean | null = userId
    ? premiumLooksOn(profile ? isPremiumProfile(profile) : null, freePlan, { planPending: freePlanPending })
    : false;
  const premiumStatus: PremiumExtrasStatus = userId
    ? premiumExtrasStatus(profile ? isPremiumProfile(profile) : null, freePlan, { planPending: freePlanPending })
    : 'unknown';
  const screenReadOnly = isScreenReadOnly(access);
  // That account cannot put a removed title back (Undo would be an add), so
  // it is asked before a removal instead. Core calls the asker (undo.js).
  useEffect(() => {
    if (!screenReadOnly) return undefined;
    setRemovalAsker(() => new Promise<boolean>((resolve) => {
      Alert.alert(FREE_PLAN.removeAsk.title, FREE_PLAN.removeAsk.message, [
        { text: COMMON.cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: COMMON.remove, style: 'destructive', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    }));
    return () => setRemovalAsker(null);
  }, [screenReadOnly]);
  // Premium: bring new Simkl watches in when Plot opens or comes back on screen.
  useSimklAutoSync({ userId, isPremium: !!profile && profile.id === userId && isPremiumProfile(profile), track });
  const watchlist   = useWatchlist(userId);
  const privateNotes = usePrivateNotes(userId);
  const watching    = useWatching(userId);
  const favorites   = useFavorites(userId, { watching, watchlist });
  const customLists = useCustomLists(userId, { includeShared: SHOW_SHARED_LISTS });
  // Top 5 is hidden with TOP_FIVE_ENABLED (@plot/core/features.js): not read while off.
  const topLists    = useTopLists(TOP_FIVE_ENABLED ? userId : null);
  const history     = useHistory(userId);
  const sessionCount = useAccountSession(sessionUserId, sessionTimezone, active, sessionActivityAt);
  const accountValue = useAccountValue({
    userId, watchlist, watching, history, sessionCount,
    readPromptSeen,
  });

  // Same fields as before. Several of these hooks still hand back a new
  // object on every render, so this only holds the value steady between
  // renders once they are memoised at the source (packages/core).
  const value = useMemo<AppData>(
    () => ({ userId, user, profile, refreshProfile, privateNotes, watchlist, watching, favorites, customLists, topLists, history, accountValue, screenReadOnly, planAccess, premiumExtras, premiumLooks, premiumStatus, freePlan, freePlanPending }),
    [userId, user, profile, refreshProfile, privateNotes, watchlist, watching, favorites, customLists, topLists, history, accountValue, screenReadOnly, planAccess, premiumExtras, premiumLooks, premiumStatus, freePlan, freePlanPending],
  );

  return (
    <AppDataContext.Provider value={value}>
      <ArtworkProvider userId={userId} premium={premiumExtras === true}>
        {children}
      </ArtworkProvider>
    </AppDataContext.Provider>
  );
}

/** For components that also render outside the app shell (Storybook). Null there. */
export function useOptionalAppData(): AppData | null {
  return useContext(AppDataContext);
}

export function useAppData(): AppData {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
