# Mobile first-run smoke

The first time `apps/mobile` executes, this is what to drive and in what order.

This is not the web launch checklist ([public-launch-checklist.md](public-launch-checklist.md))
with the nouns changed. That one assumes a working app and hunts for product
bugs. This one assumes nothing: the app has never run, so it starts by asking
whether it boots, and it is ordered so that the things which would invalidate
everything after them come first.

How to get it running at all: [docs/ops/mobile-builds.md](../ops/mobile-builds.md).

## Before you start

- **Use a Staging account, not a production one.** Mobile reads the same
  Supabase project the app is configured for, and Plot has live users.
- **Mobile analytics land in the production PostHog project.** There is no host
  allowlist on mobile the way there is on web (`apps/web/src/utils/analyticsHost.js`
  gates web to three production hosts; mobile has no equivalent). Everything
  below will fire real events. Either accept that and make sure the account is
  caught by PostHog's test-account filter, or expect to clean up.
- Have `docs/agents/web-mobile-parity.md` open. It lists what is known missing
  on mobile, so you do not spend time reporting an absence that is already known.
- Write down what you find as you go. The first run will produce a list, and
  the list is the point.

## Phase 0a: the two things that stop it launching at all

Neither is a bug, both look like one, and both cost a confused ten minutes the
first time.

- [ ] **Developer Mode.** iOS 16+ refuses to run an internally-distributed
      build until it is on: tapping the icon gives "Plot requires Developer Mode
      to run". Settings ▸ Privacy & Security ▸ Developer Mode ▸ on, restart the
      phone, then confirm at the prompt with your passcode. The menu item only
      appears once a development-signed app is installed, so it will not be
      there before the first install. One-time, per device.
- [ ] **Metro is running**, if this is a `development` (dev-client) build:
      `npx expo start --dev-client` in `apps/mobile`, phone on the same network.
      Without it you get the dev-launcher screen with nothing to connect to,
      which reads as a broken app but is not one. A `preview` build is
      standalone and needs none of this.

## Phase 0: does it boot

Everything else is void if these fail, and each has a distinctive symptom.

- [ ] The app launches to something other than a blank screen. A permanently
      blank themed background means `useFonts` never resolved (root `_layout.tsx`
      renders `ThemedBlank` until fonts load, with no timeout and no failure
      branch).
- [ ] You do not land on the `ErrorBoundary` screen. If you do, that is a
      render-time throw and the message is the whole story.
- [ ] No red-box or console error mentioning `getConfig` or a missing config
      value. `lib/configureCore.ts` is imported first in `app/_layout.tsx`
      specifically so core is configured before any data call; if that ordering
      broke, every Supabase and TMDB call fails at once.
- [ ] Data actually arrives from Supabase and TMDB (any populated rail proves
      both). An app that boots to empty rails everywhere is a config failure,
      not an empty database.

## Phase 1: the RN 0.87 regression surface

Do this second, before anything fun. It is the one change in #622 that is not
inert at runtime, and its failure mode is silent: everything looks fine.

`components/GuideView.tsx` scrolls its ruler and sidebar by calling `scrollTo()`
on sibling `ScrollView` refs. RN 0.87 made `ScrollView` a function component, so
`useRef<ScrollView>` stopped describing the instance and the refs were retyped to
`ComponentRef<typeof ScrollView>`. That satisfied `tsc`. Whether it still holds a
real instance with a real `scrollTo` is unverified.

- [ ] Open Home → Guide.
- [ ] **Scroll the grid horizontally.** The time ruler along the top must move
      with it and stay aligned. If the ruler stays frozen while the grid moves,
      `rulerRef.current?.scrollTo({ x })` is a no-op and the ref is wrong.
- [ ] **Scroll the grid vertically.** The channel sidebar down the left must
      move with it and stay aligned. Same failure, `sidebarRef`.
- [ ] Both at once, then let go. Nothing drifts out of alignment.

The `?.` on those calls means a broken ref throws nothing and logs nothing. Only
your eyes catch this.

## Phase 2: auth and first-run

Use a brand new account. This is the path every launch user takes and it has
never been walked.

- [ ] Sign up. You land in onboarding, not in the app and not in a loop.
- [ ] `AuthGuard` in `app/_layout.tsx` redirects off `segments[0]`. Watch for a
      flicker between `(auth)` and `(app)` or a redirect that fires repeatedly:
      that is the guard fighting itself.
