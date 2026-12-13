/**
 * Single entry point for product analytics on mobile — the counterpart to
 * apps/web/src/lib/analytics.js, with the same call surface (track /
 * identifyUser / setPersonProps) so instrumentation reads the
 * same on both platforms.
 *
 * Event *names* are shared via @plot/core/analyticsEvents.js; only the
 * transport differs (posthog-react-native here, posthog-js on web).
 *
 * Two properties carried over from web:
 *  - A thrown analytics error can never break the surrounding UX (all wrapped).
 *  - The SDK initialises asynchronously, so calls made before it's ready are
 *    queued here and replayed in order once init() resolves.
 *
 * Deliberately unlike web:
 *  - No interaction autocapture. There's no DOM to autocapture, so the curated
 *    track() calls are the only user-action events mobile emits.
 *  - Screen views are sent by hand, not by the SDK. Its `captureScreens`
 *    option needs the navigation container, which expo-router does not expose,
 *    so app/_layout.tsx reads the route from useSegments() and calls
 *    trackScreenView() below. That sends PostHog's standard `$screen` event
 *    (web's counterpart is `$pageview`). The name is the route pattern
 *    (`/u/[username]`), never the filled-in path: see lib/screenName.js.
 *  - No cross-subdomain cookie. That exists on web to stitch
 *    theplot.tv → app.theplot.tv into one funnel; a native app has no such
 *    hand-off, so mobile users are their own distinct_id until identify().
 *
 * NOTE: posthog-react-native still captures app lifecycle events on its own —
 * `captureAppLifecycleEvents` defaults to true, which is where "Application
 * Opened" / "Became Active" / "Backgrounded" / "Installed" / "Updated" come
 * from. They're the standard mobile DAU + retention signal, so they're left
 * on, but they are the highest-volume thing this file produces: Became Active
 * and Backgrounded fire on every task switch, not just cold starts. Pass
 * `captureAppLifecycleEvents: false` below if that ever matters for the
 * PostHog free-tier event budget.
 */
import PostHog from 'posthog-react-native';
import { AppState, Platform } from 'react-native';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { createScreenTracker } from './screenName';
import { loadAnalyticsChoice, onAnalyticsChoice, type AnalyticsChoiceState } from './analyticsConsent';

export { EVENTS };

// PostHog only accepts JSON-serialisable property values, and doesn't re-export
// its own type from the RN entrypoint — so mirror the constraint here rather
// than widening to Record<string, unknown> and casting at every call.
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type AnalyticsProps = Record<string, Json>;

const token = process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN;
// Same reverse proxy as every web surface. A native app is immune to browser
// extension blockers but not to DNS-level ones, and one host across all five
// surfaces means the ingest endpoint moves in a single place.
const host  = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://a.theplot.tv';

let client: PostHog | null = null;
const pendingCalls: ((ph: PostHog) => void)[] = [];
// True once the person's answer is known to be no, or is still open in a
// region where they must be asked first (lib/analyticsConsent.ts). Calls made
// meanwhile are dropped, not queued: nothing done before a yes is sent after it.
let blocked = false;

function withPostHog(fn: (ph: PostHog) => void) {
  if (blocked) return;
  if (client) {
    try { fn(client); } catch { /* analytics must never break UX */ }
  } else {
    pendingCalls.push(fn);
  }
}

/**
 * Native has no hostname to allowlist the way the browser surfaces do (see
 * apps/web/src/utils/analyticsHost.js), so __DEV__ is the equivalent gate: a
 * simulator running `expo start` must not report into the one production
 * PostHog project. `apps/mobile/.env.example` has always said to leave the
 * token blank in dev, but the real local .env has it filled in, so convention
 * alone was not holding. EXPO_PUBLIC_POSTHOG_FORCE=1 is the deliberate-testing escape hatch,
 * mirroring VITE_PUBLIC_POSTHOG_FORCE on web.
 */
function analyticsAllowed() {
  if (process.env.EXPO_PUBLIC_POSTHOG_FORCE === '1') return true;
  return !(typeof __DEV__ !== 'undefined' && __DEV__);
}

