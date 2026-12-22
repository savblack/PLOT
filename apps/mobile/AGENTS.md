# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.
(`package.json` pins `expo ~57.0.29` and `react-native 0.86.3`. This pointer said
v56 until 2026-09-11, one minor behind what is installed.)

## Share behavior, not screens

The iPhone app does not copy the website's layout or controls (Savannah, 22 Dec 2026).
`docs/agents/web-mobile-parity.md` holds the rule, the constraints that still hold
(payments, the search limit, read-only media), what was brought across from web before,
and the environment traps (worktree Metro resolution; simulator taps are in device
points). Read it before starting mobile work.

- **Chrome is the system's:** native tabs, `Stack` headers and back swipe, the header
  search field, system sheets, `Alert`, `ActionSheetIOS`, system menus, SF Symbols,
  Dynamic Type. Custom drawing is for Plot content: the wordmark, posters, lists, title
  pages, share cards, and the brand color on the primary action.
- **Do not add or polish a custom tab bar, header, sheet, alert, menu or chrome icon**,
  and do not port a web layout. The custom ones here today (`BottomSheet`, `PageSheet`,
  `Dialog`, `KebabMenu`, `ScreenHeaderBar`, the tab bar in `app/(app)/_layout.tsx`) are
  replaced step by step in `docs/ops/iphone-system-ui-plan.md`. Until a step lands, an
  existing screen keeps using what it has; new work reaches for the system control.
- **Logic, rules, wording and analytics come from `@plot/core`.** Never hand-port a core
  module into `lib/`.

## Running it on a device

`tsc --noEmit` plus ESLint is the whole safety net here, so a green check means
"it compiles", never "it works". The app's first ever run (2026-09-11) found a
dependency set that could not build at all and a visibly broken EPG layout,
neither of which any static check could see. Run it.

- [docs/ops/mobile-builds.md](../../docs/ops/mobile-builds.md) — how to get it
  running, which paths need an Apple account and which do not.
- [docs/qa/mobile-device-smoke.md](../../docs/qa/mobile-device-smoke.md) — what
  to drive once it does, ordered so the React Native upgrade regression surface
  comes early.