- [ ] Onboarding step 1 (name) saves.
- [ ] Onboarding step 2 (seed picks) saves, and the picks are actually in your
      watchlist afterwards. `onboarding/seed.tsx` was one of the files retyped
      for RN 0.87 (`ListEmptyComponent` null → undefined).
- [ ] You reach the app. Kill the app and reopen it: you are still signed in
      (session persistence through AsyncStorage) and you are **not** sent back
      through onboarding.
- [ ] Sign out, sign back in.

## Phase 3: every tab is reachable and renders its own content

Static checks cannot tell you that a screen renders the *right* thing. #587 (a
fully built tab that was unreachable) is the reason this section is explicit.
Home is one feed; New Releases and Guide open from the drawer.

Bottom tab bar (`app/(app)/_layout.tsx`): Home, Calendar, My Lists, Settings,
Profile.

- [ ] All five tabs are present and tappable.
- [ ] The tab bar's `BlurView` renders as blur, not as an opaque block or a
      transparent gap, in both light and dark.

Home sub-tabs (from `DISCOVER_TABS`): Discover, New Releases, Upcoming, Guide.

- [ ] All four appear.
- [ ] Each shows **content distinct from the others**. Two tabs showing the
      same rails means one fell through to the default branch of the ternary
      chain in `app/(app)/index.tsx`.
- [ ] Type and Genre filters appear on Discover, New Releases and Upcoming, and
      not on Guide.
- [ ] Applying a genre filter hides the hero on Discover (web's behaviour: one
      card is not a rail, so the hero is dropped rather than filtered).

## Phase 4: every remaining screen opens

One pass, just to see them render. Details come later.

- [ ] Search, and open a result.
- [ ] My Lists, including each of its sub-tabs.
- [ ] Calendar.
- [ ] Notifications (the header bell), and Follow requests.
- [ ] Your own Profile, and someone else's via `u/[username]`.
- [ ] Settings. `(app)/settings.tsx` was the third file retyped for RN 0.87.
- [ ] The drawer menu opens and closes.
- [ ] The media panel opens from a card on **each** surface that offers one
      (Discover, Search, My Lists, Calendar). It is mounted once at the root
      off `MediaPanelContext`, so a surface that fails to open it is a wiring
      bug local to that surface.

## Phase 5: the writes

This is what Plot is for, and every one of these is a Tier 2 activation event
in `docs/analytics/README.md`. A write that fails here fails for every launch
user.

- [ ] Save to watchlist, and confirm it persists across an app restart.
- [ ] Mark something watched.
- [ ] Set a rating.
- [ ] Favourite something.
- [ ] Add to a custom list; create a custom list.
- [ ] Start watching a show and tick an episode, then un-tick it.
- [ ] Edit a watched date.
- [ ] Run an import through `ImportHistoryModal` (Letterboxd, Netflix or CSV).
      This one carries extra weight: import is the lever the launch plan names
      as mattering more than Statistics, because Statistics renders empty
      without it.

## Phase 6: deep links and cold start

`app.json` registers `applinks:app.theplot.tv` and the `plot` scheme. (The
Android path prefixes the notes below mention were removed on 2026-12-18;
Plot is iPhone only.)

**Read the two notes below before you spend device time here.** Both were
written on 2026-09-13 from the source alone, with no simulator and no device.
The first was **confirmed on a simulator on 2026-09-14** and is now a result.
The second is still a prediction, because a development build cannot test it —
see the run log.

**Only one of the three declared paths has a route** — confirmed on device
2026-09-14: `/save` and `/list` both land on expo-router's development
"Unmatched Route" screen. `apps/mobile/app/` has
`(app)/u/[username].tsx` and nothing for `/save` or `/list`, and nothing else in
the app parses an incoming URL (`_layout.tsx` handles only the Trakt code,
`(auth)/callback.tsx` only the auth callback). Both are real routes on web —
`/save` is `SavePage`, `/list` redirects to `/my-lists` — so the links exist and
get sent. On Android the intent filter claims those two prefixes explicitly; on
iOS `applinks:app.theplot.tv` claims the whole host, so **every** app.theplot.tv
link opens the app, including paths mobile has never heard of. There is also no
`app/+not-found.tsx`, so the landing place is expo-router's development
"Unmatched Route" screen. If that is what you see, it is not a linking failure —
the link arrived and there was nowhere to put it.

