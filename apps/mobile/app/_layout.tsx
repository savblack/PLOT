import '../lib/configureCore'; // MUST be first: injects Expo env into shared core before any data call
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { readPremiumEntitlement, withEntitlement } from '@plot/core/billing.js';
import { Slot, useRouter, useSegments } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import ErrorBoundary from '../components/ErrorBoundary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { supabase } from '../lib/supabase';
import { markSignedInBefore } from '../lib/signedInBefore';
import { setTmdbRegion } from '../lib/tmdb';
import { setUserTimezone } from '@plot/core/date.js';
import { personPropsFromProfile } from '@plot/core/analyticsEvents.js';
import { touchLastSeen } from '@plot/core/brevoLifecycleClient.js';
import { onboardingGuardDecision, readOnboardingUntilDecided } from '@plot/core/onboardingGate.js';
import { initAnalytics, identifyUser, resetAnalytics, setPersonProps, trackScreenView } from '../lib/analytics';
import { screenNameFromSegments } from '../lib/screenName';
import { hydrateSectionOpenState } from '../lib/sectionOpenState';
import { clearSnapshots, hydrateSnapshots } from '@plot/core/deviceSnapshot.js';
import { forgetBootProfile, readBootProfile, rememberBootProfile, type CachedBootProfile } from '../lib/bootProfile';
import { consumeTraktState, exchangeTraktCode } from '../hooks/useTraktSync';
import { consumeSimklState, exchangeSimklCode } from '../hooks/useSimklSync';
import { consumeMagicLink } from '../lib/magicLink';
import { ThemeProvider, useTheme } from '../contexts/ThemeContext';
import { AppDataProvider, useAppData } from '../contexts/AppDataContext';
import { OnboardingCompleteContext, OnboardingRefreshContext } from '../contexts/OnboardingContext';
import { MediaPanelProvider, useMediaPanel } from '../contexts/MediaPanelContext';
import MediaPanel from '../components/MediaPanel';
import TitleStageB from '../components/stageB/TitleStageB';
import { STAGE_B_ENABLED } from '../lib/stageB';
import CollectionPanel from '../components/CollectionPanel';
import type { Session } from '@supabase/supabase-js';
import UndoToast from '../components/UndoToast';
import RateToast from '../components/RateToast';
import useRateReminders from '../hooks/useRateReminders';
import NoticeToast from '../components/NoticeToast';
import FreePlanChoice from '../components/FreePlanChoice';
import { EpisodeAlertsPromptController, EpisodeAlertsPromptToast } from '../components/EpisodeAlertsPrompt';
import { FollowToastHost } from '../components/people/FollowControls';
import { PersonAlertsRunner } from '../components/people/PersonAlertsRunner';
import PushHost from '../components/PushHost';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyPendingSignupRefusal } from '@plot/core/lifecycleEmailsStore.js';

function AuthGuard({ session, onboardingComplete }: {
  session: Session | null;
  onboardingComplete: boolean | null;
}) {
  const segments = useSegments();
  const router   = useRouter();
  const { colors } = useTheme();
  const inAuth = segments[0] === '(auth)';
  const inOnboarding = segments[0] === 'onboarding';
  // null onboardingComplete means the profile row has not loaded. That is
  // 'loading', not a new account. The root layout also holds the loader then.
  const decision = onboardingGuardDecision({
    authDecided: true,
    authenticated: !!session,
    profileDecided: onboardingComplete !== null,
    onboardingComplete: onboardingComplete === true,
  });

  useEffect(() => {
    if (decision === 'loading') return;

    if (decision === 'login') {
      if (!inAuth) {
        router.replace('/(auth)');
      }
      return;
    }

    if (decision === 'onboarding') {
      if (!inOnboarding) router.replace('/onboarding/seed');
      return;
    }

    if (inAuth || inOnboarding) router.replace('/(app)');
  }, [decision, inAuth, inOnboarding, router]);

  // Cover the screen we are about to leave so a finished account never sees
  // the setup flow, even for a frame, while the replace runs.
  const cover =
    (decision === 'login' && !inAuth) ||
    (decision === 'onboarding' && !inOnboarding) ||
    (decision === 'app' && (inAuth || inOnboarding));

  // One screen view per screen shown, for every route, from this one place.
  // Nothing is counted while the guard is still deciding or is covering a
  // screen it is about to replace: nobody saw that screen. The name is the
  // route pattern, so the effect does not re-run when only params change.
  const screenName = decision === 'loading' || cover ? null : screenNameFromSegments(segments);
  useEffect(() => {
    trackScreenView(screenName);
  }, [screenName]);

  return (
    <View style={{ flex: 1 }}>
      <Slot />
      {cover ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }} />
      ) : null}
    </View>
  );
}

