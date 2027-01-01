# Mobile builds: what runs where, and what each path needs

`apps/mobile` has never been executed. Every change since the app was started
has been verified by `tsc --noEmit` and ESLint and nothing else, and there are
25 mobile commits in the last 30 days sitting on top of that, including the RN
0.86.2 to 0.87.1 and Expo 57.0.14 to 57.0.19 upgrades in #622.

One nuance, from `eas build:list` on 2026-09-11: **one build does exist.** A
`production` / store-distribution iOS build finished on 2026-08-02 (SDK 56.0.0,
version 1.0.0, build number 1). It is the only build in the project's history.
A store-distribution `.ipa` cannot be sideloaded, and the app has never been
submitted, so it was never installed anywhere and nothing about it contradicts
the above. What it does prove is useful: the EAS pipeline and the Apple signing
credentials worked once already, on an SDK that is now one major behind.

This doc is about getting it to run. The checks to run once it does are in
[docs/qa/mobile-device-smoke.md](../qa/mobile-device-smoke.md).

## Automatic store builds (since 2026-11-12)

Every mobile release builds itself. When release-please merges a release PR
and tags `mobile-vX.Y.Z`, `.github/workflows/release-please.yml` calls
`.github/workflows/mobile-build.yml`, which runs
`eas build --platform ios --profile production` on Expo's servers from that
tag and waits for it. The run summary links the build page. A failed build
is a red run, listed in the weekly report. It sends no email. Run it by
hand for any branch or tag from Actions ▸ "Mobile — iOS store build".

Since 2026-11-13 it also sends the finished build to TestFlight
(`eas submit --platform ios --profile production --id <build> --non-interactive
--wait`), using the App Store Connect API key EAS already holds. The internal
group "Plot team" has automatic distribution, so testers get each release with
nobody running anything. It **never** submits for App Review; that stays
Savannah's click in App Store Connect. A failed upload is a red run in the same way: the build exists but did not
reach TestFlight.

TestFlight does **not** need an App Store version record matching
`expo.version`. 1.4.0 builds 6, 7 and 8 were accepted on 2026-11-12 while the
App Store version in App Store Connect still said 1.2.0, and
`eas submit:status` lists all three as in beta testing. The record only has to
match when a build is picked for App Review, which is a manual step anyway (see
[app-store-listing.md](app-store-listing.md)). What Apple does refuse is a
version that is not higher than one already released on the App Store; release-please
only ever raises it, so that cannot happen here.

**The store build uses Xcode 27.2, pinned in `apps/mobile/eas.json`**
(`build.production.ios.image`, since 2027-01-01). Left unset, EAS picks the
image from the Expo SDK, and SDK 57 gets Xcode 26.6 with the iOS 26.5 SDK.
Apple accepted build 24 of 1.11.0 that way but warned (ITMS-90725) that from
April 2027 an upload must be built with the iOS 27 SDK. 27.2 is the Xcode on
the Mac that makes the local Release builds, so it is the one the app is
already known to compile under; it needs `ios.enableSceneSupport`, which is
on. Image names are listed at
https://docs.expo.dev/build-reference/infrastructure/. When the app moves to
Expo SDK 58 or later, whose default is already Xcode 27, remove the pin
rather than leave it to go stale.

Manual runs (Actions ▸ "Mobile — iOS store build" ▸ Run workflow) have two
extra boxes: untick **submit** to build without sending, or fill **build_id**
with an existing EAS build id to send that build without building again (it
costs no build credit). Needs the `EXPO_TOKEN` repo secret (an expo.dev access
token for the robot user `github-actions-builds`, role Developer, on
`savblack`); without it the job exits green and says so. About six releases a
month, well inside EAS's free tier.

## Account status: enrolled, as an individual

Confirmed 2026-09-11. Plot is enrolled in the Apple Developer Program on an
**Individual** membership. That retires what was the longest lead time on the
launch path: TestFlight, APNs, Sign in with Apple and submission are all
available now, gated only on setup rather than on waiting for Apple.