**The AuthGuard race is closed — settled on a Release build, 2026-09-14.**
Earlier drafts of this phase said to expect the cold-start case to fail, on the
reasoning that the link resolves before the session loads and the guard
redirects away from it. That was wrong on both counts: `RootInner` returns a
loader until `authReady`, so `AuthGuard` and its `<Slot/>` do not mount until
`getSession()` has resolved; and `AuthGuard`'s three branches each test an
explicit value, so the `onboardingComplete === null` window matches none of them
and redirects nowhere. Watched: killed process, fresh pid, straight onto the
deep-linked profile. Do not re-derive this from the old warning.

- [ ] With the app **already running**, open an `app.theplot.tv/u/<username>`
      link. It opens in Plot, on that profile.
- [ ] With the app **fully killed**, open the same link. This is the cold-start
      case above: it should land on the profile rather than the home tab. If it
      lands on home, the guard is eating the link after all — say so here.
- [ ] Signed **out**, open the same link. It should reach `(auth)`; note whether
      signing in then returns you to the profile or drops you on home (there is
      no "return to" memory in `AuthGuard`, so expect home).
- [ ] `/save/...` and `/list/...`: confirm what actually happens, given neither
      has a route. What is worth recording is which screen the user ends up on.
- [ ] The Trakt callback returns into the app (`consumeTraktState` /
      `exchangeTraktCode` run at the root layout).

## Phase 7: iOS presentation

- [ ] Light and dark both render. Toggle the system appearance with the app
      open: the status bar style follows (`ThemedStatusBar` reads
      `resolved` from `ThemeContext`).
- [ ] On a notched device nothing is under the notch or the home indicator, and
      the floating tab bar clears the bottom inset.
- [ ] Rotate. `app.json` pins `orientation: "portrait"`, so it should not.
- [ ] Scroll to the bottom of a long list: content clears the tab bar rather
      than sitting behind it (`TAB_BAR_CLEARANCE`).

## Run log

Append a line per real run. An unrecorded run is indistinguishable from no run,
which is how the repo ended up asserting things about an app nobody had opened.

### 2026-09-11/12 — the first ever run

iPhone, EAS `development` build, Metro pointed at **Staging**
(`uzrhfivnhdcfieuaxzip`). Passed: 0, 0a, 1, 3, 4, 5, 7.

Two real bugs, neither visible to `tsc` or ESLint:

- **The app could not be built.** react-native had drifted a minor above what
  Expo SDK 57 supports; nine packages were off. Fixed and now guarded by
  `pnpm run mobile:deps`.
- **The EPG was misaligned by ~7 rows.** The Guide's ruler ScrollView had a
  height but no pinned `flexGrow`, so it grew into the column's spare space and
  pushed the programme grid 355pt below the channel sidebar. Found by measuring
  with `onLayout`, not by reading the code — the stylesheet looks correct.

**Still outstanding:**

- **Phase 2 beyond session persistence.** Signing out, signing up fresh and
  completing onboarding has never been done on mobile. Session persistence
  across a force-quit is confirmed; the fresh-account path is not. This is the
  path every launch user takes and it writes in a loop in `onboarding/seed.tsx`.
- **Phase 6 deep links**, both warm and cold start.

### 2026-09-14 — first run on a simulator

iOS Simulator, iPhone 17 Pro on iOS 26.5, Xcode 26.6, local `expo run:ios`
development build, Metro pointed at **Staging** (`uzrhfivnhdcfieuaxzip`). Signed
in as `sav-black`. Phase 6 warm start and the block render; everything else
untouched this run.

**Two ways to lose an hour before the app even builds**, both now fixed:

- **The simulator had zero device types.** Xcode installed fine and both iOS
  runtimes downloaded and reported Ready, but `xcrun simctl list devicetypes`
  returned nothing, so there was no iPhone to create. The 124 profiles in
  `/Library/Developer/CoreSimulator/Profiles/DeviceTypes` were left over from an
  earlier Xcode and carry no screen geometry at all — CoreSimulator rejects each
  one with `Missing keys to define the main screen`, visible only in
  `~/Library/Logs/CoreSimulator/CoreSimulator.log`. Neither
  `xcodebuild -runFirstLaunch` nor reinstalling `XcodeSystemResources.pkg` fixed
  it; the installer rewrote the receipt and the CoreSimulator framework but
  skipped that whole tree. **The fix needs no admin rights:** CoreSimulator also
  reads `~/Library/Developer/CoreSimulator/Profiles/DeviceTypes`, so expanding
  the package and copying its profiles there is enough.

  ```sh
  pkgutil --expand-full /Applications/Xcode.app/Contents/Resources/Packages/XcodeSystemResources.pkg /tmp/xsr
  mkdir -p ~/Library/Developer/CoreSimulator/Profiles/DeviceTypes
  ditto /tmp/xsr/Payload/Library/Developer/CoreSimulator/Profiles/DeviceTypes \
        ~/Library/Developer/CoreSimulator/Profiles/DeviceTypes
  ```

