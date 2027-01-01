import { EVENTS } from '@plot/core/analyticsEvents.js';

/**
 * Single entry point for product analytics.
 *
 * Why this module exists:
 *  - Event names live in one frozen place, so they can't drift across call sites.
 *  - A thrown analytics error can never break the surrounding UX (all wrapped).
 *
 * First-touch acquisition attribution (utm_source / referrer / src) is attached
 * globally via PostHog super properties — registered once in main.jsx from
 * utils/attribution.js — so every event captured here already carries it. There
 * is intentionally no per-call attribution merge.
 *
 * posthog-js is dynamically imported in main.jsx (it's the largest chunk in the
 * app) so it isn't ready the instant the app renders. Calls made before then are
 * queued here and replayed in order once _setPostHogClient() hands us the real
 * client. If analytics is off for this visitor that never happens, and the
 * calls are dropped instead (_setAnalyticsBlocked).
 */
let posthogClient = null;
const pendingCalls = [];
let blocked = false;

function withPostHog(fn) {
  // A no given after analytics had started (Settings, the privacy page,
  // another tab): the client exists, and nothing more goes through it.
  if (blocked) return;
  if (posthogClient) {
    try { fn(posthogClient); } catch { /* analytics must never break UX */ }
  } else {
    pendingCalls.push(fn);
  }
}

/**
 * main.jsx sets this while the visitor has said no to analytics, or has not
 * been asked yet in a region where they must be (see
 * @plot/core/analyticsConsent.js). Calls made meanwhile are dropped rather
 * than queued, so nothing someone did before saying yes is sent afterwards.
 * @param {boolean} next
 */
export function _setAnalyticsBlocked(next) {
  blocked = Boolean(next);
  if (blocked) pendingCalls.length = 0;
  // A client that is already running also captures by itself (page views,
  // clicks, session recordings), so it is told directly. Opting out is
  // PostHog's own stop for all of those; opting back in undoes it.
  if (!posthogClient) return;
  try {
    if (blocked) {
      posthogClient.opt_out_capturing();
      posthogClient.stopSessionRecording?.();
    } else if (posthogClient.has_opted_out_capturing?.()) {
      posthogClient.opt_in_capturing();
    }
  } catch { /* analytics must never break UX */ }
}

export function _setPostHogClient(client) {
  posthogClient = client;
  // The answer became no while posthog-js was still loading.
  if (blocked) { try { client.opt_out_capturing(); } catch { /* analytics must never break UX */ } }
  const queued = pendingCalls.splice(0, pendingCalls.length);
  queued.forEach(fn => { try { fn(client); } catch { /* analytics must never break UX */ } });
}
// Event names are shared with mobile via @plot/core/analyticsEvents.js.
// Re-exported so existing `EVENTS` imports from this module keep working.
export { EVENTS };

export function track(event, props, options) {
  withPostHog(ph => ph.capture(event, props, options));
}

// The Supabase user id is the only identifier sent. Until 2026-10-14 the
// email address rode along as a person property, which made PostHog the one
// third party holding PII for every account while everything else stays
// pseudonymous. Person properties that are not PII go through setPersonProps.
export function identifyUser(id) {
  if (!id) return;
  withPostHog(ph => ph.identify(id));
}

/**
 * Attach properties to the current person (e.g. is_premium) so events stay
 * segmentable in PostHog without threading traits through every capture.
 */
export function setPersonProps(props) {
  if (!props || typeof props !== 'object') return;
  withPostHog(ph => ph.setPersonProperties(props));
}

/**
 * Drop the current identity. Called on deliberate sign-out so the next person
 * to use this browser starts as a new anonymous user instead of inheriting the
 * previous one's person profile. Mirrors resetAnalytics in mobile's analytics.ts.
 */
export function resetAnalytics() {
  withPostHog(ph => ph.reset());
}

export function captureException(error, props) {
  withPostHog(ph => ph.captureException(error, props));
}

/*
 * Activation is no longer computed here.
 *
 * markActivated() used to fire EVENTS.ACTIVATED once per browser, guarded by a
 * `plot_activated` localStorage key. That guard was scoped to the browser but
 * the question is about the person, so it was wrong three ways at once: it
 * re-fired for the same user on a new device, it never fired for anyone who
 * existed before it shipped, and because sign-out never cleared it, a second
 * user on a shared browser could never activate. In practice it just mirrored
 * onboarding_completed.
 *
 * "First ever" is a question about a person's whole history, which a single
 * browser cannot answer. It is now defined in PostHog as the cohort "Activated
 * (committed action)": performed the "Committed action (Tier 2)" action at
 * least once. Person-scoped, retroactive, and correct across devices.
 *
 * Nothing replaces this function. The committed-action events it was derived
 * from already fire from the core seams in main.jsx.
 */