(An earlier revision of this doc recorded a contradiction between
`docs/research/expo-push-notifications.md` and `apps/web/src/launchFeatures.js`
over whether enrolment existed. The research doc was right.)

### Seller: Individual, Savannah Black

Decided 2026-11-12. An Individual membership publishes under the account
holder's own legal name, so the seller is Savannah Black, and every legal
surface Plot ships (`TermsPage.jsx`, `PrivacyPage.jsx`,
the marketing site's `terms.html`, `privacy.html` and `community.html`) says
Plot is operated by Savannah Black. Details are in
[app-store-listing.md](app-store-listing.md), along with the whole listing.

The app record already exists and was filled on 2026-10-15 under the
Individual membership. Sending builds to TestFlight is automatic (above). Do
not submit for App Review until the remaining items under "Before pressing
Submit" in [app-store-listing.md](app-store-listing.md) are done; none of them
block a TestFlight upload.

### Running locally on a simulator

**Working as of 2026-09-14.** Xcode 26.6, iOS 26.5 simulator runtime, and the
app has been built and driven on an iPhone 17 Pro simulator — see the run log in
[docs/qa/mobile-device-smoke.md](../qa/mobile-device-smoke.md). Before that date
this machine had no Xcode at all, and older revisions of this file and of
`docs/agents/web-mobile-parity.md` say so; ignore them.

Getting there cost two hours, almost none of it spent on Plot. Both traps are
worth knowing because neither error names its own cause.

**1. The simulator can have zero device types.** Xcode installs, runtimes
download and report `Ready`, and `xcrun simctl list devicetypes` still returns
nothing — so there is no iPhone to create and no obvious reason why. The profiles
in `/Library/Developer/CoreSimulator/Profiles/DeviceTypes` can be left over from
an earlier Xcode and carry no screen geometry, which CoreSimulator rejects. The
only place that says so is `~/Library/Logs/CoreSimulator/CoreSimulator.log`:

```
Error ... Code=402 "Missing keys to define the main screen:
  .../iPhone 17 Pro Max.simdevicetype/Contents/Resources/profile.plist"
```

`xcodebuild -runFirstLaunch` does not fix it, and neither does reinstalling
`XcodeSystemResources.pkg` — the installer rewrites the receipt and the
CoreSimulator framework but skips that tree. **The fix needs no admin rights,**
because CoreSimulator also reads the per-user profiles directory:

```sh
pkgutil --expand-full /Applications/Xcode.app/Contents/Resources/Packages/XcodeSystemResources.pkg /tmp/xsr
mkdir -p ~/Library/Developer/CoreSimulator/Profiles/DeviceTypes
ditto /tmp/xsr/Payload/Library/Developer/CoreSimulator/Profiles/DeviceTypes \
      ~/Library/Developer/CoreSimulator/Profiles/DeviceTypes
```

**2. CocoaPods needs a UTF-8 locale.** An agent shell starts with `LANG` unset
and `LC_CTYPE=C`, so Ruby reads the working directory as ASCII-8BIT and
`pod install` aborts in `Pod::Config#installation_root`:

```
Unicode Normalization not appropriate for ASCII-8BIT (Encoding::CompatibilityError)
```

It names Unicode and never mentions the locale, so it reads like a corrupt path.
Export both before any local iOS build:

```sh
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
cd apps/mobile && npx expo run:ios --device "<simulator name>"
```

**What a development build cannot test.** The Expo Dev Launcher owns the cold
launch, so killing the app and opening a deep link shows its server picker
rather than exercising Plot's startup. Cold-start behaviour needs
`npx expo run:ios --configuration Release`.

Installing Xcode itself still needs a human: the App Store wants an Apple
Account password and `xcode-select -s` wants the machine password.

## Where a build stops today (measured 2026-09-11)

Running the CLI rather than reasoning about it, the state is:

- **Logged in to EAS** as `savblack`. Apple team resolves as
  **Savannah Black (Individual), `FXZRAA8927`** — independent confirmation of
  the Individual membership above.
- **Config is already in place.** The `development` and `preview` EAS
  environments both carry `EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN`,
  `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_URL`,
  `EXPO_PUBLIC_TMDB_PROXY_URL` and `EXPO_PUBLIC_TURNSTILE_SITE_KEY`, so a build
  will boot with real config rather than dying in `configureCore`.
- **`expo-dev-client` was missing.** The `development` profile sets
  `developmentClient: true`, but the package was never a dependency, so that
  profile failed immediately with "you don't have expo-dev-client installed".
  Fixed on 2026-09-11 by adding `expo-dev-client ~57.0.18`.
- **Zero devices are registered** on the Apple team
  (`eas device:list --apple-team-id FXZRAA8927` → "Could not find devices").
  Both `development` and `preview` now stop at exactly the same place:

  ```
  ✔ Using remote iOS credentials (Expo server)
  Failed to set up credentials.
  EAS CLI couldn't find any credentials suitable for internal distribution.
  ```

That is the single remaining blocker, and it is the one thing that cannot be
done from a terminal: internal distribution means ad-hoc provisioning, which
needs at least one registered device.

### Registering the iPhone

```sh
cd apps/mobile && npx eas-cli device:create
```

Choose the website method. It prints a URL and a QR code; open it **on the
iPhone**, install the profile it offers, and the device is registered. Takes a
couple of minutes, needs the phone in hand, and will ask for an Apple login,
which is why it is not scripted here. After that, `eas build --profile preview
--platform ios` runs unattended.

## Build profiles

In `apps/mobile/eas.json`. EAS builds on hosted macOS workers, so **none of
these need Xcode locally** to produce an artifact. Xcode only matters for
running the simulator artifact afterwards.

| Profile | Produces | Use it for |
| --- | --- | --- |
| `development` | Dev-client build, internal distribution | **Start here.** Day-to-day work against your own iPhone, with fast refresh |
| `simulator` | Unsigned `.app` for the iOS Simulator | Once Xcode is installed. Needs no signing at all |
| `preview` | Ad-hoc iOS build | Sharing a fixed build with someone |
| `production` | Store build, `autoIncrement` on | TestFlight and submission |

```sh
# Signed for your own device. Register the iPhone when prompted.
cd apps/mobile && npx eas-cli build --platform ios --profile development

# Unsigned, for a local simulator. Only useful once Xcode is installed.
cd apps/mobile && npx eas-cli build --platform ios --profile simulator
```

`eas-cli` is not a dependency and does not need to be; `npx eas-cli` is the
documented way to run it.

### Expo Go

Worth ten minutes before anything else, because it needs nothing at all:
`npx expo start` and scan the QR with Expo Go on an iPhone. Do not plan around
it, though. `app.json` declares config plugins (`expo-router`, `expo-font`,
`expo-status-bar`, `expo-secure-store`, `@react-native-community/datetimepicker`),
and config plugins exist to modify native code, which Expo Go cannot do. Treat
a successful Expo Go launch as a bonus, not the plan.

## Submitting

`submit.production` is deliberately still `{}`. An empty submit profile makes
`eas submit` prompt interactively, which is the right default until the App
Store Connect record exists, and empty-string placeholders would be worse than
nothing.

Once the app record for `tv.theplot.app` exists, fill in:

```json
"submit": {
  "production": {
    "ios": {
      "appleTeamId": "FXZRAA8927",
      "ascAppId": "6797167864"
    }
  }
}
```

`appleTeamId` is already filled in (read off the account, not a secret: team IDs
ship inside every provisioning profile). `ascAppId` is `6797167864`, the App
Store Connect record for `tv.theplot.app`.

An App Store Connect API key is the recommended authentication method over an
Apple ID, per the research in `docs/research/expo-push-notifications.md`, which
also covers the APNs key (let EAS generate it; the account cap is 2 keys) and
the `aps-environment` entitlement trap.

`appVersionSource: "remote"` means EAS owns the build number and `production`
increments it. Do not also bump `version` in `app.json` by hand per build. That
is the marketing version, not the build number. release-please cuts the
marketing version. See [versioning.md](versioning.md). Do not add
`ios.buildNumber` to `app.json`. If that key exists,
the expo updater rewrites it on each release, and the build number in git
disagrees with the one EAS is incrementing.

## Order of operations

1. **Build `development` for iOS and get it onto your iPhone.** Nothing is
   waiting on anything now. The first execution will find things, and finding
   them now is worth more than finding them in App Store review at 24 to 48
   hours per rejection cycle.
2. Work [the smoke checklist](../qa/mobile-device-smoke.md) against it,
   Phase 1 (GuideView) first.
3. In parallel: App Store Connect agreements, banking and tax, then the app
   record for `tv.theplot.app` and the `ascAppId` above. Agreements in
   particular block submission and are pure paperwork.
4. Settle the seller (Individual, or register a Pty Ltd and convert) before
   the app record exists. See [app-store-listing.md](app-store-listing.md).
5. Install Xcode when convenient, for the faster local loop.

## Social sign-in status on 2026-11-12

- The production EAS environment has `EXPO_PUBLIC_SHOW_APPLE_LOGIN=true` and
  `EXPO_PUBLIC_SHOW_GOOGLE_LOGIN=true`. Both providers are enabled in production
  Supabase. The production build key reached Auth settings, and authorization
  requests redirected to `appleid.apple.com` and `accounts.google.com`.
- These flags are embedded at build time. iOS production build 6
  (`0e725475-cb9b-4ab6-a486-3161023f8ffe`) finished with both flags loaded;
  Android production build 2 (`ead7b161-e097-4128-98e1-d7618a93e6bf`)
  also finished. The older iOS build 5 predates the flag change.
- **Verified on an iPhone through TestFlight.** Build 6 was submitted to
  TestFlight (internal testing only) and Sign in with Apple worked. Google
  finished on the theplot.tv website instead of returning to the app.
- **Cause:** `Linking.createURL('/auth/callback')` returns
  `plot:///auth/callback` (three slashes, empty host) in a store build, and
  Supabase's Redirect URLs list has `plot://auth/callback`. Supabase compares
  literally and, on a mismatch, silently falls back to the Site URL. Apple was
  unaffected because it signs in with a native token and no redirect. The same
  constant was the `emailRedirectTo` for mobile magic links and sign-up
  confirmation.
- **Fix:** `AUTH_APP_CALLBACK` in `app/(auth)/index.tsx` is now the literal
  `'plot://auth/callback'`. No Supabase setting changed. Google sign-in worked
  on build 7.
- Build 8 also makes the charcoal wordmark the default app icon; the five-dot
  mark is the `MarkCharcoal` alternate in the Premium picker.
- **TestFlight setup:** EAS now holds an App Store Connect API key (created
  interactively once; `eas submit --non-interactive` works from here). The
  internal group "Plot team" has automatic distribution on, so each new build
  reaches its testers without further setup. Nothing has been submitted for
  App Store review.

## State on 2026-10-14

- Five EAS iOS builds exist, the newest from 2026-09-25 (`simulator` and
  `development`, SDK 57) and a `production` store build from 2026-09-16,
  build number 2. None submitted.
- The `production` EAS environment has no `EXPO_PUBLIC_SHOW_APPLE_LOGIN`, so
  no social sign-in ships and Sign in with Apple is not required.
- `/save`, `/list` and unknown `app.theplot.tv` paths have routes
  (`app/save.tsx`, `app/list.tsx`, `app/+not-found.tsx`); the black
  "Unmatched Route" screen from the 2026-09-14 run is gone.
- Upgrade and Manage subscription open Stripe in the phone's browser, only on
  the US storefront (`BROWSER_CHECKOUT_ENABLED`, `purchaseLinkOut.js`). Outside
  the US nothing is drawn, to stay inside App Review 3.1.1 during review.
- Still never run on a device: a fresh sign-up through the new onboarding.