function RateReminders() {
  useRateReminders();
  return null;
}

function RootMediaPanel() {
  const { state, close } = useMediaPanel();
  if (!state.itemId || !state.itemType) return null;
  if (state.itemType === 'collection') return <CollectionPanel collectionId={state.itemId} onClose={close} />;
  // Stage B's title page (components/stageB/TitleStageB.tsx) takes the panel's place while its switch is on.
  if (STAGE_B_ENABLED) return <TitleStageB itemId={state.itemId} itemType={state.itemType} enter={state.enter} onClose={close} />;
  return <MediaPanel itemId={state.itemId} itemType={state.itemType} onClose={close} />;
}

function ThemeEntitlement({ signedIn }: { signedIn: boolean }) {
  // Premium themes are on for members and during every account's first 14
  // days, and before 1 Jan 2027 by the rule they already followed
  // (@plot/core/freeType.js premiumLooksOn, the same rule as web).
  const { premiumLooks, premiumStatus } = useAppData();
  const { setEntitlement, applyPlanStatus } = useTheme();
  useEffect(() => {
    // Unknown (null) while the profile or the plan is still loading, including
    // a failed read: effectiveFamily keeps a stored Premium family then.
    if (!signedIn) setEntitlement(false);
    else setEntitlement(premiumLooks);
  }, [signedIn, premiumLooks, setEntitlement]);
  useEffect(() => {
    // The 14 days are over without Premium (status 'ended'): a Premium theme
    // goes back to Plot's default and the pick is cleared, not remembered
    // (Savannah, 23 Dec 2026; core themeAfterPlanChange). Never on 'unknown'
    // or 'off'. Only for a signed-in account, so signing out does not wipe
    // this phone's theme.
    if (signedIn) applyPlanStatus(premiumStatus);
  }, [signedIn, premiumStatus, applyPlanStatus]);
  return null;
}

function ThemedStatusBar() {
  const { resolved } = useTheme();
  return <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />;
}

// While the app starts: just the themed background.
function ThemedBlank() {
  const { colors } = useTheme();
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}

