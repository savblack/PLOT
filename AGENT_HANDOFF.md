# Handoff: iPhone app fixes from Savannah's walk-through (26 Dec 2026)

**In plain words:** Savannah went through the iPhone app and listed 29 things to fix. This branch works through them. Nothing here is merged or in a build yet; it reaches a phone only through a new App Store build.

- Status: active
- Owner: Claude Code (bb thread thr_d8aek5989c)
- Branch: `bb/mobile-app-ui-and-feature-refinements-thr_d8aek5989c` (a bb-managed worktree, outside the main checkout)
- Last updated: 2026-12-26 (27 Dec, after the follow-up batch)

## Savannah's answers (26 Dec 2026)

- Dropped, already fixed in the latest build: the Decide limit, "bring back trailers", both search items (Blade Runner 2049 and The Green Mile for "shows like Sex and the City").
- Watch status: a movie only had "I've watched". It should be a "Watch status" button with choices, Didn't finish above all, and changeable afterwards.
- Glass: Apple's own Liquid Glass.
- Vertical video in For You: trailers autoplaying, ideally a studio's own YouTube Short or TikTok cut. Paid ads later, not now.
- The five "needs work" items (first onboarding screen, Settings, Calendar, Write a review, Top 10 TV/Movies switch): use judgment, show before and after.
- The tagline line: she forgot what it was for and asked whether the app says anything like it today.

## Done (type check, lint, unit tests, copy check and `pnpm run check` pass; NOT run on a simulator)

