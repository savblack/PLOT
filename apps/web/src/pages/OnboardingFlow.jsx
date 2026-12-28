import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { pathAfterOnboarding, peekReturnPath, takeReturnPath } from '../utils/authReturn.js';
import { supabase } from '@plot/core/supabase.js';
import { tmdb } from '@plot/core/tmdb.js';
// This route renders outside the App-shell layout, but reuses a few of its
// classes (onboarding-cta, onboarding-back, search-input-clear). Its named
// import from App.jsx doesn't pull in App's CSS on its own, so import app.css
// explicitly; Vite dedupes it against App's stylesheet.
import '../styles/app.css';
import OnboardingPick5 from './OnboardingPick5.jsx';
import { track, EVENTS } from '../lib/analytics.js';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { detectRegion, detectTimezone, guessRegionFromTimezone } from '@plot/core/regions.js';
import { upsertProfile } from '@plot/core/profile.js';
import { ONBOARDING_PROGRESS, firstNameFromAuthUser } from '@plot/core/onboardingSetup.js';
import { pickProgress, setPick, splitPicks, useOnboardingPickTitles } from '@plot/core/onboardingPick5.js';
import { IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { useImportStart } from '../hooks/useImportStart.js';
import { finishingTouchesKey, serialiseFinishingTouches, startFinishingTouches } from '@plot/core/finishingTouches.js';
import { useWatchlist } from '../hooks/useWatchlist.js';
import { useHistory } from '../hooks/useHistory.js';
import { usePremium } from '../hooks/usePremium.js';
import { takePremiumCheckoutIntent } from '../utils/premiumCheckoutIntent.js';
import { SHOW_PRICING_PAGE } from '../launchFeatures.js';
import { writeOnboardingStash, takeOnboardingStash, clearOnboardingStash } from '../utils/onboardingStash.js';
import { notifyOnboardingCompleted } from '@plot/core/brevoLifecycleClient.js';
import { readStorage, writeStorage } from '../utils/storage.js';
import { clearPremiumTrialPrompt, requestPremiumTrialPrompt } from '@plot/core/premiumTrialPrompt.js';
import { cacheOnboardingComplete } from '../utils/sessionCache.js';
import { isPreviewDeployment } from '../utils/previewDeployment.js';
import { runGuardedExit } from '../utils/onboardingExit.js';
import {
  previousOnboardingComplete,
  readOnboardingUntilDecided,
  shouldTrackOnboardingCompleted,
} from '@plot/core/onboardingGate.js';

const F = ONBOARDING_FLOW;

export default function OnboardingFlow() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  // 'pending' until a profile row says setup is unfinished. A finished account
  // that lands here (a bad redirect, a bookmark) goes home without seeing the
  // flow. Previews skip this so a branch can still open the page directly.
  const previewOnboarding = isPreviewDeployment();
  const [setupGate, setSetupGate] = useState(() => (previewOnboarding ? 'show' : 'pending'));
  // Setup is one step, Pick 5: its import sources open in place, and services
  // are chosen from Home's "Get set up" card.
  const step = 'seed';
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const premium = usePremium(null);
  const watchlist = useWatchlist(user?.id);
  // Pick 5 can answer "Seen it", which is a history write.
  const history = useHistory(user?.id);

  const [region, setRegion] = useState(guessRegionFromTimezone);

  // The picks live in sessionStorage as well as here (utils/onboardingStash.js),
  // so a reload, or the same-tab Trakt fallback coming back as ?import=trakt,
  // starts with them. Continue and Skip clear them.
  const [stash] = useState(() => takeOnboardingStash());
  // Each pick is a title and an answer, want or seen (@plot/core/onboardingPick5.js).
  const [picks, setPicks] = useState(() => stash?.picks ?? []);
  useEffect(() => {
    if (picks.length) writeOnboardingStash({ picks });
    else clearOnboardingStash();
  }, [picks]);
  const pickTitles = useOnboardingPickTitles(tmdb, { active: true });

  // Switching apps. The import itself starts here: a file is uploaded and
  // queued, or an account is connected and queued, and the import-worker
  // carries on in the background (packages/core/importJobs.js). More than one
  // source can be queued; the worker takes them one at a time. A same-tab
  // OAuth round trip comes back as ?import=<source> with the picks stashed.
  const importStart = useImportStart({
    userId: user?.id,
    entry: IMPORT_ENTRY_POINTS.ONBOARDING,
    returnPath: (id) => `/onboarding?import=${id}`,
    onBeforeRedirect: () => writeOnboardingStash({ picks }),
    initialSource: searchParams.get('import') || null,
  });
  const importSource = importStart.source;
  const importJob = importStart.jobs.length > 0 ? importStart.jobs[0] : null;

  const firstName = useMemo(() => firstNameFromAuthUser(user), [user]);

  // Once any exit path fires (Skip, Continue on the last step), ignore further
  // clicks. Set synchronously at the top of the handler so a second tap in the
  // same frame is a no-op. Navigation happens only after the profile write
  // succeeds, so the 10 Nov gate loop cannot start.
  const committedRef = useRef(false);

  /* ── Auth ── */
  useEffect(() => {
    let alive = true;
    const syncUser = (session) => {
      if (!alive) return;
      setUser(session?.user ?? null);
      setAuthLoading(false);
    };
    supabase.auth.getSession().then(({ data: { session } }) => syncUser(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => syncUser(session));
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  /* ── Hold the flow until the profile row says setup is unfinished ── */
  useEffect(() => {
    if (!user || previewOnboarding) return undefined;
    let cancelled = false;
    readOnboardingUntilDecided(
      () => supabase.from('profiles')
        .select('onboarding_complete')
        .eq('id', user.id)
        .maybeSingle(),
      { shouldStop: () => cancelled },
    ).then((read) => {
      if (cancelled || !read.decided) return;
      if (read.onboardingComplete) {
        navigate(takeReturnPath('/home'), { replace: true });
        return;
      }
      setSetupGate('show');
    });
    return () => { cancelled = true; };
  }, [user, previewOnboarding, navigate]);

  /* ── Activation funnel: fire once the flow is actually shown ── */
  const startedRef = useRef(false);
  useEffect(() => {
    if (user && setupGate === 'show' && !startedRef.current) {
      startedRef.current = true;
      track(EVENTS.ONBOARDING_STARTED);
    }
  }, [user, setupGate]);

  const completeStep = (name, { skipped = false } = {}) => {
    track(EVENTS.ONBOARDING_STEP_COMPLETED, { step: ONBOARDING_PROGRESS[name], step_name: name, skipped });
  };

  /* ── Region: timezone guess, refined by IP ── */
  useEffect(() => {
    let alive = true;
    detectRegion({ endpoint: '/api/region' }).then(detected => {
      if (alive) setRegion(detected);
    });
    return () => { alive = false; };
  }, []);

  /* ── Save and finish. Runs from Continue, or from Skip. ── */
  const save = async ({ seeds, seen = [], providers }) => {
    if (!user) return false;
    setSaving(true);
    setSaveError(null);
    // Read before the write. The patch always sets the flag true, so the row
    // that comes back cannot tell us whether this is the first time. The
    // welcome email and the Brevo event both listen for onboarding_completed,
    // and only this first time.
    const prior = await supabase.from('profiles')
      .select('onboarding_complete')
      .eq('id', user.id)
      .maybeSingle();
    const trackCompletion = shouldTrackOnboardingCompleted(previousOnboardingComplete(prior));
    const patch = {
      region,
      timezone: detectTimezone(),
      onboarding_complete: true,
      // Only when they picked some: an empty pick means "every platform",
      // which is what no saved services already means.
      ...(providers.length ? { streaming_providers: providers } : {}),
      // Never overwrite a name with nothing.
      ...(firstName ? { first_name: firstName } : {}),
    };
    const { error } = await upsertProfile({ userId: user.id, patch });
    if (error) {
      // Don't leave for /home on a failed write: ProtectedRoute would bounce
      // straight back here because onboarding_complete never got set.
      setSaving(false);
      setSaveError(F.saveError);
      return false;
    }
    // Home mounts its own auth gate after this route unmounts. Keep its first
    // decision aligned with the completion write while the profile revalidates.
    cacheOnboardingComplete(user.id);
    // Sequential, not Promise.all: addToList's duplicate check reads React
    // state that only advances between awaited turns.
    for (const item of seeds) {
      await watchlist.addToList(item, { source: 'onboarding' });
    }
    // Pick 5's "Seen it" answers. One at a time, for the same reason.
    for (const item of seen) {
      await history.logWatched(item);
    }
    // Home's Finishing touches card starts now (once per account on this device).
    // "Mark where you're up to" reads the watchlist later, not these picks.
    const key = finishingTouchesKey(user.id);
    if (!readStorage(key)) writeStorage(key, serialiseFinishingTouches(startFinishingTouches(Date.now())));
    if (trackCompletion) {
      // After the picks are on the watchlist, so the email sees the current watchlist.
      await notifyOnboardingCompleted();
      track(EVENTS.ONBOARDING_COMPLETED, {
        region,
        seed_titles_added: seeds.length + seen.length,
        seen_titles_added: seen.length,
        services_added: providers.length,
        import_source: importSource,
        skipped: seeds.length + seen.length === 0,
      });
      // The first of the trial prompt's two moments (shown by the app shell).
      requestPremiumTrialPrompt('onboarding');
    }
    setSaving(false);
    return true;
  };

  const exitPath = async () => {
    const plan = SHOW_PRICING_PAGE ? takePremiumCheckoutIntent() : null;
    if (plan) {
      // Already on the way to Checkout: no trial prompt on top of it.
      clearPremiumTrialPrompt();
      const started = await premium.startCheckout(plan, 'premium_signup');
      return started ? null : `/pricing?billing=${plan}`;
    }
    // A link they clicked (the founding-users email, a shared page) wins.
    // Otherwise a source picked here but never started still opens import.
    const importContinuation = importSource && !importJob && importStart.phase !== 'pick'
      ? `/import?source=${importSource}&from=${IMPORT_ENTRY_POINTS.ONBOARDING}`
      : null;
    const remembered = peekReturnPath();
    const path = pathAfterOnboarding({ remembered, importContinuation });
    if (remembered) takeReturnPath('/home');
    return path;
  };

  // ── Skip click tracking (reliability gate) ──
  // response_ms = time from click until handler returns.
  // repeat = true if the same Skip was clicked within 3 s on the same step (rage-click).
  const skipClickRef = useRef({ step: '', time: 0 });
  const trackSkip = async (handler) => {
    const now = performance.now();
    const prev = skipClickRef.current;
    const repeat = prev.step === step && now - prev.time < 3000;
    skipClickRef.current = { step, time: now };
    await handler();
    const response_ms = Math.round(performance.now() - now);
    track(EVENTS.ONBOARDING_SKIP_CLICKED, { step: ONBOARDING_PROGRESS[step], response_ms, repeat });
  };

  // Skip saves nothing: titles already picked on step 1 are forgotten, on
  // purpose (decided 2026-11-16). Mobile's Skip does the same.
  //
  // The profile write must land before we leave this page. Navigating first
  // reopened the 10 Nov loop: Home's gate read a still-false flag and sent
  // the account back here. Instant feedback is the Skip button disabling as
  // soon as save() sets `saving`. A failed write stays here, shows the
  // error, and releases the guard so they can retry.
  const skipToHome = () => {
    runGuardedExit({
      guard: committedRef,
      onStart: () => { clearOnboardingStash(); completeStep(step, { skipped: true }); },
      persist: () => save({ seeds: [], providers: [] }),
      resolvePath: exitPath,
      navigate: (path) => navigate(path, { replace: true }),
    });
  };

  // Pick 5 is the whole of setup. Continue saves the picks and opens
  // Home, where the "Get set up" card asks about services (Figma, "Stage B /
  // Home"). Same guard as finish(): a failed save stays here and can be retried.
  const finishFromPicks = async () => {
    if (committedRef.current) return;
    committedRef.current = true;
    completeStep('seed');
    const { want, seen } = splitPicks(picks);
    const ok = await save({ seeds: want, seen, providers: [] });
    if (!ok) { committedRef.current = false; return; }
    clearOnboardingStash();
    const path = await exitPath();
    if (path) navigate(path, { replace: true });
  };

  // Onboarding shows no loader anywhere: while the
  // account is checked, the page is just its background.
  if (authLoading || !user || setupGate !== 'show') {
    return <div className="app-boot-loader" aria-busy="true" />;
  }

  return (
    <OnboardingPick5
      saving={saving}
      saveError={saveError}
      onSkip={() => trackSkip(skipToHome)}
      onContinue={finishFromPicks}
      titles={pickTitles}
      picks={picks}
      progress={pickProgress(picks, { importQueued: importStart.jobs.length > 0 })}
      onPick={(item, status) => setPicks(prev => setPick(prev, item, status))}
      importStart={importStart}
    />
  );
}