type BootProfile = {
  region: string | null;
  timezone: string | null;
  onboarding_complete: boolean | null;
  is_premium: boolean | null;
};

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <RootInner />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function RootInner() {
  const [session,            setSession]            = useState<Session | null>(null);
  const [onboardingComplete, setOnboardingComplete] = useState<boolean | null>(null);
  const [profileReady,       setProfileReady]       = useState(false);
  const [authReady,          setAuthReady]          = useState(false);
  const activeUserIdRef = useRef<string | null>(null);
  const profileGen = useRef(0);
  const profileReadyRef = useRef(false);
  // The finished account this phone remembers, if any (lib/bootProfile.ts).
  const bootProfileRef = useRef<CachedBootProfile | null>(null);

  const [fontsLoaded] = useFonts({
    // Display face: Gabarito static cuts (RN cannot pick a weight axis from a variable font).
    'Gabarito-Bold':           require('../assets/fonts/Gabarito-Bold.ttf'),
    'Gabarito-SemiBold':       require('../assets/fonts/Gabarito-SemiBold.ttf'),
    'DMSans-Regular':          require('../assets/fonts/DMSans-Regular.ttf'),
    'DMSans-Medium':           require('../assets/fonts/DMSans-Medium.ttf'),
    'DMSans-SemiBold':         require('../assets/fonts/DMSans-SemiBold.ttf'),
    // Tabular-digit cuts — see lib/tokens.ts and apps/web/public/fonts/README.md.
    'DMSans-TabularRegular':   require('../assets/fonts/DMSans-TabularRegular.ttf'),
    'DMSans-TabularSemiBold':  require('../assets/fonts/DMSans-TabularSemiBold.ttf'),
  });

  // Load profile to check onboarding status. An empty read is not "new
  // account": the request right after sign-in can go out before the access
  // token is attached, and RLS then returns no row. Keep loading until a row
  // arrives. `revalidate` is a token refresh for an account we already decided.
  const loadProfile = useCallback(async (userId: string, gen: number, mode: 'block' | 'refresh' | 'revalidate') => {
    const result = await readOnboardingUntilDecided(
      async () => {
        // The Premium person property is the entitlement, as on web: the
        // row's badge can outlive a subscription. A failed read keeps the row's.
        const [res, entitled] = await Promise.all([
          supabase
            .from('profiles')
            .select('region, timezone, onboarding_complete, is_premium')
            .eq('id', userId)
            .maybeSingle(),
          readPremiumEntitlement(),
        ]);
        return {
          data: withEntitlement(res.data as BootProfile | null, entitled),
          error: res.error,
        };
      },
      {
        shouldStop: () => profileGen.current !== gen || activeUserIdRef.current !== userId,
        maxAttempts: mode === 'revalidate' ? 1 : Number.POSITIVE_INFINITY,
      },
    );
    if (profileGen.current !== gen || activeUserIdRef.current !== userId || !result.decided) return;
    const data = result.data;
    if (data?.region) setTmdbRegion(data.region);
    // Set alongside the region at boot, before any screen renders a date —
    // AppDataProvider applies it again on its own profile load.
    setUserTimezone(data?.timezone || null);
    setOnboardingComplete(result.onboardingComplete);
    // So the next open of a finished account does not wait for this read.
    bootProfileRef.current = rememberBootProfile(userId, data);
    // Keep the Premium badge on the PostHog person so any event can be segmented by it.
    if (data) {
      setPersonProps(personPropsFromProfile({
        is_premium: data.is_premium === true,
      }));
    }
    profileReadyRef.current = true;
    setProfileReady(true);
  }, []);

  // Re-read the profile on demand. The seed screen awaits this after it writes
  // onboarding_complete, so AuthGuard below never routes off the stale value.
  const refreshOnboarding = useCallback(async () => {
    const userId = activeUserIdRef.current;
    if (!userId) return;
    const gen = ++profileGen.current;
    await loadProfile(userId, gen, 'refresh');
  }, [loadProfile]);

  useEffect(() => {
    // Before the first session check, so nothing captured during boot is lost —
    // calls made before the SDK is ready queue inside lib/analytics.
    initAnalytics();

    // Read every persisted section open/closed state into memory. No screen
    // reads it since the old Library and its folds were deleted (Dec 2026);
    // it goes when core's sectionOpenState.js is retired with it.
    hydrateSectionOpenState();

    let cancelled = false;

    // Session state updates here. The profile read is deferred so it does not
    // run inside onAuthStateChange, where the new access token may not be on
    // the client yet.
    const begin = (next: Session | null) => {
      if (cancelled) return;
      const nextId = next?.user?.id ?? null;
      const prevId = activeUserIdRef.current;
      activeUserIdRef.current = nextId;
      setSession(next);
      if (!nextId) {
        bootProfileRef.current = null;
        forgetBootProfile();
        // Signed out: the copy of their library leaves the phone with them.
        void clearSnapshots();
        resetAnalytics();
        setOnboardingComplete(null);
        profileReadyRef.current = false;
        setProfileReady(false);
        profileGen.current += 1;
        return;
      }
      identifyUser(nextId);
      let mode: 'block' | 'revalidate' = nextId !== prevId || !profileReadyRef.current ? 'block' : 'revalidate';
      const remembered = bootProfileRef.current?.userId === nextId ? bootProfileRef.current : null;
      if (mode === 'block' && remembered) {
        // This phone has already seen this account finish setup, and that
        // never becomes untrue. Open the app now and re-read the row behind
        // it, rather than holding a blank screen for the round trip.
        if (remembered.region) setTmdbRegion(remembered.region);
        setUserTimezone(remembered.timezone);
        setOnboardingComplete(true);
        profileReadyRef.current = true;
        setProfileReady(true);
        mode = 'revalidate';
      } else if (mode === 'block') {
        setOnboardingComplete(null);
        profileReadyRef.current = false;
        setProfileReady(false);
      }
      const gen = ++profileGen.current;
      setTimeout(() => {
        if (!cancelled) loadProfile(nextId, gen, mode);
      }, 0);
    };

    // Initial session check. Both reads are from the phone's own storage, so
    // waiting for the remembered account costs no round trip. If the auth
    // listener below got in first, it found nothing remembered and began the
    // blocking read; this begin() then opens the app and replaces that read.
    Promise.all([supabase.auth.getSession(), readBootProfile()]).then(async ([{ data: { session: next } }, remembered]) => {
      // The copy of this account's library, read into memory before any
      // screen draws so each one can start from it (core deviceSnapshot.js).
      // Also from the phone's own storage: no round trip.
      await hydrateSnapshots(next?.user?.id);
      if (cancelled) return;
      bootProfileRef.current = remembered;
      begin(next);
      setAuthReady(true);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      begin(next);
      // The auth screen opens on Sign up for a fresh install and on Sign in
      // once this device has held a session (app/(auth)/index.tsx reads it).
      if (next?.user) void markSignedInBefore();
    });

    return () => {
      cancelled = true;
      activeUserIdRef.current = null;
      profileGen.current += 1;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  // "Don't email me tips and updates" ticked on the auth screen in the last
  // hour (packages/core/lifecycleEmails.js). One storage read otherwise.
  useEffect(() => {
    if (!session?.user?.id) return;
    void applyPendingSignupRefusal({ userId: session.user.id, store: AsyncStorage });
  }, [session?.user?.id]);

  // Once a day. The RPC no-ops after the first call of the UTC day.
  useEffect(() => {
    if (!session?.user?.id) return;
    void touchLastSeen();
  }, [session?.user?.id]);

  useEffect(() => {
    const handle = async (url: string | null) => {
      if (!url || !/simkl/.test(url)) return;
      const parsed = Linking.parse(url);
      const code = parsed.queryParams?.code as string | undefined;
      const state = parsed.queryParams?.state as string | undefined;
      if (!code || !await consumeSimklState(state)) return;
      try { await exchangeSimklCode(code); } catch (e) { console.warn('[simkl] code exchange failed', e); }
    };
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, []);

  // Magic-link cold starts. The scene delegate puts the URL in launch options,
  // which Linking.getInitialURL() reads, but the router does not, so the
  // callback screen often never mounts.
  useEffect(() => {
    Linking.getInitialURL().then(url => { void consumeMagicLink(url); });
    const sub = Linking.addEventListener('url', ({ url }) => { void consumeMagicLink(url); });
    return () => sub.remove();
  }, []);

  // Trakt OAuth redirect (plot://auth/trakt?code=…) — routing-agnostic: catch
  // any incoming deep link carrying a Trakt code and exchange it for tokens.
  useEffect(() => {
    const handle = async (url: string | null) => {
      if (!url || !/trakt/.test(url)) return;
      const code = Linking.parse(url).queryParams?.code as string | undefined;
      const state = Linking.parse(url).queryParams?.state as string | undefined;
      if (!code) return;
      if (!await consumeTraktState(state)) return;
      try { await exchangeTraktCode(code); } catch (e) { console.warn('[trakt] code exchange failed', e); }
    };
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, []);

  // Just the themed background until the fonts are in and the account is
  // known: Plot draws no loading screen. Signed in but the profile row has not
  // loaded: deciding now would treat them as new. Signed out skips this and
  // goes to the auth screen.
  if (!fontsLoaded || !authReady || (session && !profileReady)) return <ThemedBlank />;

  return (
    <SafeAreaProvider>
      {/* Shared user data — loads once after login; screens navigate instantly */}
      <AppDataProvider key={session?.user.id ?? 'signed-out'} initialUser={session?.user ?? null}>
        <ThemeEntitlement signedIn={!!session?.user} />
        <MediaPanelProvider>
          <PushHost signedIn={!!session?.user} onboardingComplete={onboardingComplete} />
          <ThemedStatusBar />
          <RootMediaPanel />
          <OnboardingCompleteContext.Provider value={onboardingComplete}>
            <OnboardingRefreshContext.Provider value={refreshOnboarding}>
              <AuthGuard session={session} onboardingComplete={onboardingComplete} />
            </OnboardingRefreshContext.Provider>
          </OnboardingCompleteContext.Provider>
          {/* After the navigator so it draws on top. The panel has its own. */}
          <UndoToast />
          <RateToast />
          <RateReminders />
          <NoticeToast />
          <FreePlanChoice />
          <EpisodeAlertsPromptController />
          <EpisodeAlertsPromptToast />
          <FollowToastHost />
          <PersonAlertsRunner />
        </MediaPanelProvider>
      </AppDataProvider>
    </SafeAreaProvider>
  );
}