- Title page: Watch status menu (system action sheet), status changeable after picking, no bookmark on Want to watch, bigger stars, review and note buttons and boxes, new section order. Rule in `packages/core/titleStageB.js` (`titleStatusChoices`), tested.
- Feedback: every new save shows "Saved to Want to watch" (one seam, `apps/mobile/lib/configureCore.ts`), status moves and a saved review confirm too. `NoticeToast` redrawn on glass with a tick.
- For You and Home feed cards (`FeedCard.tsx`): the card follows the finger and slides to the next; pull down on the first For You pick for new picks (`refresh` in `useForYou.js`, event `for_you_refreshed`); the tabs strip no longer opens the title; describe box as wide as the tab bar.
- Home: "Global Top 20 / This week worldwide" (shared wording, so web's Home says it too), On this day moved above it with no Details button, no Movie/TV corner tag on posters, Top 10 platform marks are rounded squares, TV/Movies switch redrawn.
- Bookmark is the one save icon (was a plus on Home posters, the day sheet and onboarding picks).
- Share wording says "Plot" in sentences (`copy/sharing.js`, `copy/settingsView.js`).
- Liquid Glass through one component (`GlassSurface.tsx`): tab bar, describe box, both toasts, round buttons and pills on artwork. Design rule updated in `docs/design/shared-design-system.md`.
- Calendar: a dot under days with a release, a ring on the tapped day, a Today button on other months, one tag per row, rows flush with the heading.

## Added after Savannah's second reply (26 Dec 2026)

- Share card foot says "Plot" on both apps (`SHARE_CARDS.brand`; web's `ShareCard.jsx`, iPhone's `ShareCardView.tsx`). The large faint logo behind the card is unchanged.
- Link previews say "Plot": `supabase/functions/og-card/index.ts`, `functions/save.js`, `functions/list/[id].js`, `functions/u/[username].js`. She approved this knowing it deploys to production on merge.
- Haptic taps (`expo-haptics` ~57.0.3, a new native package, so it needs a new build): `apps/mobile/lib/feedback.ts`. A "done" tap on saves, status changes and a saved review; a light tap on a star and on pull to refresh.
- Vertical trailers: researched, not built. Findings were given to Savannah in chat. In short: TMDB has no orientation field; YouTube forbids drawing anything over its player and allows one autoplaying player at a time, so a TikTok-style feed over YouTube embeds is out; TikTok's player can embed a known post but has no way to find a studio's clip for a title. The compliant route is getting vertical files from studios or a licensed trailer supplier.

## Trailer trial on For You (26 Dec 2026, Savannah: "build a lightweight version so I can see it before committing")

- Off by default: `FOR_YOU_TRAILERS_ENABLED` in `apps/mobile/lib/launchFeatures.ts`, on only when a build sets `EXPO_PUBLIC_FOR_YOU_TRAILERS=true`.
- A pick with a trailer plays it muted in a 16:9 frame under the tabs (`media` on `FeedCard.tsx`, `FeedTrailer` in `ForYouStageB.tsx`, `muted` on `TrailerPlayer.tsx`). Nothing is drawn over YouTube's player, only the pick on screen has one, and it waits 700ms so fast swipes do not start one per card.
- Known limits: phones under 780pt tall get no trailer (the frame would meet the action rail); a swipe that starts on the player goes to the player, not the card; no analytics event yet. Not run on a device.

## Simulator run (26 Dec 2026, Savannah said yes)

- The Mac's internal disk is nearly full (about 3 GB free before the run; the first build filled it and was removed). Build on the LaCie drive instead: detached worktree `/Volumes/LaCie/Developer/PLOT-worktrees/2026-12-26-iphone-sim-run` at `97d43a426`, `pnpm install` there, `npx expo prebuild --platform ios`, then `xcodebuild -workspace ios/Plot.xcworkspace -scheme Plot -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ARCHS=arm64 ONLY_ACTIVE_ARCH=NO -derivedDataPath <worktree>/.dd build`. Build succeeded.
- Simulator "Plot trial" (iPhone 17 Pro, iOS 27, `2253758C-4113-4860-A4BE-AF07C951E4AA`). Leave the two Dayzie simulators alone. Metro: `EXPO_PUBLIC_FOR_YOU_TRAILERS=true npx expo start --dev-client --port 8088` from that worktree (8081 belongs to another project). Open with `xcrun simctl openurl <udid> "plot://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8088"`. Taps: `axe` (points, 402 x 874).
- Signed up on Staging as `trial-20261226@plot-staging.test` (throwaway; password in the bb thread storage, not in the repo). Skipped Pick 5.
- Seen on screen: sign-up, Pick 5, Home with the glass tab bar, For You with the trailer playing muted and changing with the pick. Recording and screenshots are in the bb thread storage under `sim/`.
- Trailer trial findings: 5 to 10 seconds of black frame before the video starts; YouTube's own title, sound, captions and logo show over the first seconds of each trailer; some trailers have captions on; one of several scripted swipes did not move to the next pick (cause not found).
- Fade-in (Savannah, 26 Dec: "make the whole frame fade in so there's not an empty black frame"): the frame is invisible until YouTube's IFrame API reports the video playing, then fades in over 350ms (`onPlaying` on `TrailerPlayer.tsx`, `FeedTrailer` in `ForYouStageB.tsx`). Seen working on the simulator. A trailer that never starts never shows.
- Loading pill (Savannah, 26 Dec: "some sort of loader before the trailer appears, so the user can decide to wait to watch it or continue scrolling"): a "Loading trailer" pill with the system spinner sits where the trailer will appear, from 0.7s after the card settles until the video plays. It leaves after 20s or when YouTube reports an error (`onFailed` on `TrailerPlayer.tsx`). Wording is `FOR_YOU.trailerLoading`. Seen working on the simulator.
- Open question to Savannah: Home's "Tap + to save" (shared with web, `homeStageB.js` `popular.sub` and `becauseSaved.sub`). Recommended "Tap the bookmark to save."; web's rail icon not yet checked. Not changed.
- Trailers ON by default (Savannah, 26 Dec: "this is good turn on"): `FOR_YOU_TRAILERS_ENABLED` is now on unless `EXPO_PUBLIC_FOR_YOU_TRAILERS=false`. New event `for_you_trailer_played` (`media_type`), once per pick when the video first plays; documented in `docs/analytics/README.md`. The line above saying "Off by default" is superseded.
- Save is the first action on every For You pick, then Seen it (Savannah, 26 Dec: "make save the first action/button across every single media type"). Seen on the simulator. Home's cards already had Save first. Web's For You not checked.
- Onboarding screens captured on the simulator (bb thread storage `sim/ob/onboarding.html`) with a second Staging throwaway, `trial2-20261226@plot-staging.test` (same password file). Flow as built: Create account, Pick 5, then Home; services and alerts are steps 2 and 3 of Home's "Get set up" card, not screens of their own. `app/onboarding/services.tsx` was not reached.
- Savannah on the Create account card (26 Dec): "there's too much going on here". Proposal sent, nothing changed yet: awaiting her yes.
- Noticed: the Netflix import sheet runs two sentences together ("Viewing activity with dates Netflix exports don't include ratings."). Sign in shows the "We'll email you tips" opt-out, which belongs to sign-up.
- Metro must NOT be started with `CI=1`: that turns off file watching and edits never load.
- Noticed: Home's "Popular this week" still says "Tap + to save" but the badge is now a bookmark.
- Not yet looked at on the simulator: title page, Calendar, Settings, toasts, pull to refresh, share card.

## Sign-up, onboarding and wording batch (26 Dec 2026, Savannah's seven items)

- Sign up and Sign in on iPhone: the "Don't email me tips and updates" box is gone; the switch is Settings' "Tips and updates", which already existed. So every iPhone sign-up starts with tips emails on. Web's sign-up still has its box. Worth a look for EU and UK consent.
- The whole sign-in panel is Apple glass (`GlassSurface` with the new `scheme="light"` prop and a white wash, `app/(auth)/index.tsx`).
- Onboarding: "Let's get started", no count, Continue opens after one answer, Skip stays. Books and Games tabs on iPhone (`PICK_TABS_ALL_MEDIA`, `loadPickTitles` asks `loadCatalogPicks` for the popular list, search uses `searchCatalog`). A book or game is saved with `saveMediaItem` from `OnboardingFlowContext.tsx`. Web has the new heading, rule and words but not the two tabs.
- **No Audiobooks tab:** the catalog has no list or search of audiobooks, so there is nothing to show. The words ("Want to listen", "Listened") are ready in `copy/onboardingFlow.js`.
- Words: Watched (movie, TV, anime), Read, Listened, Finished (game), in onboarding, For You and Home's card (`wantFor`/`doneFor`). The library's own status list still says "Beaten" for a game (`STATUS_LABELS`), not changed.
- No kind label on artwork: onboarding tiles and the shared poster tile (`HomeSections.tsx`, used by Library and Home shelves). Still there, not touched: Search results, History rows, the title page.
- Bookmark on artwork is cream on the round glass button, not a pink disc (onboarding tiles, Home's "Popular this week").
- Seen on the simulator with a third Staging throwaway (`trial3-20261226@plot-staging.test`): glass Create account, the new onboarding with Books and Games, one movie, one book and two games picked, Continue, and all four in the Library under Want and Finished. Pictures in bb thread storage `sim/ob2/`. Sign in was not re-captured (same panel).
- Still says five: Home's "Add 5 titles" setup step and "Tap + to save. Five gets you started." It counted only the movie ("1 of 5") after four picks.

## Follow-up batch (27 Dec 2026, Savannah: "action all of these")

- Home's setup step has no number: "Add your first title", ticked by one title, and books, games and anime count (`deriveHomeSetup` in `packages/core/homeStageB.js`; `HOME_SETUP_TITLE_TARGET` is gone; both apps add `media.rows.length`). The shelf line is "Save anything that looks good." with no icon named, because web's button is a plus and iPhone's a bookmark. This wording and rule reach the website too.
- No kind chip on Search (poster tiles and result rows), History rows or the title page. The kind is plain text in the line under the title ("Movie · 1989 · Fantasy", "Movie · Watched Dec 26", "Movie · 2026 · 2h 32m"). The book and game page (`media/[id]`) still has a small "Game" chip beside the cover, not on it; left alone.
- A finished game says "Finished", not "Beaten", everywhere (`STATUS_LABELS` in `packages/core/mediaCatalog.js`). `supabase/functions/_shared/mediaCatalog.generated.js` was regenerated, so merging redeploys the functions that use it.
- Create account has no line under its heading, and the magic link is on Sign in only (`app/(auth)/index.tsx`).
- Netflix import sheet reads "Viewing activity with dates. Netflix exports don't include ratings."
- Her next message, same day: the services sheet's Save button is on the right (and the import sheet's main button, same rule). Tab order on iPhone is Home, For You, Calendar, Library (`STAGE_B_PHONE_ORDER` in `app/(app)/_layout.tsx`; web's order is unchanged).
- Mock-ups for "Library becomes your profile picture, Library reached through the profile": bb thread storage `sim/nav-mockups.html`, three options (A library is the profile, B profile with Library / Activity / Insights, C profile first with Library as a row). Recommended A. Nothing built; waiting for her pick.
- Seen on the simulator (pictures in `sim/ob3/`), with a fourth Staging throwaway `trial4-202@plot-staging.test`. Possible bug, not confirmed: in onboarding, Continue did nothing while the "Import instead" panel was open; it worked once the panel was closed.

## Profile tab and four follow-ups (27 Dec 2026, Savannah: "i like option B and the icon itself in the nav", "action all of these")

- Profile tab built as option B: `apps/mobile/components/stageB/YouStageB.tsx`, shown by `app/(app)/my-lists.tsx`. Picture and name (opens your public profile), a Settings button, and a Library / Activity / Insights switch. Library, History (`HistoryStageB`) and Insights (`InsightsEmbedded` in `app/(app)/insights.tsx`) each take an `embedded` prop that drops their own bar and heading. The header steps aside while a Library shelf or list is open. Library's Insights card is hidden inside the tab.
- The last tab's icon is your picture or initial with a ring when selected (`TabAvatar` in `app/(app)/_layout.tsx`). Read as "Profile". I took "the icon itself" to mean the picture, the first of the three icon choices; not confirmed by her.
- The switch is drawn in the app (ink pill), not Apple's segmented control: the system one is a native package this build does not have. Swap it at the tab-bar step of `docs/ops/iphone-system-ui-plan.md`.
- New event `profile_view_changed` (`view`), documented in `docs/analytics/README.md`.
- Book and game pages: the "Game" / "Book" chip is plain text leading the line under the title (`MediaItemView.tsx`).
- "Finished" and the server: the shared file is used by `catalog-search` and three `_shared` modules. `pnpm run edge:check` run outside the sandbox passes in full (36 functions, 398 tests, lint). Merging still redeploys them.
- The onboarding "Continue does nothing" report was NOT an app bug. Reproduced with a fresh account: the simulator's developer gear, dragged just above Continue, swallowed the taps; a tap clear of it worked with the import panel open. Turn the gear off in the developer menu ("Tools button") after each reinstall.
- Staging throwaways made today: `trial4-202@`, `trial5-1227@`, `trial6-1227@plot-staging.test`. Pictures: `sim/ob4/`.

## Seven notes on Home, pop-ups and import (27 Dec 2026, Savannah, with screenshots)

Her screenshots (taken 12:38 to 12:43) showed things already changed in `c2c71499c` and `d12f2a412` ("Add 5 titles", the MOVIE band, the pink bookmark, the "0 of 5" meter), so the simulator she looked at was not on the latest code. Not explained yet.

1. Pop-ups: `apps/mobile/components/Dialog.tsx` now uses the system `Alert` (confirm, notice) and `ActionSheetIOS` (choose). All 16 `useDialog()` callers convert with no change; `dialog` is always null. A lowercase "plot" in a title becomes "Plot" because a system alert cannot draw the wordmark.
2. Rate card (`HomeTopCard.tsx`): card padding 16 to 12, gap 12 to 8, stars 34 to 30. This is the shared `card` style, so the list, import and rate-the-app cards tighten too.
3. Get set up (`HomeStageB.tsx`): card padding 20/16 to 8, rows 14/16 to 10/12. Open steps now state the benefit (`packages/core/copy/homeStageB.js`, shared with web).
4. Greeting removed from iPhone Home only. Web still shows it; the copy and `greetingPart` stay in core for web.
5. Image band: already gone in the current code (`Cover` in `HomeStageB.tsx` draws no label). No change.
6. Import button: already right-aligned in `c2c71499c`; label is now "Import" (`onboardingFlow.js`, web too).
7. "0 of 5" meter: already removed from iPhone onboarding in `d12f2a412`. No change.

Then (Savannah: "action these"): "Import" moved to `COMMON.import` and the four modules read it; `signupLinks.generated.js` and `titleRenderer.generated.js` regenerated because they bundle `common.js` (merging redeploys the Supabase functions that use the first). Web Home story tests pass (12) with the new setup wording. Metro restarted for the simulator.

Then (Savannah: "do the apple pop up but with our colour for the main button"): new local native module `apps/mobile/modules/plot-alert` presents `UIAlertController` itself with `colors.accent` as its tint, because React Native's `Alert` cannot be tinted. `Dialog.tsx` uses it for confirm and notice and falls back to `Alert.alert` when the module is missing (a build made before it). Action sheets (`choose`) are untouched and stay system blue. Needs a native rebuild: done for the simulator (pod install + xcodebuild in the LaCie worktree), seen pink on the push permission question. The next TestFlight build picks it up by itself.

Then (Savannah: "all of this copy the heading and body copy can be improved"): the setup card reworded in `packages/core/copy/homeStageB.js` (shared with web): "Make it yours", "Add something you love", "Tell us what you stream", "Never miss a release", each with a benefit line. The alerts step has its own heading now, no longer `EPISODE_ALERTS.promptAction`. Seen on the simulator; web Home story tests pass (12).

Open question from Savannah ("where is the rest of home?"): by design a new account gets the short Home (setup card, Up next, one rail) until the card is finished or closed (`homeStageBMode` in `packages/core/homeStageB.js`). Recommended showing the full Home under the card; not changed, awaiting her yes.

## Home charts, Library tools, For You (27 Dec 2026, Savannah, six messages in one turn)

- Top 10 chart on new accounts' Home too, on the default platforms until services are picked, then only theirs (`chartsForServices` in `packages/core/usePlatformCharts.js`, tested). A banner on the chart ("These are the most popular platforms. Pick the ones you want to see." / Customize) opens the services picker while none are picked. NOT seen on the simulator: Staging's `platform_charts` table is empty, so the card hides itself.
- "Tell us what you stream" removed from the iPhone setup card: `deriveHomeSetup({ servicesStep: false })`. Web still has three steps. Savannah: "this whole panel needs a rethink"; ideas sent, nothing built.
- Library inside the profile tab: sort, plus and search sit at the end of the chips row. Grid/List switch is two icons (`grid`, `list` added to `packages/core/icons.js`). Seen.
- For You loads with the app (`lazy: false` on its tab) so no loading page on tap; `for_you_viewed` and the trailer wait until the tab is on screen. Seen: content 0.4s after the tap.
- "Picks are getting personal" waits for three picks (`FOR_YOU_PERSONAL_AFTER`), shows 3s, fades out. NOT seen (the test account had already used its one showing).
- "Next pick" line removed from For You (kept for VoiceOver). First visit: the card lifts twice (`hint` on `FeedCard`), once per device (`forYouSwipeHintSeenKey`). Seen with a temporary key.

## Full Home, one-action setup card, faster trailers (27 Dec 2026, Savannah)

- Full Home for new accounts on iPhone: `FULL_HOME_FOR_NEW` in `HomeStageB.tsx` makes the layout 'returning' while `homeStageBMode` still decides whether the setup card shows. The old short-page code is still there behind the flag. Web is unchanged (still the short page). Home opens on the page, not the Up next cards, while the card shows.
- Setup card is now `SetupNext`: only the next step, as a heading, a benefit line and one pink button ("Find a title" / "Turn on alerts"), with "Step 2 of 2" and the X. `SetupStep` removed. New copy keys `setup.stepOf`, `steps.*.action`.
- Trailers: `TrailerDeck` in `TrailerPlayer.tsx` is one WebView kept loaded for the whole feed; each pick calls `loadVideoById` instead of building a new player. Wait before starting cut 700ms to 250ms. `titleTrailerKeys` (core, tested) gives up to three candidates; a refused video, or one not playing after 8s, is followed by the next. Timed on the simulator: first trailer about 8s after first opening For You, later picks about 2.5 to 3.5s after the swipe. Two picks showed no trailer and no pill (no YouTube video listed, most likely; not confirmed).
- Metro restarted for this (task `bykrpbysa`, 2h limit).

## Four follow-ups (28 Dec 2026, Savannah: "fix all of these")

- First trailer: `TrailerDeck` takes `primeKey`; while For You is not on screen the first pick's video is started, paused on its first frame and wound back (`plotPrime`). Timed on the simulator: first trailer about 5s after opening For You (was about 8s); later picks about 3s.
- Tip card hidden while the setup card shows, unless it is one that must be seen now (`topCard.opensPage`).
- Old short-Home code deleted from `HomeStageB.tsx` (rails, `forYouCard`, `PosterCard`, `Mode`, the flag). Web still has its short page.
- Staging now has this week's Netflix Top 10 (`scripts/sync-netflix-top10.mjs` run against PLOT Staging with Staging's secret key, fetched through `SUPABASE_STAGING_ACCESS_TOKEN`; the other platforms need the paid-quota script and were not loaded). Chart and banner seen on the simulator.
- "Picks are getting personal" seen on the fourth pick (with a temporary storage key in the build worktree, since restored).
- Found and fixed: a pick could show the previous pick's picture until its own loaded (`key={artUri}` on the art in `FeedCard.tsx`). Fix not yet looked at on the simulator.
- Metro restarted (task `bbav7xlkv`, 2h limit).

## Waiting on Savannah

- **Simulator run: she said "not now" (26 Dec 2026).** Two Dayzie simulators were running on the Mac. Until it is run, nothing above has been seen on a screen, and there are no before and after pictures. Ask again before starting one.
- **First onboarding screen (she means both "Create your account" and "Pick 5") and Settings:** not started. They need the simulator to judge by eye. The sign-up screen is also step 7 of `docs/ops/iphone-system-ui-plan.md` ("rebuilt once, in the system style"), so a redesign there is that step.
- **The tagline** ("Your go-to guide to the plots that make us feel something, across movies, TV, books and games."): the nearest line today is the sign-up screen's "Keep track of everything you watch, read, play and listen to." (`AUTH_PAGE.subheading.signup`, shared with web). Not changed; she has not said where it goes.
- **Vertical trailers in For You:** her decision on which route to take (see above).

## Next action

Savannah reviews the profile tab. Open: Activity shows finished movies and shows only (no books, games or reviews yet); the tools row under the switch could be tightened. Settings is not started. More updates are coming from her.

## Checks

- `pnpm run check`: pass. `pnpm --filter @plot/mobile run typecheck`: pass. ESLint (mobile): 0 errors, no new warnings.
- `node --test packages/core/tests/unit/*.test.js`: 2371 pass. `pnpm run copy:check`: pass.
- `pnpm run edge:check`: every function type-checks and 398 shared tests pass; the script's last step writes to `/tmp`, which the sandbox refuses, so `deno lint` was run directly (195 files, clean). `pnpm run mobile:deps`: pass.
- `pnpm run test:unit`: pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres the sandbox refuses (unrelated to this branch).
- After the sign-up and onboarding batch: `pnpm run check` pass, mobile `tsc --noEmit` pass, `copy:check` pass, `onboardingPick5.test.js` 14 pass. Storybook's interaction tests for the web onboarding story were not run.
- After the 27 Dec follow-up batch: `pnpm run check` pass, mobile `tsc --noEmit` pass, `copy:check` pass, `pnpm run test:unit` pass (823 + 2374 + 159). `edge:check`: types and 398 tests pass; its lint step cannot write to `/tmp` in the sandbox. Storybook interaction tests not run.
- After the profile tab: `pnpm run check` pass, mobile `tsc --noEmit` pass, `copy:check` pass, `pnpm run test:unit` pass (823 + 2374 + 159), `pnpm run edge:check` pass in full.

## App-level trailer player (28 Dec 2026, after "ok let's try this thanks")

In plain words: the first trailer on For You now shows about one second after the tab is tapped (it was about 8 seconds, then about 5). The player no longer lives inside the For You screen, where iOS put it to sleep until the tab opened. It lives beside the tabs and gets the first trailer ready while the person is still on Home.

- `apps/mobile/components/stageB/TrailerHost.tsx` (new): `TrailerHostProvider` holds the one `TrailerDeck`; `useTrailerSlot()` lets the For You card say where the frame is, which video to play or prime, and when to show it.
- `apps/mobile/app/(app)/_layout.tsx`: wraps `<Tabs>` in the provider (only when `FOR_YOU_TRAILERS_ENABLED`).
- `apps/mobile/components/stageB/ForYouStageB.tsx`: `FeedTrailer` is now only a measuring slot plus the loading pill. Priming happens only for people who have opened For You before (`openedBefore`).
- Idle player placement, tried in this order: 1% opacity above the tabs (fast, but a ghost showed through Home's glass card); parked off-screen with translateX (no ghost, but the player slept and the trailer never started); `zIndex: -1` behind the tab screens (fast and no ghost). Keep the third.
- Measured on the simulator (`sim/ob9/m3`): trailer on screen at about 1.1s after the tap; Home shows no ghost.
- Checks: mobile `tsc --noEmit` clean; `pnpm run check` exit 0; `copy:check` pass; `test:unit` 823 + 2376 + 159 pass.
- Not checked: a real iPhone (simulator only), and a slow connection. Priming is not limited to Wi-Fi.
- Last updated: 28 Dec 2026, about 11:20.

## Website Home matches iPhone; alert promise line deleted (28 Dec 2026)

In plain words: a new account on the website now gets the whole Home with a small setup card on top that asks for one thing at a time with one button, the same as iPhone. The line "We'll only ping you for your titles" is gone. Savannah said yes to both on 28 Dec 2026; she also said background trailer loading on mobile data is fine as long as it costs Plot nothing (it does not; the video comes from YouTube).

- `apps/web/src/components/stageB/HomeStageB.jsx`: no short Home. For You pick, Out this week and the shelves load for every settled account; rails, the card's inline search and the import line are removed.
- `apps/web/src/components/stageB/HomeStageBView.jsx` + `HomeStageB.css`: `SetupNext` replaces the three-step card; `mode`, `rails`, `cards` props removed.
- `apps/web/src/stories/HomeStageB.stories.jsx`: `SetupOneStepAtATime` and `NewUserSeesFullHome` replace the three old setup tests.
- `packages/core/copy/homeStageB.js`: `alerts.subDone` deleted, plus setup wording nothing reads any more (old card title/body, search and import lines, `becauseSaved`, `popular`).
- Decisions made without asking (reversible): the website keeps "Good evening, Sam." and keeps three steps (services is still a step there; iPhone asks on the Top 10 chart instead).
- Left in core, now unused by either app: `railTitles`, `savedSeed`, `useQuickAddSearch` (they have tests).
- Checks: Home Storybook tests 11 passed; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 823 + 2376 + 159 pass; mobile `tsc` clean. Looked at in Storybook at desktop and phone widths (`sim/ob10`). Not looked at in the real web app signed in.
- Last updated: 28 Dec 2026, about 11:50.

## Website: greeting removed, two-step card, services banner on the chart (28 Dec 2026)

In plain words: the website's Home no longer says "Good evening". Its setup card now has two steps like iPhone, and the Top 10 chart shows the popular platforms with a banner that opens the services picker. Savannah said yes to all three on 28 Dec 2026.

- `apps/web/src/components/stageB/HomeStageBView.jsx`, `HomeStageB.css`: visible greeting replaced by a screen-reader-only `<h1>` ("Home").
- `apps/web/src/components/stageB/HomeStageB.jsx`: `servicesStep: false`; passes `onPickServices` to the shelves.
- `apps/web/src/components/stageB/HomeShelvesStageB.jsx`, `HomeShelvesStageBView.jsx`, `HomeShelvesStageB.css`: `chartsForServices` filter and the `.hs-chart-banner`.
- `packages/core/copy/homeStageB.js`: `greeting` deleted. `packages/core/homeStageB.js`: `greetingPart` and its test deleted (nothing read them).
- Note: the banner's button and Home's layout button are both called "Customize" on the website.
- Checks: Home Storybook tests 12 passed; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 823 + 2375 + 159 pass; mobile `tsc` clean. Pictures in `sim/ob10/web2-*.png`.
- Metro restarted about 11:50 (task `bgnav4w4f`), stops by itself about 13:50.
- Last updated: 28 Dec 2026, about 11:55.

## Services prompt moved under the Top 10 chart (28 Dec 2026)

In plain words: the pink banner above the chart is gone. Under the chart there is now a line, "Showing the most popular platforms. See charts for what you stream.", with a "Pick services" button, on the website and iPhone. Savannah picked this design (mock-up D) and the wording on 28 Dec 2026. It also ends the two-buttons-called-"Customize" problem on the website.

- `packages/core/copy/homeStageB.js`: `page.charts.customize` body and action reworded.
- `apps/web/src/components/stageB/HomeShelvesStageBView.jsx`, `HomeShelvesStageB.css`: `.hs-chart-foot` replaces `.hs-chart-banner`.
- `apps/mobile/components/stageB/HomeSections.tsx`: `chartFoot*` styles and a primary `Button` replace the banner.
- Mock-ups kept at thread storage `mockups/chart-customize.html`.
- Checks: Home Storybook tests 12 passed; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 0 fail; mobile `tsc` and eslint clean. Seen in Storybook (`sim/ob10/d-2.png`) and on the simulator (`sim/ob10/sim-chart-a.png`). The button was not tapped on the simulator.
- Metro restarted about 13:55 (task `b79pzzvqj`), stops by itself about 15:55.
- Last updated: 28 Dec 2026, about 14:00.

## Website "Customize" is now "Customize Home" at the bottom of the page (28 Dec 2026)

In plain words: Savannah said the button customizes the whole Home, not one section. On the website it sat mid-page above "Your library" and just said "Customize". It now says "Customize Home" and sits centred under the last shelf, the same place and name as on iPhone.

- `apps/web/src/components/stageB/HomeShelvesStageBView.jsx`, `HomeShelvesStageB.css`, and the story assertion.
- Checks: Home Storybook tests 12 passed; `pnpm run check` exit 0; `copy:check` pass.
- Pictures for chat must be an HTML page with the image embedded (thread storage `mockups/*.html`); a bare PNG directive does not load.
- Last updated: 28 Dec 2026, about 14:15.

## "Coming soon" no longer repeated on each card (28 Dec 2026)

In plain words: on the "Most anticipated" shelf every card said "Movie · Coming soon" under a heading that already says "Coming soon". Each card now just says "Movie", on the website and iPhone (Savannah, 28 Dec 2026).

- `packages/core/copy/homeStageB.js` (`captions.comingSoon` deleted), `apps/web/src/components/stageB/HomeShelvesStageB.jsx`, `apps/mobile/components/stageB/HomeShelvesStageB.tsx`, story fixture.
- Checks: Home Storybook tests 12 passed; `pnpm run check` exit 0; `copy:check` pass; `test:unit` 0 fail; mobile `tsc` clean. Not looked at on screen.
- Last updated: 28 Dec 2026, about 14:25.

## Most anticipated: release dates and a save prompt (28 Dec 2026)

In plain words: each card on "Most anticipated" now shows the day the movie opens ("Jan 16", with the year when it is not this year), and a line under the shelf says "Save any of these and we'll tell you the day it's out." Website and iPhone. Savannah asked for both on 28 Dec 2026.

- The promise is real: `supabase/functions/movie-release-notifications` writes an in-app notification on release day for any movie on a list. It is in-app only (not a phone push).
- The shelf is movies only today (`anticipatedMoviesFrom` in `packages/core/useDiscover.js`). If other kinds are added, put the kind back beside the date.
- No icon is named in the line: web saves with a plus on the card; iPhone shelf tiles have no save button, saving is on the title's page.
- Files: `packages/core/copy/homeStageB.js` (`anticipated.note`), web `HomeShelvesStageB.jsx` / `HomeShelvesStageBView.jsx` / `HomeShelvesStageB.css`, mobile `HomeSections.tsx` / `HomeShelvesStageB.tsx`, story fixture. Web hides the line for read-only accounts.
- Checks: Home Storybook tests 12 passed; `pnpm run check` exit 0; `copy:check` pass; `test:unit` 0 fail; mobile `tsc` clean. Seen on the simulator (`sim/ob10/ant-1.png`); web not looked at on screen.
- Last updated: 28 Dec 2026, about 14:40.

## Evening batch: Home opens on the page, compact setup card, calendar switch (28 Dec 2026)

In plain words: Home on iPhone no longer starts with the full-screen "Up next" cards; it opens straight on the Home page. The setup card is smaller with a small button on the right. "From the title you just added" is gone. The For You card on Home has no "Not for me". For You has no "Loading trailer" pill. The Calendar's Upcoming / Released / All switch looks like the profile tab's switch. All asked for by Savannah on 28 Dec 2026.

- `apps/mobile/components/stageB/HomeStageB.tsx`: `view` starts at `'page'`; the back pill is removed; the full-screen cards (`HomeFeedStageB`) are now reached only from the Describe tip. `SetupNext` redesigned (title, sub, X; then step count left, `size="sm"` button right). Up next has no sub line for a new account. "Not for me" removed from the Home For You card (still on the For You tab and in `HomeFeedStageB`).
- `apps/mobile/components/stageB/ForYouStageB.tsx`: `FeedTrailer` draws nothing while a trailer loads.
- `apps/mobile/components/stageB/CalendarStageB.tsx`: `scope*` styles copied from `YouStageB.tsx`'s switch.
- Copy removed: `upNext.subNew`, `upNext.subNewShort`, `feed.backToFeed`, `feed.backToFeedLabel` (homeStageB.js), `trailerLoading` (forYou.js). Web's Up next also has no sub line for a new account.
- Merged `origin/main` into this branch (clean, no conflicts). Reason: main's migration `20261228100000_watchlist_row_named_watchlist` is on Staging, so the older code here (looking for "My List") could not load the watchlist on the simulator.
- The Playwright headless browser had gone from this Mac's cache; reinstalled with `npx playwright install chromium`.
- Checks after the merge: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 836 + 2377 + 159 pass; Home Storybook tests 12 passed (before the merge). `edge:check` not rerun after the merge (the merge brought in edge function changes from main, none from this branch).
- Seen on the simulator: `sim/ob11/home.png`, `cal.png`, `fy.png`.
- Open: whether to delete the full-screen cards and Describe search from Home entirely, or give Describe a new home.
- Metro restarted about 20:15 (task `bnfw4g46v`), stops about 22:15.
- Last updated: 28 Dec 2026, about 20:30.

## Floating Describe button (28 Dec, about 21:00)

Savannah asked for "Describe what you want to watch" on Home and For You as a round floating button she can move, that docks on the side edges and opens the search bar on tap.

- `apps/mobile/components/stageB/DescribeButton.tsx` (new): `DescribeButtonProvider` wraps the tabs in `app/(app)/_layout.tsx`. Shows the button on `/` and `/for-you` only when the phone's language model reports `available`. Drag, spring to the nearer side edge, place saved on the phone (`plot.describeButton.place.v1`). A tap opens `DescribeSheet`. Custom chrome at Savannah's explicit request.
- `DescribeBar.tsx`: the typing sheet is now the exported `DescribeSheet`; the bar reuses it.
- `DescribeMatchesStageB.tsx` + route `app/(app)/describe.tsx` (new): the answers screen. Replaces `HomeFeedStageB.tsx` (deleted). Save is the first action.
- `HomeStageB.tsx`: the full-screen Up next cards view is gone; the Describe tip opens the same sheet.
- Copy removed from `homeStageB.js`: `feed.tabs.upNext`, `feed.tabs.moreLikeThis`, `feed.counter`, `feed.counterLast`.
- No new analytics event: the search itself already reports through the shared describe path.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 836 + 2377 + 159 pass. Seen on the simulator: button on Home and For You, tap opens the sheet, a suggestion opens answers, the cross returns to Home, drag to the left docks and is remembered across tabs. Not seen: a real iPhone, VoiceOver, the place surviving an app restart.

## Recent requests on the Describe sheet (28 Dec, about 21:30)

Savannah: "work on the interaction after i've actually entered something, like how do i get to previous searches".

- `packages/core/useRecentSearches.js`: `describeRequestsKey(userId)`, a separate per-account list for typed requests.
- `apps/mobile/components/stageB/DescribeBar.tsx`: `rememberDescribeRequest` saves a request that had answers (newest first, 10 kept, on the phone only). `DescribeSheet` shows the last 3 under "Recent searches" with "Clear", in place of the three examples once there is one. On the answers screen the bar opens the same sheet with the current request above the earlier ones. The dim went from 0.55 to 0.7 so the list reads over artwork. Opening or clearing sends the existing `recent_search_opened` / `recent_searches_cleared` events (no new event, no search words sent).
- `DescribeMatchesStageB.tsx`: calls `rememberDescribeRequest` when a request is understood.

Checks: `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 836 + 2377 + 159 pass. Seen on the simulator: recent list after one search, a second typed search, the list on the answers screen, the button's place surviving an app restart, Save first on the answers card. Not seen: tapping a recent, Clear, a real iPhone.

Trap: another thread (`thr_karxq2dp89`) runs its own live server on port 8081. After a restart the simulator once loaded that older copy instead of port 8088. Open the app with the 8088 link and do not tap the launcher blindly. Do not stop the 8081 server.

Open questions put to Savannah again (no answer yet): bookmark on iPhone shelf cards; release alert as a phone push; Most anticipated sorted soonest first; "Customize Home" at the top.

## Home's top bar: glass buttons, no bar (28 Dec, about 21:40)

Savannah: make the notification and search icons glass so the full glass bar across the top is not needed; the plot title can disappear on scroll.

- `apps/mobile/components/GlassHeader.tsx`: `bare` prop draws no blur and lets touches between the buttons reach the page.
- `apps/mobile/components/ScreenHeaderBar.tsx`: `glassButtons` wraps the bell and Search in `GlassSurface`; `logoOpacity` fades the wordmark.
- `apps/mobile/components/stageB/HomeStageB.tsx`: Home uses all three; the wordmark is gone after 40pt of scroll.
- Home only. Calendar, profile and Settings keep their bar.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass. Seen on the simulator at the top and scrolled. Not seen: Dark theme, Reduce Transparency, a real iPhone.

Simulator rule after two stray taps on 28 Dec: take a picture and read it before every tap or swipe that follows a restart or a scroll; never reuse coordinates from an earlier screen. Staging read at 21:40 showed no alert settings row for the test account, so nothing was switched on.

## Bookmarks on Home shelves, Most anticipated soonest first (28 Dec, about 21:50)

Savannah's answers: bookmark on shelf posters "yes all titles should have this"; soonest first "yes"; Customize Home at the top "if you can do it nicely, otherwise maybe this should sit in settings"; lock-screen release alert "this is a premium feature isnt it?".

- `apps/mobile/components/stageB/HomeSections.tsx`: `SaveDot`, a round glass bookmark on every `PosterShelf` tile that passes `onToggleSave`, and a plain bookmark at the end of every Top 10 row. It is a sibling of the poster's button, not a child.
- `apps/mobile/components/stageB/HomeShelvesStageB.tsx`: Home's discovery shelves, pinned shelves and the chart pass `watchlist.toggle(..., { source: 'home_shelf' })`. Not on a read-only account. Library shelves and "Out this week" have none: those titles are already the person's own.
- `packages/core/watchQueued.js`: a `home_shelf` save no longer opens the title page (`HOME_SHELF_SOURCE`). This also changes the website's Home shelf bookmark, which used to open the title after a save. Test extended.
- `packages/core/useDiscover.js`: `anticipatedMoviesFrom` takes TMDB's ten most popular, then orders them by release date. Web and iPhone both read it. Test added.
- Lock-screen alerts: already built as Premium. `supabase/functions/send-push` covers `movie_release` and `_shared/pushDelivery.js` `pushBlocked` refuses non-Premium. Nothing to build.
- Customize Home: already a row in Settings (`app/(app)/settings.tsx`, about line 1372). The link at the foot of Home is unchanged, waiting on Savannah.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 836 + 2378 + 159 pass. Seen on the simulator: bookmarks on posters and chart rows, the filled state, remove with the Undo toast, dates in order. NOT seen: a save staying on Home after the `watchQueued.js` change (someone else began using the simulator, so I stopped driving it).

Test account `trial6-1227@plot-staging.test` now also has "Pride and Prejudice" saved by my test. Remove it from the app when the simulator is free.

## Enhanced search hidden until after launch (28 Dec, about 22:00)

Savannah: "can we actually hide the enhanced search for now we can work on this further and bring it back after launch, add it my linear".

- `packages/core/features.js`: `DESCRIBE_SEARCH_ENABLED = false`.
- `apps/mobile/components/stageB/DescribeButton.tsx`: with the switch off the provider never asks the phone's model, so there is no floating button and `useDescribeOpen()` returns null (Home's tip about it is not shown).
- `apps/mobile/app/(app)/describe.tsx`: redirects to Home while off.
- Nothing deleted. Linear SUH-683 holds what to decide before it returns.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `test:unit` 836 + 2378 + 159 pass. Not seen on the simulator: I copied the files across but did not drive it, because someone else was using it at 21:47.
## Added from bb thread thr_karxq2dp89 (28 Dec 2026, Savannah asked for these there and chose to have them made on this branch)

This thread's own worktree was clean and pushed at `635526dcd` when these were added on top. **Pull before writing here again.**

- Poster bookmark (Home shelves, Search, Library): the dark circle when not saved, the pink circle with the solid glyph when saved, the same as More like this. Home's was glass. Onboarding's glass bookmark (26 Dec decision) is unchanged.
- Top 10 by platform: "Pick services" is a round plus to the right of the line (`HomeSections.tsx`).
- Title page: the "Availability from JustWatch via TMDB" line is no longer drawn on iPhone (Savannah: the Terms page carries it). Web still shows it, and `T.watchSource` stays for web. TMDB asks for JustWatch to be credited where its data is shown, so this is worth checking against TMDB's rule.
- Title page: where-to-watch chips have a white fill (`surfaceRaised`).
- Reported "tapping the bookmark opens the detail page": not reproduced on this code. On the simulator a tap on a Home poster bookmark and on a More like this bookmark saved and stayed put.
- Checks: mobile typecheck and lint (0 errors) pass. Driven on the "Plot trial" simulator: Home poster bookmark save and unsave, More like this bookmark, the plus button drawn. The chips and the removed line were not looked at on screen.

## Customize Home leaves the foot of Home (29 Dec, early)

Savannah: "yes remove from bottom of home". Also settled: the JustWatch line stays deleted on iPhone ("this is fine it should be deleted"); "Pride and Prejudice" stays on the test account; follow-ups go on top of this branch, pulling first, so the two threads do not clash.

- `apps/mobile/components/stageB/HomeShelvesStageB.tsx`: the "Customize Home" link and its sheet are gone from Home.
- `apps/mobile/components/stageB/CustomizeHomeSheet.tsx`: the unused `CustomizeHomeLink` became `CustomizeHomeHost({ open, onClose })`, the sheet with its own wiring.
- `apps/mobile/app/(app)/settings.tsx`: under Stage B the "Customize Home" row (Appearance) opens that sheet. It used to push the older `/home-layout` page, whose shelf list is not Stage B Home's.
- Tightened Up next rows (`HomeStageB.tsx`, `92649ad14`).
- Web's "Customize Home" button at the foot of Home is unchanged: she asked about iPhone.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass; `test:unit` 836 + 2378 + 159 pass. NOT seen on the simulator: the live server stopped at 22:15 on 28 Dec and has not been restarted. Owed a look: the Settings row opening the sheet, Home with no link, the tighter Up next rows, the enhanced search gone.

Two threads write here (`thr_d8aek5989c` and `thr_karxq2dp89`). Run `git pull --rebase` on this branch before every commit.

## iPhone Settings is one list (29 Dec, about 14:15)

Savannah: Settings had too many layers (row, then a second screen, then a tab, then a row). She approved the single-list mock-up (`mockups/settings-rethink.html` in thread storage) with two changes: the risky rows move off the front page, and Sign out is last.

- `apps/mobile/app/(app)/settings.tsx`: `LiveSettingsScreen` takes `view` (`front` | `profile` | `legal` | `connections`), `onOpen`, `onDelete`, `onPremium`, `premiumRows`. Its groups are now blocks shown by `shows(block)`: `VIEW_BLOCKS[view]` under Stage B, `SECTION_OF[block] === active.id` when the chips choose (Stage B off, unchanged behaviour, block order within a section differs slightly). Under a view there are no chips, no search field and no section heading. The account card opens `profile`. The account group was split into profile rows and a "Look and layout" group; Support was split into its two actions and a legal group. The Light, Dark, System picker no longer wraps at standard text sizes.
- `apps/mobile/components/stageB/SettingsStageB.tsx`: no card list of its own any more. It hosts `Live` at one view, draws the back chevron, builds the Premium rows (See what you get, Manage subscription, What you track, People you follow) and owns the paywall, FreePlanChangeSheet, DeleteAccountStageB, the follow offer and Import your history. Old links: `?section=connections` opens Import your history, `account` and `privacy` open the profile screen, `?premium=1` opens the paywall, `?source=` opens the import controls, anything else is the list.
- `packages/core/copy/settingsStageB.js`: `groups.look`, `groups.legal`.
- `packages/core/settingsStageB.js` is unchanged; web still reads `settingsStageBGroups`. The iPhone no longer calls it (only the data groups under Import your history).
- Web Settings untouched (Savannah did not answer; my recommendation was to leave it).

Front list order: account card, alerts (streaming, episodes, push), where you watch, what you watch, look and layout, Plot Premium, your data (import row), calendar, export, emails, support (bug, feedback, legal row), Sign out.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline); `copy:check` pass (1617); `test:unit` 836 + 2378 + 159 pass (run before the last picker tweak). Seen on the simulator as the free test account: the whole front list, the legal screen, back, the profile screen with reset and delete, the picker on one line. NOT exercised: any switch or save, Import your history from the new row, delete account, the paywall row, a Premium account, deep links, Dark theme, large text.

## Setup card is one row with a pink round button; shorter switch lines (29 Dec, about 15:30)

- `apps/mobile/components/stageB/HomeStageB.tsx` `SetupNext`: no "Step n of N"; title and sub, then a 36pt pink circle (bell for alerts, plus for the other steps, a spinner while alerts turn on), then the cross. Same circle as the plus under the Top 10 chart. Web's card still shows the step count (`H.setup.stepOf` stays for it).
- `packages/core/copy/streamingAlerts.js`, `episodeAlerts.js`, `settingsView.js`: one short line under each Settings switch (`b683cc483`), shared with web.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (126 warnings, baseline). Card seen on the simulator at step 2 (alerts). Not seen: step 1, the spinner, a tap on the bell.

## Main brought in again (29 Dec, about 17:00)

Merged `origin/main` at `e5cbda295` (five commits since the 28 Dec merge: news collection #2186, social and Favorites back on #2187, profile screening #2188, news shelf on #2189, moderation #2190). Seven files overlapped; resolved as:

- `packages/core/features.js`: both switches kept (`NEWS_ENABLED = true` from main, `DESCRIBE_SEARCH_ENABLED = false` from here).
- `apps/mobile/components/stageB/HomeSections.tsx`, `HomeShelvesStageB.tsx`, web `HomeShelvesStageB.jsx`, `HomeShelvesStageBView.jsx`: main's "In the news" shelf added beside this branch's shelf work.
- `apps/mobile/components/stageB/TitleStageB.tsx`: main's Favorites menu row taken.
- `apps/mobile/components/stageB/HomeStageB.tsx`: this branch's one-row setup card kept over main's older two-row card.

Checks on the merged tree: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings: main's own baseline is now 127, the extra one is in `contexts/AppDataContext.tsx` from #2187); `copy:check` pass (1620); `test:unit` 864 + 2394 + 159 pass; `edge:check` clean (38 functions); `test-storybook:web` 171 pass. Not seen on the simulator or in a browser: the news shelf, Favorites, and Home after the merge (the live server is stopped).

## Favorites is visible on iPhone; news collector on Staging (29 Dec, about 19:30)

Savannah picked A and C from `mockups/favorites-visible.html` (thread storage).

- `apps/mobile/components/stageB/TitleStageBView.tsx` `Hero`: `favorite` prop draws a heart before Share on the artwork. Glass until it is a favorite, then a 44pt accent circle with a filled heart. `TitleStageB.tsx` passes it under the same rule as the menu row (`FAVOURITES_ENABLED && (!screenReadOnly || isFavorite)`); the row stays in the "…" menu. Same `favorites.toggleFavorite(item)`, so no new analytics event.
- `apps/mobile/components/stageB/LibraryStageB.tsx`: with no favorites at all (loaded, not filtered, not read-only) the profile shows the Favorites heading and one line, `LIBRARY_STAGE_B.page.favoritesEmpty` (new in `packages/core/copy/libraryStageB.js`). Web is unchanged.
- PLOT Staging: `news-refresh` was never deployed there, so `news_posts` was empty and Home drew no news shelf. Deployed it with `pnpm run supabase:staging -- functions deploy news-refresh --use-api` and, with Savannah's yes, ran `select public.run_news_refresh()` once: 30 stories, 17 published. The daily job (21:50 UTC) keeps it filled.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings, main's baseline); `copy:check` pass (1621); `test:unit` 864 + 2394 + 159 pass. NOT seen on the simulator: the heart, the empty line, the news shelf (Savannah was using it; the files are copied to the simulator worktree and the live server `bzuykjzzi` is up until about 20:30).

## Website matches iPhone on Favorites (29 Dec, about 19:45)

- `apps/web/src/components/stageB/TitleStageBView.jsx` `Hero`: `favorite` prop, a `tb-round` heart before Share; `.tb-round--on` in `TitleStageB.css` gives it the accent fill. `TitleStageB.jsx` passes it under the menu row's rule; the menu row stays.
- `apps/web/src/components/stageB/LibraryStageBView.jsx`: `favorites.none` draws the heading and `PG.favoritesEmpty` (`.lb-favorites-hint` in `LibraryStageB.css`); `LibraryStageB.jsx` sets it when loaded, zero favorites and not read-only.
- Stories: `NoFavoritesYet` in `LibraryStageB.stories.jsx`; the heart is clicked in `SaveToggle` in `TitleStageB.stories.jsx`.

Checks: `pnpm run check` exit 0 (127 warnings); `copy:check` pass (1621); Storybook 171 of 172 on the full run (`SmartLists > Free At Five Lists` failed once, in code not touched here, and passed on a rerun with the two changed story files: 31 of 31). Seen in Storybook (pictures in thread storage `mockups/web-favorites.html`), not in the real web app signed in.

## Favorites line shows the circle heart (29 Dec, about 19:55)

Savannah asked for the pink circle heart from the title page in the empty Favorites line, in place of the plain heart. `79803ad24`: `.lb-favorites-heart` (28px, accent fill) in `apps/web/src/components/stageB/LibraryStageB.css` and `LibraryStageBView.jsx`; `favoritesHeart` in `apps/mobile/components/stageB/LibraryStageB.tsx`.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `LibraryStageB.stories.jsx` 10 of 10. Seen in Storybook. Not seen on the simulator. Full Storybook run and unit tests not rerun after this commit.

## News cards: Read with an arrow, save, share, and a stand-in for no picture (29 Dec, about 20:15)

Savannah: one card had no picture; add save and share; "Read" with a diagonal arrow; drop "Read at Deadline".

- `packages/core/copy/news.js`: `readAt` removed, `read` and `share(headline)` added. `packages/core/icons.js`: `arrowUpRight`. `packages/core/analyticsEvents.js`: `NEWS_POST_SHARED` (`news_post_shared`, props from `newsOpenedProps` plus the helper's `method`); documented in `docs/analytics/README.md` under "News on Home".
- iPhone `HomeSections.tsx` `NewsShelf` and `HomeShelvesStageB.tsx`; web `HomeShelvesStageBView.jsx`, `HomeShelvesStageB.jsx`, `HomeShelvesStageB.css`: an action row under each post. Read (still a direct link to the article; the publication's name stays over the headline, and the screen-reader label still says where it opens), a bookmark that saves the title the story is about (`home_shelf` source, hidden on read-only accounts), and Share, which sends the publication's link with its headline.
- No picture: the title's name on the dark card, on both apps. Cause: TMDB has no artwork for that title (1 of 17 published rows on Staging has neither backdrop nor poster).

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass; `test:unit` 864 + 2394 + 159; `HomeStageB.stories.jsx` 14 of 14. Web seen in Storybook (`mockups/news-actions.html`). iPhone not seen on the simulator.

## News cards: Save and Share moved onto the artwork (29 Dec, about 20:25)

Savannah sent a picture of the Save and Share stack from Home's picture cards (an icon over its word, white, on the artwork): that is what she meant. The bookmark and share icons under the text are gone; Read with the arrow stays there.

- iPhone: `NewsTile.actions: CardAction[]` (built in `HomeShelvesStageB.tsx`), drawn with `styles.cardAction` in a `newsRail` over the artwork, as a sibling of the artwork's button. `NEWS_SCRIM` darkens the trailing side only.
- Web: `.hs-news-frame`, `.hs-news-rail`, `.hs-news-act` in `HomeShelvesStageBView.jsx` and `HomeShelvesStageB.css`; the scrim is `.hs-news-art::after`.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass; `HomeStageB.stories.jsx` 14 of 14. Web seen in Storybook (`mockups/news-actions-2.html`). On the simulator the shelf was half under the tab bar in the one picture taken, so the iPhone rail is NOT seen yet. Unit tests not rerun after this commit.

## News cards: Read on the artwork too, smaller; Save waits for a reading list (29 Dec, about 20:40)

- Savannah: Read belongs on the artwork with the others, and all of them smaller. Done on both apps: 18px icons, 11px labels, the stack centred on the trailing side. The Read row under the text is gone (`newsAction`, `newsActionLabel` on iPhone; `.hs-news-act` on web, where Read is still a real link in a new tab).
- Savannah, same turn: "saves on articles should be added to a reading list not a watchlist". There is no reading list. The watchlist Save is therefore OFF the news cards on both apps (the web view still accepts `onToggleSave`/`saved`; nothing passes them). OPEN, waiting for her answer: build a reading list (needs a new table, so a production migration on merge, and a place to show it).

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass; `HomeStageB.stories.jsx` 14 of 14. Web seen in Storybook (`mockups/news-actions-3.html`). iPhone NOT seen. Unit tests not rerun.

## Reading list for news stories (29 Dec, about 21:30)

Savannah: "saves on articles should be added to a reading list not a watchlist", then "yes" to a new table and a "Reading list" shelf on the profile.

- `supabase/migrations/20261229200000_news_saves.sql`: `news_saves` (user, story, when; own-rows RLS for select, insert, delete; only a published story can be saved) and `prune_news_posts(cutoff)` (service role only), which the job now calls so a saved story is not aged out. `supabase/functions/news-refresh/index.ts` prune stage; `supabase/functions/export-user-data/collect.js` lists `news_saves` (optional). `supabase/functions/_shared/importEngine.generated.js` regenerated (`pnpm run import-engine`) because `actionFailures.js` is bundled into it.
- Core: `useReadingList.js` (one store for the app, optimistic, put back on a refusal), reading-list functions at the foot of `news.js`, `onNewsSave` seam in `config.js` wired in `apps/web/src/main.jsx` and `apps/mobile/lib/configureCore.ts`, events `news_post_saved` / `news_post_unsaved`, failures `news_post_save` / `news_post_unsave`, copy in `copy/news.js`.
- iPhone: `components/stageB/newsTiles.ts` builds a card for Home and for the profile; `NewsShelf` takes a title and sub; `LibraryStageB.tsx` draws the Reading list shelf.
- Web: `components/stageB/useNewsCards.js`; `NewsShelf` exported from `HomeShelvesStageBView.jsx`; `LibraryStageBView.jsx` draws the shelf.
- Docs: `docs/features/news.md` ("Reading list", "Share and Read"), `docs/analytics/README.md`.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass (1622); `test:unit` 864 + 2400 + 159; `edge:check` clean; `migrations:check` and `migrations:contract` pass; `pnpm run staging:test -- news-saves` 11 of 11 (rolled back); Home and Library stories 25 of 25. Web seen in Storybook.

NOT done: the migration is NOT applied to Staging for real (dry run lists it as the one pending), so Save does nothing useful on the simulator yet; `news-refresh` and `export-user-data` are not redeployed to Staging; `db:migration-test` (needs a production copy) not run; a second agent is reading the migration. `origin/main` has a newer migration (`20261229120000`) not merged here yet.

## Reading list: second read done, on Staging, seen on the simulator (29 Dec, about 22:00)

- A second agent read the migration, the job, the export step and the hook: no blocking bug. Two client races fixed in `packages/core/useReadingList.js`: a second tap on one story while the first is in flight is ignored, and a failed first read is retried (3 times, 4s apart). Its test gaps closed in `scripts/staging-news-saves-test.sql` (now 13 checks: anon cannot run the age-out, the age-out runs as `service_role`, a story id that does not exist is refused like a hidden one).
- Staging: `20261229200000_news_saves.sql` applied and recorded with `pnpm run staging:migrate`; `news-refresh` and `export-user-data` redeployed there. Until this branch merges, Staging holds a migration `main` does not, so the nightly drift check may go red for that one version.
- Seen on the simulator (throwaway account): the news card with Save, Share and Read on the artwork and the title standing in for a missing picture; a tap on Save turned it to "Saved"; Staging then held one `news_saves` row for that account; the profile shows "Reading list, 1 story". Also seen there: the Favorites line with the circle heart.
- The `axe` input tool quarantined itself once after a swipe ("uncertainInputCleanup"). The screen was normal; its own reset (delete the `.quarantine.json` it names) cleared it.

Checks: `pnpm run check` exit 0 (127 warnings); `test:unit` passes; `staging:test -- news-saves` 13 of 13.

Still owed before merge: `pnpm run db:migration-test` (needs a production copy, so Savannah's go-ahead for a production read), merge `origin/main` (it has `20261229120000`), unsave and Share not tapped on the simulator, the real website signed in, Dark theme.

## Main brought in a third time; export readable; production-copy trial passed (29 Dec, about 22:40)

Savannah: "do all of these" (the five follow-ups).

- Merged `origin/main` at `c562ebd65` (#2191 to #2195: news shelf seen count, photo-removal record in the export, Block fix on iPhone, a Staging unblock test, App Review notes). Seven overlaps, all "keep both": `NewsShelf` takes `title`/`sub` AND `scrollY`/`onSeen` (iPhone) or `id`/`title`/`sub` AND `onSeen` (web); events and the analytics table list ours plus `news_shelf_viewed`; `track` re-imported in both `HomeShelvesStageB` files for `countNewsShelfSeen`.
- Export: the `news_saves` step now reads `post_id, created_at, post:news_posts(headline,url,source_name)` (`supabase/functions/export-user-data/collect.js`, test in `apps/web/tests/unit/exportDataCollect.test.js`). Redeployed to Staging.
- `pnpm run db:migration-test` (Savannah's go-ahead for the production read): 1 pending migration, `20261229200000_news_saves.sql`, PASS on a copy of production.
- Staging drift: nothing to do from here. Staging holds `20261229200000` ahead of `main` until this branch merges.

Checks on the merged tree: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass; `test:unit` 865 + 2402 + 159; `edge:check` clean; `migrations:check` and `migrations:contract` pass; `staging:test -- news-saves` passes. Full Storybook run 172 of 173: `SmartLists > Free At Five Lists` failed (third time on a full run today), in files identical to `main`; alone it passed twice (9 of 9). Treat as a flake under load, but it is not explained.

Not seen after this merge: the simulator (code copied to the simulator worktree, app not reopened), the website in a browser.

## Settings tidy from the simulator (29 Dec, about 23:00)

Savannah, four notes while using Settings on the simulator:

- No line under the two episode alert switches (`2c2dd0588`): `inAppHint` and `phoneHint` removed from `packages/core/copy/episodeAlerts.js`; both apps. `phoneNeedsInApp` stays, it says why a switch is disabled.
- "Episode alerts on my phone" is redundant beside the first switch and Push notifications. It is now drawn only for someone who has it OFF (and for the rest of that visit), so it can be turned back on. `episode_push` in the database is untouched and still honored. `apps/mobile/app/(app)/settings.tsx` `EpisodeAlertsSettings`, `apps/web/src/components/EpisodeAlertsSettings.jsx`. My reading of "kinda redundant": she did not say "remove it" in so many words.
- Themes heading: a small "Premium" chip (accent-dim pill) in place of "· Premium" in the label, iPhone only (`labelWithChip`, `premiumChip`). Web already shows its Premium mark there.
- App icons: only the four wordmark icons, labeled Charcoal, Cream, Pink, Sage (`apps/mobile/lib/appIcons.ts`). The four "mark" icons stay in `app.json` and the assets, so an installed app using one keeps it; none shows as Selected for that person until they pick another.
- She asked why the episode alert is a day late: explained (TMDB gives a date, not a time; the exact-time job was removed on 18 Dec in #2014). Offered same-day alerts for streaming shows as new work; no answer yet.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass (1620). Unit tests passed on the first of these commits, not rerun after the last three. NOT seen on the simulator (she was using it).

## One Alerts group (29 Dec, about 23:40)

Savannah: "move both these under one Alerts title". The watchlist switch and the episode switch(es) now sit in one group headed "Alerts" (`SETTINGS_STAGE_B.groups.alerts`), on iPhone and web. `StreamingAlertsSettings` and `EpisodeAlertsSettings` return rows only; the call site draws the group. Muted films moved to `MutedFilmsSettings`, its own group below. Push notifications keeps its own group (she named only the two). `EPISODE_ALERTS.title` and `STREAMING_ALERTS.settings.groupTitle` are no longer used by Settings; left in the catalog.

Checks: mobile `tsc` clean; `pnpm run check` exit 0 (127 warnings); `copy:check` pass; unit tests 865 + 2402 + 159 pass. Seen on the simulator (her screen, no taps by me): Alerts group with both switches. Web not seen in a browser; Storybook not rerun.

## Website matched to the iPhone app (30 Dec, about 01:15)

Savannah: "apply all of this to the website" (the four iPhone-only items I had listed).

- **Settings is one list at every width.** `SettingsStageBView.jsx` no longer draws the menu of sections down the left on desktop; it draws the phone list (summary card, every group, a back arrow) and a wide window keeps it in a 640px centered column (`.st-page--wide`). `onSection` prop removed. `SETTINGS_STAGE_B_SECTIONS` stays: it still validates `?section=`. Rows marked `only: 'desktop'` in `packages/core/settingsStageB.js` are now never drawn by web; left in place, not tidied.
- **Customize Home opens from Settings.** New row `customizeHome` in the Preferences group (core `settingsStageBGroups`). Web sends it to `/home?customize=1`; `HomeShelvesStageB.jsx` opens `HomeLayoutSheet` when it mounts with that marker and removes the marker on close. The button at the foot of Home, `onCustomize` and `.hs-customize` are gone.
- **Setup card is one row** on web (`SetupNext` in `HomeStageBView.jsx`, `.hb-setup*` in `HomeStageB.css`): title, one line, a round accent button (bell or plus, named by `aria-label`), close. No "Step n of n".
- **Premium chip beside Themes** on web: `.settings-premium-chip` in place of the spark mark, Free accounts only (`SettingsView.jsx`, `SettingsPage.css`).
- **App icons:** nothing to do on web; a website has no home-screen icon picker.

Note for review: AGENTS.md says the two apps share behavior, not screens. This is the owner asking for the website's layout to follow iPhone's, so it was done; the Figma "Web / Settings" frame with the left menu no longer matches the code.

Checks: `pnpm run check` exit 0 (127 warnings); `copy:check` pass; unit tests 865 + 2402 + 159 pass (three `settingsStageB.test.js` expectations updated for the new row); mobile `tsc` clean; Storybook `SettingsStageB` and `HomeStageB` stories 18 of 18. Seen in Storybook pictures: Settings list at 1280px, setup card at 1280px and 390px. NOT seen: the real website signed in, the Customize Home row actually opening the sheet on Home, the Premium chip (no story draws the live Themes rows), Dark theme. The full Storybook run was not repeated.

## For You poster: no cards behind it (30 Dec, about 01:25)

Savannah: "remove this layered effect entirely". Web only (iPhone's For You card never had it): the two `.hb-foryou-peek` cards behind the poster are gone from `HomeStageBView.jsx` and `HomeStageB.css`, and so is the 4 degree tilt on desktop, which only made sense as part of the stack (my call; she named the layers, not the tilt). Checks: `pnpm run check` exit 0; `HomeStageB` stories 14 of 14. Not seen in a picture.