- **CocoaPods dies without a UTF-8 locale.** An agent shell starts with `LANG`
  unset and `LC_CTYPE=C`, so Ruby reads the working directory as ASCII-8BIT and
  `pod install` aborts inside `Pod::Config#installation_root` with
  `Unicode Normalization not appropriate for ASCII-8BIT`. The message names
  Unicode and never mentions the locale, so it reads like a corrupt path. Export
  `LANG=en_US.UTF-8` and `LC_ALL=en_US.UTF-8` before any local iOS build.

**Results:**

- [x] **Warm start, signed out.** `plot://u/test-1` leaves the app on `(auth)`.
      iOS showed its "Open in Plot?" confirmation first, so the scheme really is
      registered and the link really did reach the app.
- [x] **Warm start, signed in.** `plot://u/test-1` opens straight on that
      profile, correctly rendered as a private account.
- [x] **`/save` and `/list` have no route, and it looks exactly as bad as you
      would guess.** `plot://save/12345` and `plot://list/abc123` both land on
      expo-router's **development** "Unmatched Route — Page could not be found"
      screen, complete with `Go back · Sitemap` developer links and rendered in
      dark theme while the app is in light. `app.json` claims both prefixes on
      Android, and on iOS `applinks:app.theplot.tv` claims the whole host, so a
      real `app.theplot.tv/save/...` link opens Plot and dead-ends here. Both are
      live routes on web. **This is the one finding from this run that needs a
      fix, not a note.**
- [x] **The block not-found render, watched on device at last.** From test-1's
      profile: ··· → Block → confirm, and the card is replaced in place by
      "This profile isn't public / @test-1 either doesn't exist or hasn't made
      their profile public yet." No navigation, no blank frame, no stale card.
      Identical to web. Staging was returned to 0 blocks, 0 reports, 0 follows.
- [ ] **Cold start cannot be tested in a development build.** Killing the app
      and opening the link hands the cold launch to the **Expo Dev Launcher**,
      which shows its own server picker before any Plot code runs. Retested the
      same day against a Release build — see below.

### 2026-09-14 — same day, Release build

`npx expo run:ios --configuration Release`, same simulator and Staging account.
`main.jsbundle` is embedded and the dev launcher is excluded, so this is what a
shipped build does. The session survived the reinstall.

- [x] **Cold start passes, and the `AuthGuard` prediction holds.** Proven by pid
      rather than by eye: the running app (pid 27035) was `kill -9`'d and
      confirmed gone, `plot://u/test-1` launched a **fresh process** (pid 27690),
      and it landed directly on test-1's profile, still signed in. No bounce to
      `(auth)`, no redirect to home. `authReady` gates the guard's mount and
      `onboardingComplete === null` matches none of its three branches, exactly
      as reading the source suggested. **The original Phase 6 note telling you to
      expect this to fail was wrong.**
- [x] **`/save` and `/list` show the developer error screen to real users.**
      `plot://save/12345` and `plot://list/abc123` both render expo-router's
      "Unmatched Route — Page could not be found" screen **in Release**, black,
      with `Go back · Sitemap` developer links and the raw URL. This screen is
      **not** dev-only, which is the assumption worth killing: a shipped Plot
      build hands a user who taps `app.theplot.tv/save/...` a black screen
      offering them a route sitemap.

**Method note, learned the hard way.** `timeout` does not exist on this shell,
so a command written as `timeout 60 xcrun simctl openurl ...` prints whatever
you echo after it and never runs the simctl call — it looks exactly like "the
deep link did nothing". `xcrun simctl terminate` also silently left the process
alive more than once. **Verify a cold start by pid** (`pgrep -f "PLOT.app/PLOT"`
before and after), never by screenshot alone.