/**
 * Called once from app/_layout.tsx. Safe to call when no token is configured:
 * it just leaves the queue unflushed, so every track() is a silent no-op
 * (which is what we want in dev and in CI).
 *
 * Nothing starts here. The SDK is only created once the person's answer
 * allows it: straight away outside the EU, the EEA, the UK and Switzerland
 * unless they turned analytics off, and only after "Allow" inside them. Until
 * the stored answer has been read, calls wait in the queue; they are sent if
 * the answer is yes and thrown away if it is not.
 */
let initStarted = false;
export function initAnalytics() {
  if (initStarted || !token || !analyticsAllowed()) return;
  initStarted = true;
  onAnalyticsChoice(applyAnalyticsChoice);
  void loadAnalyticsChoice().then(applyAnalyticsChoice);
}

/** Start, resume or stop PostHog to match the person's answer. */
function applyAnalyticsChoice(state: AnalyticsChoiceState) {
  if (!state.loaded) return;
  if (!state.enabled) {
    blocked = true;
    pendingCalls.length = 0;
    // Already running (the Settings switch was turned off): stop sending and
    // drop the identity. optOut() is remembered by the SDK across launches.
    if (client) {
      const running = client;
      try {
        running.reset();
        void running.optOut().catch(() => { /* analytics must never break UX */ });
      } catch { /* analytics must never break UX */ }
    }
    return;
  }
  blocked = false;
  if (client) {
    const resumed = client;
    try {
      void resumed.optIn()
        // reset() on the way out cleared the super properties; keep platform.
        .then(() => resumed.register({ platform: Platform.OS }))
        .catch(() => { /* analytics must never break UX */ });
    } catch { /* analytics must never break UX */ }
    return;
  }
  startClient();
}

function startClient() {
  if (client || !token) return;
  try {
    const ph = new PostHog(token, { host });
    // A no from an earlier launch is persisted inside the SDK. This yes is
    // newer, so clear it.
    try { void ph.optIn().catch(() => { /* analytics must never break UX */ }); }
    catch { /* analytics must never break UX */ }
    // Super property so every mobile event (signup, onboarding, gate hits)
    // carries platform: 'ios' | 'android', matching platform: 'web' on web.
    // register() goes through the same init queue as capture(), so it is
    // applied before the queued calls replayed below.
    try { void ph.register({ platform: Platform.OS }).catch(() => { /* analytics must never break UX */ }); }
    catch { /* analytics must never break UX */ }
    client = ph;
    const queued = pendingCalls.splice(0, pendingCalls.length);
    queued.forEach(fn => { try { fn(ph); } catch { /* analytics must never break UX */ } });
    installGlobalErrorHandlers();
    installScreenResumeListener();
  } catch {
    // A failed analytics init must not stop the app booting.
  }
}

/**
 * Send uncaught errors and unhandled promise rejections to PostHog Error
 * Tracking.
 *
 * Web gets this from posthog-js's `capture_exceptions`. posthog-react-native
 * has no equivalent option — it ships captureException and an ErrorBoundary and
 * nothing else — so until it does, the two platforms only report the same
 * things if this is wired by hand.
 *
 * What was missing: components/ErrorBoundary.tsx catches errors thrown during
 * React rendering. It cannot see a throw from an event handler, a `.then()`, a
 * timer, or anything native, which is where most real crashes live. Those were
 * reaching the user as a dead app and PostHog as silence.
 *
 * Called from initAnalytics(), so it inherits the same gate: never in dev,
 * never without a token.
 */
