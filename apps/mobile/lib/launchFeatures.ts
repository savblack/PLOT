/**
 * Launch kill-switches — the mobile mirror of apps/web/src/launchFeatures.js.
 *
 * Keep the two files in agreement: a feature held back on web should be held
 * back here too, or the apps disagree about what Plot currently offers. The
 * values (not just the names) are what matter — see the web file for the
 * reasoning behind each.
 */

// Plex and Trakt rows in Settings. They are a one-off history import, not
// automatic two-way tracking. Free accounts can import. Flip back to false
// to hide the connect rows. The media-sync and trakt-sync functions still
// enforce premium_required on any ongoing sync action.
export const SHOW_MEDIA_SYNC_INTEGRATIONS = true;

// Social sign-in buttons. A button only appears once its provider is actually
// configured, so users never hit one that errors.
//   Google — set EXPO_PUBLIC_SHOW_GOOGLE_LOGIN=true once the Google Cloud OAuth
//     client is created and the Google provider is enabled in Supabase.
//   Apple  — set EXPO_PUBLIC_SHOW_APPLE_LOGIN=true once the Sign in with Apple
//     service ID + key exist and the Supabase provider is enabled. App Store review
//     requires Sign in with Apple if any other social sign-in ships on iOS.
// Magic-link sign-in needs no flag — it runs off the existing Supabase SMTP.
export const SHOW_GOOGLE_LOGIN = process.env.EXPO_PUBLIC_SHOW_GOOGLE_LOGIN === 'true';
export const SHOW_APPLE_LOGIN = process.env.EXPO_PUBLIC_SHOW_APPLE_LOGIN === 'true';

// Pricing page. Mobile has no /plans screen, so nothing reads this yet;
// declared so the two flag sets stay comparable. The upgrade sheet
// (components/UpgradeSheet) and Just Decide's pop-up show the price and the
// 7-day trial for new subscribers. While checkout is closed, Upgrade says so,
// matching web. Mobile never takes a payment inside the app: once checkout is
// open, Upgrade opens Stripe Checkout in the phone's browser.
export const SHOW_PRICING_PAGE = false;

// Watch together (PLO-515): collaborative sessions, /together routes, adding
// people to shared lists. Off by default while the feature is being evaluated
// for removal. Set EXPO_PUBLIC_SHOW_WATCH_TOGETHER=true in .env to restore it
// locally. Web mirror: apps/web/src/launchFeatures.js.
export const SHOW_WATCH_TOGETHER = process.env.EXPO_PUBLIC_SHOW_WATCH_TOGETHER === 'true';

// Shared (collaborative) lists: viewing and editing lists someone invited you
// to. ON by default. Set EXPO_PUBLIC_SHOW_SHARED_LISTS=false to hide them.
// Independent of Watch Together. Web mirror: apps/web/src/launchFeatures.js.
export const SHOW_SHARED_LISTS = process.env.EXPO_PUBLIC_SHOW_SHARED_LISTS !== 'false';

// Compare (taste overlap). Off by default while the feature is being
// evaluated for removal. Set EXPO_PUBLIC_SHOW_COMPARE=true in .env to
// restore it locally. Web mirror: apps/web/src/launchFeatures.js.
export const SHOW_COMPARE = process.env.EXPO_PUBLIC_SHOW_COMPARE === 'true';

// Upgrade opens Stripe Checkout in the browser. Apple allows a link out to web
// payment without an entitlement only on the US storefront (App Review
// Guidelines 3.1.1(a), 3.1.3), so it is also limited to that storefront: the
// button draws nothing elsewhere or when the storefront is unknown
// (packages/core/purchaseLinkOut.js, read by modules/plot-storefront). This
// flag is the master switch: false hides Upgrade everywhere. Re-read the
// guidelines before each submission; see docs/launch/app-review-notes.md.
export const BROWSER_CHECKOUT_ENABLED = true;
