import { useBroadcastPreferences } from '@plot/core/useBroadcastPreferences.js';
import { usePrivateNotes } from '@plot/core/usePrivateNotes.js';
import { ArtworkProvider } from '@plot/core/useUserArtwork.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { screenReadOnly as isScreenReadOnly } from '@plot/core/freeType.js';
/**
 * App-wide user data — mirrors web's AppProvider (src/App.jsx): the shared
 * core hooks are instantiated ONCE here and every screen consumes them via
 * useAppData(). Data loads once after login; navigating between screens never
 * refetches or shows a loading screen (mutations update the shared state).
 */
import { createContext, useContext, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { setRemovalAsker } from '@plot/core/undo.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { COMMON } from '@plot/core/copy/common.js';
import { useAccountSession } from '@plot/core/accountSession.js';
import { useAccountValue } from '@plot/core/useAccountValue.js';
import { premiumTrialPromptKey, PREMIUM_TRIAL_PROMPT_SEEN } from '@plot/core/premiumTrialPrompt.js';
import { readStorage } from '../lib/storage';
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
  broadcastPreferences: ReturnType<typeof useBroadcastPreferences>;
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
  /** Their free plan keeps Books or Games: movie and TV controls that add or
   *  change are hidden, because the database refuses them. Removing stays.
   *  Always false while MEDIA_CATALOG_ENABLED is off. */
  screenReadOnly: boolean;
}

const AppDataContext = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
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
  const { userId, user, profile, refreshProfile } = useCurrentUser();
  useEffect(() => {
    if (!active || !userId) return undefined;
    const timer = setInterval(() => setSessionActivityAt(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [active, userId]);
  const { access } = useFreePlan({ userId, isPremium: profile ? isPremiumProfile(profile) : null });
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
  const broadcastPreferences = useBroadcastPreferences(userId);
  const watchlist   = useWatchlist(userId);
  const privateNotes = usePrivateNotes(userId);
  const watching    = useWatching(userId);
  const favorites   = useFavorites(userId, { watching, watchlist });
  const customLists = useCustomLists(userId, { includeShared: SHOW_SHARED_LISTS });
  // Top 5 is hidden with TOP_FIVE_ENABLED (@plot/core/features.js): not read while off.
  const topLists    = useTopLists(TOP_FIVE_ENABLED ? userId : null);
  const history     = useHistory(userId);
  const sessionCount = useAccountSession(profile?.id === userId ? userId : null, profile?.timezone, active, sessionActivityAt);
  const accountValue = useAccountValue({
    userId, watchlist, watching, history, sessionCount,
    readPromptSeen,
  });

  return (
    <AppDataContext.Provider value={{ broadcastPreferences, userId, user, profile, refreshProfile, privateNotes, watchlist, watching, favorites, customLists, topLists, history, accountValue, screenReadOnly }}>
      <ArtworkProvider userId={userId} premium={!!profile && isPremiumProfile(profile)}>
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
