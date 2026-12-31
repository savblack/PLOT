/**
 * Launch kill-switches — the mobile mirror of apps/web/src/launchFeatures.js.
 *
 * Keep the two files in agreement: a feature held back on web should be held
 * back here too, or the apps disagree about what Plot currently offers. The
 * values (not just the names) are what matter — see the web file for the
 * reasoning behind each.
 */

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

// Shared (collaborative) lists: viewing and editing lists someone invited you
// to. ON by default. Set EXPO_PUBLIC_SHOW_SHARED_LISTS=false to hide them.
// Adding new people is paused (Watch Together removed).
// Web mirror: apps/web/src/launchFeatures.js.
export const SHOW_SHARED_LISTS = process.env.EXPO_PUBLIC_SHOW_SHARED_LISTS !== 'false';

// Upgrade opens Stripe Checkout in the browser. Apple allows a link out to web
// payment without an entitlement only on the US storefront (App Review
// Guidelines 3.1.1(a), 3.1.3), so it is also limited to that storefront: the
// button draws nothing elsewhere or when the storefront is unknown
// (packages/core/purchaseLinkOut.js, read by modules/plot-storefront). This
// flag is the master switch: false hides Upgrade everywhere. Re-read the
// guidelines before each submission; see docs/launch/app-review-notes.md.
export const BROWSER_CHECKOUT_ENABLED = true;

// On by default (Savannah, 26 Dec 2026, after seeing it on the simulator: "this
// is good turn on"). Kept on 31 Dec 2026: she had asked for trailers to come
// out, then saw these load fast and look good, so that request does not cover
// For You. Do not remove them without a new word from her. A build sets
// EXPO_PUBLIC_FOR_YOU_TRAILERS=false to turn it off. A For You pick that has a trailer plays it, muted, in a widescreen frame
// on the card. YouTube's rules shape it: nothing of Plot's is drawn over the
// player, it is not cropped, and only the pick on screen has one. iPhone only;
// web's For You is unchanged. Counted by for_you_trailer_played.
export const FOR_YOU_TRAILERS_ENABLED = process.env.EXPO_PUBLIC_FOR_YOU_TRAILERS !== 'false';