**Still outstanding after this run:** Phase 2 fresh signup.

**Which project a build talks to** (fixed 2026-09-12; it used to be Production
for all three):

| EAS environment | Supabase project |
| --- | --- |
| `development` | Staging (`uzrhfivnhdcfieuaxzip`) |
| `preview` | Staging (`uzrhfivnhdcfieuaxzip`) |
| `production` | Production (`mkegtssedjyqldysvzga`) |

This mattered because a standalone `preview` build, or a dev client falling back
to its embedded bundle, would otherwise have been writing to the live database.
It was masked during the first run only because the dev client takes its config
from the local `apps/mobile/.env`, which is Staging.

**The trap, if you ever change these again:** `EXPO_PUBLIC_SUPABASE_URL`,
`..._ANON_KEY` and `..._TMDB_PROXY_URL` were each a *single* EAS variable linked
to all three environments, so "update the development one" would have repointed
**production** at Staging as well. They are now split — one variable scoped to
`production`, a second scoped to `development, preview`. Check
`eas env:list <env> --format long` and read the `Environments` line before
editing any of them.

Staging's key is a `sb_publishable_*` key (46 chars) while production still uses
the legacy JWT `eyJhbG...` anon key (208 chars). Both are correct; the formats
differ because the projects were created at different times.

Still not repointed: `EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN` and
`EXPO_PUBLIC_TURNSTILE_SITE_KEY` carry production values in `development` and
`preview`. Those are already per-environment variables, so they are safe to
change; whether test builds should fire into the production PostHog project is a
separate decision from database safety.

### 2026-10-14 — fresh sign-up, deep-link routes, App Store gating

iOS Simulator, iPhone 17 Pro on iOS 26.5, local `expo run:ios` development
build from branch `mobile-app-store`, Metro pointed at **Staging** (via
`eas env:pull --environment development`).

- [x] **Phase 2 fresh sign-up, first time ever.** Email + password sign-up
      as `smoke-20261014@plot-staging.test` (a Staging-only test account).
      Landed on onboarding step 1 with the "Almost there! We sent a
      confirmation link" alert over it; the session is live without the
      confirmation, so onboarding proceeds. Picked one trending title,
      step 2 services (Netflix), step 3 ran on its own, arrived on Home with
      "Good morning" (no name: email sign-up has none), the Finishing touches
      card at 1 of 5, and the pick in the Saved to watch rail. No red box.
      One wrinkle: iOS offers its Strong Password sheet on focusing the
      password field, which hides the form until dismissed. Expected
      behaviour on a real device too, not a bug.
- [x] **Phase 6 routes.** `plot://list` opens My Lists; `plot://list/abc`
      and `plot://whats-on/anything` land on Home via `+not-found.tsx`;
      `plot://save?media_type=movie&tmdb_id=27205` opens the Inception panel
      over Home. No Unmatched Route screen anywhere.
- [ ] **Settings ▸ Billing**: Free account shows the price, 7-day trial
      note and Upgrade, which opens Stripe Checkout in the browser. A
      subscribed account shows Manage subscription, which opens the Stripe
      portal in the browser. On a non-US storefront none of this
      shows. Re-run on a device (2026-10-20).
- [x] **Force-quit and relaunch** (`xcrun simctl terminate`, then the dev
      client URL): still signed in as the smoke account, straight to the app,
      not back through onboarding.
- [x] **Pick for Me locked state and the upgrade sheet** (checked 2026-10-15
      on the Free smoke account). Tapping Pick opens the locked screen: the
      benefits list ends in "Premium isn't available in the app yet." with no
      Upgrade button, price or trial note. Tapping a Premium theme (Sage) in
      Settings opens the upgrade sheet with the same sentence where the price
      block was. Both are gated by the same flag as Settings, but they are
      separate render paths, so they needed their own look.

**Metro trap.** When a change you just made is not on screen, check which
Metro the dev client is actually talking to before suspecting the code. On
2026-10-15 the simulator was loading its bundle from another worktree's Metro
(port 8089, `home-layout`), which has none of this branch's changes, and showed
the pre-gate Pick for Me screen with an Upgrade button. The dev client
remembers its last server. Find the serving process and its directory with
`lsof -nP -iTCP:<port> -sTCP:LISTEN`, then `lsof -p <pid>` for `cwd`, and
reopen the dev client with this branch's URL. The 2026-10-14 case, where a
reload reported "Bundled 89ms (1 module)" and served the old Settings screen
until `expo start --clear`, may have been the same cause; it was not checked.