function installGlobalErrorHandlers() {
  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler: (cb: (error: unknown, isFatal?: boolean) => void) => void;
    };
    HermesInternal?: {
      enablePromiseRejectionTracker?: (options: {
        allRejections: boolean;
        onUnhandled: (id: number, rejection: unknown) => void;
      }) => void;
    };
  };

  // Uncaught JS errors. Chain rather than replace: RN's own handler is what
  // shows the red box in dev and reports the fatal to the native crash
  // handler, and swallowing it would trade one blind spot for another.
  try {
    const previous = g.ErrorUtils?.getGlobalHandler?.();
    g.ErrorUtils?.setGlobalHandler?.((error, isFatal) => {
      try {
        captureException(error, { fatal: !!isFatal, source: 'global_handler' });
        // A fatal is the app's last moment — the batch queue would die with it,
        // so push it now. Fire and forget: awaiting here would delay the red
        // box, and the process is going away regardless.
        if (isFatal) client?.flush?.().catch(() => { /* nothing left to do */ });
      } catch { /* analytics must never break the crash path */ }
      previous?.(error, isFatal);
    });
  } catch { /* ErrorUtils is RN-internal; never let its absence break boot */ }

  // Unhandled promise rejections. On Hermes, RN installs this tracker only
  // under __DEV__ (Libraries/Core/polyfillPromise.js), and analytics only run
  // when __DEV__ is false — so in every build this touches, nothing else has
  // claimed it and there is no dev behaviour to clobber.
  try {
    g.HermesInternal?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (_id, rejection) => {
        try {
          captureException(rejection, { fatal: false, source: 'unhandled_rejection' });
        } catch { /* analytics must never break UX */ }
      },
    });
  } catch { /* not Hermes, or the API moved — no rejection tracking, no crash */ }
}

export function track(event: string, props?: AnalyticsProps) {
  withPostHog(ph => ph.capture(event, props));
}

export function identifyUser(id?: string | null, traits?: AnalyticsProps) {
  if (!id) return;
  withPostHog(ph => ph.identify(id, traits));
}

/**
 * Drop the identified user on sign-out so the next person to use the device
 * starts as a fresh anonymous distinct_id rather than inheriting the previous
 * account's identity. Web gets this for free by clearing its cookie on logout;
 * a native app persists the id until told otherwise.
 */
export function resetAnalytics() {
  withPostHog(ph => {
    ph.reset();
    // reset() clears registered super properties too; keep platform.
    void ph.register({ platform: Platform.OS }).catch(() => { /* analytics must never break UX */ });
  });
}

/**
 * Attach properties to the current person (e.g. is_premium) so events stay
 * segmentable in PostHog without threading traits through every capture.
 */
export function setPersonProps(props?: AnalyticsProps) {
  if (!props || typeof props !== 'object') return;
  withPostHog(ph => ph.identify(undefined, props));
}

export function captureException(error: unknown, props?: AnalyticsProps) {
  withPostHog(ph => ph.captureException(error, props));
}

// One `$screen` per change of screen: see createScreenTracker for what does
// and does not count. posthog.screen() also registers `$screen_name` on the
// client until the next reset(), so every later event (an `$exception`
// included) says which screen it happened on. That is one more reason the
// name must stay a pattern.
const screens = createScreenTracker({
  send: (name: string) => withPostHog(ph => {
    void ph.screen(name).catch(() => { /* analytics must never break UX */ });
  }),
});

/**
 * Report the screen on show. Called from app/_layout.tsx with the name from
 * screenNameFromSegments(); null (no screen, or one about to be redirected
 * away from) is ignored. Safe to call on every render: repeats send nothing.
 */
export function trackScreenView(name: string | null) {
  screens.view(name);
}

/**
 * Tell the screen tracker when the app leaves and returns, so a return after
 * the session window re-sends the screen the person came back to. Only
 * 'background' counts as leaving: iOS reports 'inactive' for Control Centre,
 * the app switcher and system prompts, with the app still on screen.
 *
 * Called from initAnalytics(), so it inherits the same gate: never in dev,
 * never without a token.
 */
function installScreenResumeListener() {
  try {
    AppState.addEventListener('change', state => {
      if (state === 'background') screens.background();
      else if (state === 'active') screens.foreground();
    });
  } catch { /* analytics must never break UX */ }
}

/**
 * Track a Keychain/Keystore failure (reliability gate). `code` is a short
 * sanitized slug — never the error message or the stored value.
 */
export function trackKeychainError(operation: 'read' | 'write' | 'delete', code: string) {
  track(EVENTS.KEYCHAIN_ERROR, { operation, code });
}

/*
 * Activation is no longer computed here. See the matching note in
 * apps/web/src/lib/analytics.js: the old `plot_activated` guard answered a
 * question about the person using state scoped to one install, so it re-fired
 * on a new device, never fired for anyone who predated it, and survived sign
 * out. It is now the PostHog cohort "Activated (committed action)", built on
 * the "Committed action (Tier 2)" action — person-scoped and retroactive.
 */
