import { featureOn, KILL_SWITCH_STORAGE_KEY, parseStoredKilled } from '@plot/core/killSwitches.js';

// Each switch below is its launch setting, unless PostHog's kill switch for it
// is on (@plot/core/killSwitches.js). The kill list is the one this browser
// last fetched, read synchronously here so the first render already honours
// it. lib/killSwitches.js refreshes it in the background after start-up.
function readKilled() {
  try {
    return parseStoredKilled(globalThis.localStorage?.getItem(KILL_SWITCH_STORAGE_KEY));
  } catch {
    return [];
  }
}
/** Kill switches in force for this page load. Exported for lib/killSwitches.js. */
export const KILLED_AT_LOAD = readKilled();

// Plex and Trakt rows in Settings. They are a one-off history import, not
// automatic two-way tracking. Free accounts can import. Flip back to false
// to hide the connect rows. The media-sync and trakt-sync functions still
// enforce premium_required on any ongoing sync action.
export const SHOW_MEDIA_SYNC_INTEGRATIONS = true;

// Social sign-in buttons. A button only appears once its provider is actually
// configured, so users never hit one that errors.
//   Google — free: set VITE_SHOW_GOOGLE_LOGIN=true once the Google Cloud OAuth
//     client is created and the Google provider is enabled in Supabase.
//   Apple  — enabled by default now that the Apple service ID + key and both
//     Supabase providers are configured. Set VITE_SHOW_APPLE_LOGIN=false to
//     disable it temporarily in an environment.
// Magic-link sign-in needs no flag — it runs off the existing Supabase email/SMTP.
const GOOGLE_LOGIN_LAUNCHED = import.meta.env.VITE_SHOW_GOOGLE_LOGIN === 'true';
const APPLE_LOGIN_LAUNCHED = import.meta.env.VITE_SHOW_APPLE_LOGIN !== 'false';
export const SHOW_GOOGLE_LOGIN = featureOn('googleLogin', GOOGLE_LOGIN_LAUNCHED, KILLED_AT_LOAD);
export const SHOW_APPLE_LOGIN = featureOn('appleLogin', APPLE_LOGIN_LAUNCHED, KILLED_AT_LOAD);

// The plan preview is public. Upgrade starts Stripe Checkout only when
// billing-availability says this caller may check out. Otherwise the button
// is a waitlist. The server switch is STRIPE_CHECKOUT_ENABLED exactly "true".
const PRICING_PAGE_LAUNCHED = true;
export const SHOW_PRICING_PAGE = featureOn('pricingPage', PRICING_PAGE_LAUNCHED, KILLED_AT_LOAD);

// Watch together (Premium): collaborative sessions, /together routes, adding
// people to shared lists. Off by default while the feature is being evaluated
// for removal. Set VITE_SHOW_WATCH_TOGETHER=true in .env to restore it
// locally. Mobile uses the same switch in apps/mobile/lib/launchFeatures.ts.
const WATCH_TOGETHER_LAUNCHED = import.meta.env.VITE_SHOW_WATCH_TOGETHER === 'true';
export const SHOW_WATCH_TOGETHER = featureOn('watchTogether', WATCH_TOGETHER_LAUNCHED, KILLED_AT_LOAD);

// Shared (collaborative) lists: viewing and editing lists someone invited you
// to. ON by default (the feature stays). Set VITE_SHOW_SHARED_LISTS=false to
// hide them in an environment. Independent of Watch Together: with WT off and
// shared lists on, members can still see and edit lists but nobody can invite
// new people. Mobile mirror: apps/mobile/lib/launchFeatures.ts.
const SHARED_LISTS_LAUNCHED = import.meta.env.VITE_SHOW_SHARED_LISTS !== 'false';
export const SHOW_SHARED_LISTS = featureOn('sharedLists', SHARED_LISTS_LAUNCHED, KILLED_AT_LOAD);

// Compare (taste overlap). Off by default while the feature is being
// evaluated for removal. Set VITE_SHOW_COMPARE=true in .env to restore it
// locally. Mobile uses the same switch in apps/mobile/lib/launchFeatures.ts.
const COMPARE_LAUNCHED = import.meta.env.VITE_SHOW_COMPARE === 'true';
export const SHOW_COMPARE = featureOn('compare', COMPARE_LAUNCHED, KILLED_AT_LOAD);

/** Launch settings before any kill switch, by switch name. */
export const LAUNCH_DEFAULTS = Object.freeze({
  watchTogether: WATCH_TOGETHER_LAUNCHED,
  sharedLists: SHARED_LISTS_LAUNCHED,
  compare: COMPARE_LAUNCHED,
  pricingPage: PRICING_PAGE_LAUNCHED,
  appleLogin: APPLE_LOGIN_LAUNCHED,
  googleLogin: GOOGLE_LOGIN_LAUNCHED,
});