`touch_last_seen` warns on every launch against Staging ("Could not find the
function public.touch_last_seen without parameters"): the Brevo last-seen RPC
is not migrated on Staging. Harmless for the app, worth a Staging migration.

### 2026-12-22 — launch test pass, redesigned app, Release build on a simulator

iPhone 17 Pro simulator, iOS 27.0, Release build of `main` at `be4c86ed0`,
pointed at Staging. Full record, with the problems found:
[test-pass-2026-12-22-iphone.md](test-pass-2026-12-22-iphone.md). The phases
above still describe the old five-tab app in places; the redesigned app has
four tabs and no drawer.

- [x] **Phase 0.** Launches to "Create your account", no `ErrorBoundary`
  screen, data arrives from Supabase and TMDB. A cold start shows a white
  screen for seven to ten seconds first, in Dark as well.
- [x] **Phase 2, sign-up and onboarding.** Email and password sign-up (the
  "Verify you are human" box appeared and passed on a tick), Pick 5, the
  services sheet, the alerts prompt, then Home.
- [ ] **Phase 2, sign out and sign back in.** Not reached: the simulator
  service stopped answering under memory pressure from other builds.
- [x] **Phase 3.** All four tabs present, each with its own content, and the
  bar renders as blur.
- [x] **Phase 4.** Search and a result, Library, Calendar, Notifications (by
  deep link), Profile, Settings and each of its sections all open. The drawer
  cannot be reached in the redesigned app.
- [x] **Phase 5.** Mark watched, rate, write a review, clear and Undo, save,
  tick and un-tick an episode, each confirmed in the Staging rows. Custom
  lists, editing a watched date and imports were not run.
- [x] **Phase 6.** `plot://tonight` lands on Home.
- [x] **Phase 7, Light and Dark.** Settings, Library, the filter panel, For
  You and Calendar in both. Rotation, small and large phones and large text
  were not reached.

## When you are done

Anything broken that is not already in `docs/agents/web-mobile-parity.md` gets
an issue. Then update the parity doc's blocker section, because as long as it
says the app cannot be built, everyone who reads it will keep assuming mobile
changes are static-only.

### 2027-01-02 — Expo SDK 58 upgrade, Release build on a simulator

iPhone 17 Pro simulator, iOS 27.0, Xcode 27.2, Release build of the SDK 58
branch (#2236: Expo 58.1.5, React Native 0.88.2), pointed at Staging, driven by
touch with AXe. A new Free test account was made for it
(`plot-test+sdk58a@theplot.tv`) and is still on Staging.

- [x] **Phase 0.** Launches to "Create your account" with fonts and the poster
  wall loaded. No `ErrorBoundary` screen, no crash in the log.
- [x] **Sign-up and onboarding.** Email and password, the "Verify you are
  human" box (the WebView moved from react-native-webview 13 to 14), Pick 5,
  then Home with the picks in Up next.
- [x] **Sign out and back in** with email and password. The session also
  survives closing and reopening the app.
- [x] **Tabs.** Home, For You, Calendar (a tap on a date scrolls the list to
  it) and Profile with Library, Insights and Settings.
- [x] **A TV title page.** Private note (the field takes focus by itself and
  the note saves), the link share sheet, the episode list, and the trailer
  plays.
- [x] **Search.** "dune" returned movies, a book and an audiobook.
- [x] **The three file shares.** Add to calendar, Share .ics (a 2 KB file in
  the share sheet), Download .csv (a 590 byte file with the account's rows),
  and a share card (a 734 KB PNG). The first two are the writes SDK 58 made
  async.
- [x] **Ticking an episode** in Up next moves the show to its next episode.

Two faults were seen. Both were reproduced the same day on a Release build of
`main` on SDK 57, so neither comes from the upgrade:

- Ticking a **movie** in Home's Up next saves the watch (the row is in
  `history`) but the movie stays in Up next, unticked, after a restart too.
- After sharing a card from Insights and closing the system share sheet, the
  card sheet closes and the app stops answering touches until it is restarted.
  Sharing a link, the calendar file or the data export from an ordinary screen
  does not do this.

Not covered: Sign in with Apple and Google, magic link, push notifications,
buying, books, games and anime pages, the day-15 free plan screens.
