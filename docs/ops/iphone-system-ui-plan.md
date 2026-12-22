# iPhone: moving to system UI, step by step

The order of work for replacing the iPhone app's hand-drawn tab bar, headers, sheets,
alerts and menus with Apple's own. Nothing is rewritten: Expo, React Native, TypeScript
and `@plot/core` all stay.

- **The decision** (Savannah, 22 Dec 2026): `docs/adr/0002-share-behavior-not-screens.md`.
- **The rule and the constraints that still hold on iPhone** (payments, the search limit,
  read-only media, copy, analytics): `docs/agents/web-mobile-parity.md`.
- **What stays Plot's own:** "On iPhone" in `docs/design/shared-design-system.md`.

This plan comes from a code review on 22 Dec 2026. The review read the code and the
installed packages. It ran nothing on a simulator or a device.

## Submit to Apple first, migrate after

**This is the reviewer's recommendation. Savannah has not confirmed it yet.** Until she
does, treat the "when" column below as proposed.

The reasons given: the migration is invisible to customers and earns nothing; iPhone
payments already link out to the website; Apple's review takes days; and steps 4 to 8
change every screen's frame, so the build Apple reviews should be the one that was
tested. The review also recommends submitting 1.10.0 (release PR #1862, open on 22 Dec)
and not TestFlight build 19, because build 19 predates the typed search change (#2070).

## While this is in progress

- Do not build or polish a custom iPhone tab bar, header, sheet, alert or menu, and do
  not port a web layout to iPhone. If a task asks for one, do the content and leave the
  chrome for its step here.
- Every step ships in its own App Store build and leaves the app working. There is no
  over-the-air update (`expo-updates` is not installed), so each step reaches people only
  through a new build.
- Mark a step done in this table in the PR that lands it.

## The steps

Sizes are the review's estimates. Step 1 and step 2's iPhone figures came from a bundler
measurement, not a hand audit. Re-measure before relying on any number.

| # | Step | Size | Risk | How it is checked | When |
|---|---|---|---|---|---|
| 0 | Change the written rule to "share behavior, not screens". Treat mobile Figma frames as content guides where they draw custom chrome. | Docs only | None | Read-through | Done, 22 Dec 2026 (this PR). |
| S | Submit to Apple: finish the iPhone test pass, merge #1862, let the 1.10.0 build reach TestFlight, run the smoke list, press Submit. | 0 | App Review can reject for unrelated reasons | The existing simulator pass | This is the submission. |
| 1 | Delete the retired iPhone screens and the redesign switch (`apps/mobile/lib/stageB.ts`; `STAGE_B_ENABLED` is read about 55 times in 30 files). The switch has been fixed to on in `packages/core/features.js` (`STAGE_B_IPHONE_ENABLED = true`). | About 9,450 lines removed: 14 whole files, parts of about 20 | Very low. The code cannot run today. | Type check, lint, `npx expo export --platform ios` to prove the bundle builds, one simulator pass | After submission. First change in the next release. |
| 2 | Decide the six switched-off features (New Releases page, Browse, public profiles, follows, Top 5, person alerts). Delete the ones not coming back, on both apps. At minimum delete the old Home, which only the switched-off New Releases route keeps alive. | iPhone about 4,460 lines, web about 950, core about 1,370 | Low, but needs Savannah's yes per feature: deleting is hard to undo. No database table is touched. | As step 1, plus `pnpm run check` and the unit tests | After |
| 3 | Add automatic tap-through tests with Maestro, run on the Mac against the simulator (no GitHub Actions minutes). Eight flows to start; add a `pnpm run mobile:e2e` script. | About 300 lines of YAML, about 30 test IDs | Low | The flows pass on a Release simulator build against Staging | After, and before step 4. Can be written while Apple reviews. |
| 4 | A real navigation stack. The root `<Slot />` (`app/_layout.tsx`) becomes a `Stack`; each tab gets its own `Stack`; the 23 hidden tabs become pushed screens with system headers and back swipe; the title page becomes a pushed screen with `useMediaPanel().open()` kept as a wrapper; pass the in-app Light, Dark, System choice to iOS (`Appearance.setColorScheme`); keep analytics screen names stable with a mapping in `lib/screenName.js`. | About 900 removed, 350 added, about 45 files | Highest in the plan: sign-in redirects, the OAuth returns, deep links, analytics names | Maestro flows, deep-link checks (magic link, Trakt, Simkl, the `/save` link in `app/save.tsx`), a `screenName` unit test, a VoiceOver spot check | After |
| 5 | System tab bar. The four tabs become `NativeTabs` with SF Symbols; delete the blur pill, `lib/tabBar.ts` and the padding that clears it (`TAB_BAR_CLEARANCE`, 67 uses in 33 files before step 1); move or drop the floating describe bar (`components/stageB/DescribeBar.tsx`). | About 450 removed, 120 added | Medium. On Expo SDK 57 the import is `expo-router/unstable-native-tabs`. Full-screen feeds under a translucent bar need a look. | Maestro, plus a look on the newest iOS and the oldest the app supports | After |
| 6 | System alerts, menus and sheets, in three small releases in that order. Confirms and notices to `Alert.alert`; choices to `ActionSheetIOS`; "..." menus to system menus; `BottomSheet` and `PageSheet` to `formSheet` screens. | About 900 removed, 350 added, about 35 files. `Dialog`, `KebabMenu`, `BottomSheet`, `PageSheet`, `ModalHeader` and `AppModal` (526 lines) deleted | Medium. Sheet heights on iOS need a simulator check first (see Not verified). | Maestro flows for delete list, sign out, add to list, the paywall, the day-15 question | After |
| 7 | Sign-up and sign-in rebuilt once, system style: cream ground, the plot wordmark, system text fields, the system Sign in with Apple button, one primary button. | `app/(auth)/index.tsx` from 1,387 lines to about 450 | Medium. It is the front door. The captcha (Turnstile) and magic links must keep working. | Maestro sign-up and sign-in, a real magic link on a device | After. Independent of step 4, so it can move earlier. |
| 8 | Settings as one native stack; pickers as system sheets with the system search field. | About 800 removed from `app/(app)/settings.tsx` (1,842 lines) and its wrapper | Medium. Many saves, plus sign out and delete account. | Maestro: region, theme, export, sign out, delete account on a test account | After |
| 9 | Search field in the header (Search and Library); recent searches for Premium as system search suggestions. | About 250 removed | Low | Maestro search flows | After |
| 10 | Chrome icons to SF Symbols; move `apps/mobile/hooks/useImportStart.ts` (a hand-port of web's hook) into core; delete core and web files neither app reaches; stop the build workflow waiting on Expo (`--wait` in `.github/workflows/mobile-build.yml`). | About 350 iPhone, 250 import hook, 840 core, 470 web | Low | Checks plus unit tests | After, any time |
| 11 | Large-text pass. Run the flows with the simulator's text size at its largest; cap the scale on poster captions only. | Small | Low | Maestro at the largest text size | After step 6 |

End state, by the review's estimate: about 23,000 to 24,000 lines on iPhone (41,948
today, counted on `main`), no custom tab bar, header, sheet, alert or menu, and a
tap-through test for every sign-in and payment path.

## Open choices for Savannah

1. Submit first, migrate after (above).
2. Tab bar: words under the icons (Apple's default) or icons only (her 16 Dec choice), and
   whether search stays in the header or becomes Apple's search button at the end of the bar.
   Four tabs with no Search or Profile tab (18 Dec) still fits either way.
3. The six switched-off features in step 2: delete for good, or keep parked.
4. Step 1 makes permanent that the Finishing touches card, the first week of Premium card,
   the rate card and the import progress card (old Home only) and trailers, the parental
   guide, episode ratings and the alert cards (old title panel only) are gone from iPhone.
   Say so before step 1 if any of them should come back.

## Not verified

The review did not check these. Check each before the step that depends on it.

- **Which commit TestFlight build 19 was made from**, and whether its old Decide screen
  still works against today's production backend after #2070.
- **Unreachable-code line counts for partly dead files.** Bundler estimates. Whole-file
  results were spot-checked by search, not all of them.
- **`formSheet` sheet heights on iOS.** The installed `react-native-screens` (4.26.2) types
  list `sheetAllowedDetents`; an Expo docs summary described some of these options as
  Android only. One simulator check before step 6.
- **A text field inside `NativeTabs.BottomAccessory`**, and how `NativeTabs` looks on iOS
  versions before 26.
- **Whether `expo-symbols`, `expo-glass-effect` and `@expo/ui` are compiled into the
  current binary.** They are installed through `expo-router` but not listed in
  `apps/mobile/package.json`. Add them with `npx expo install` before importing them, so
  `pnpm run mobile:deps` guards their versions.
- **The app's minimum iOS version.**
- **Maestro on this Mac.** Not installed, and it needs a Java runtime, which is also not
  installed. That it runs locally against the simulator is from Expo's docs.
- **ESLint warning counts** after step 1. Not run.
- **Core files "unused by both apps"** (step 10) were checked against scripts, edge
  functions and the website by file name only.
- **Web line counts for the switched-off features** are whole-file sizes, not a measurement.
- **Figma frames were not opened.**
- **Crash data.** "No evidence Expo is unreliable" means none in the repo, its issues or
  its docs. PostHog was not read for iPhone crash or error rates.

## Corrections to the review

Checked against `main` on 22 Dec 2026 when this file was written.

- The review says the live app has no system alert left. It has two:
  `contexts/AppDataContext.tsx` (the "remove this?" question on a read-only account) and
  `lib/share.ts` (a failed share). Step 6 extends a pattern that is already there.
- The review counts 45 uses of `TAB_BAR_CLEARANCE` in 23 live files. The whole app has 67
  in 33 files; the difference is the retired screens step 1 deletes.
- The review says the read-only check on the book and game page is `screenReadOnly`.
  `components/MediaItemView.tsx` uses `canTrack(access, item.kind)`.
- `BROWSER_CHECKOUT_ENABLED` lives in `apps/mobile/lib/launchFeatures.ts`, not in core.
