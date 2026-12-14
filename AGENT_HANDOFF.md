# Handoff: build the redesign screens from Figma (Stage B first)

**In plain words:** Built so far: "Pick 5 to get going" (the new first step after sign-up) for web and iPhone; and on web the new Home (new account, skipped, and returning) with its "Get set up" card, the new top menu and five-icon phone bar, and For You (one pick at a time, with the reason it was picked). The iPhone versions of Home, the menu and For You are next. They sit behind a switch that is off, so nobody using Plot sees any change yet. Nothing is needed from Savannah to keep going; turning it on later needs her yes.

- **Status:** active, unfinished (checkpoint)
- **Goal:** build the Figma "Stage B /" first-session screens (movies and TV only) into web and iPhone, then the rest of the redesign (issues #1871 to #1876)
- **Owner:** Claude Code in bb thread thr_rtnidsypax
- **Branch:** `bb/implement-figma-designs-in-apps-thr_rtnidsypax`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_rtnidsypax-1/PLOT` (opened by bb; outside the main checkout, not nested in it)
- **Last updated:** 2026-12-15
- **Design source:** Figma file `IKQq2pMF7Z98NeiUs5GGnI` (Plot design system), page "Screens (Light)". Pick 5 frames: web `209:14095`, mobile `209:14290`. Home frames still to build: `209:14206`, `209:14244`, `209:15504` (web), `209:14329`, `209:14375`, `209:15542` (mobile).

## Done

- `STAGE_B_ENABLED = false` in `packages/core/features.js`. One switch for every Stage B screen.
- Shared logic and wording: `packages/core/onboardingPick5.js`, `packages/core/copy/onboardingFlow.js` (`pick5`), four line icons in `packages/core/icons.js`.
- Web: `apps/web/src/pages/OnboardingPick5.jsx` + `.css`, wired in `OnboardingFlow.jsx`. The tile timing for the reliability gate moved unchanged into `apps/web/src/hooks/useSeedTileTimer.js` so both versions of step 1 use it.
- iPhone: `apps/mobile/components/OnboardingPick5.tsx`, shown by `app/onboarding/seed.tsx`; picks and the save in `contexts/OnboardingFlowContext.tsx`.
- "Want to watch" saves to the watchlist, "Seen it" to history, both when setup finishes. `onboarding_completed` gained `seen_titles_added` (docs/analytics/README.md).
- Storybook: `Onboarding/Pick 5 (Stage B)`, the way to see the screen while the switch is off.

- **Home on web (2026-12-14, second slice):** rules in `packages/core/homeStageB.js` (+ tests), data hooks `useHomeStageB.js` and `useHomeSetupAlerts.js`, wording `copy/homeStageB.js`, seven icons in `icons.js`. Screen: `apps/web/src/components/stageB/HomeStageBView.jsx` (render), `HomeStageB.jsx` (data and saves), `ServicesDialog.jsx`, `HomeStageB.css`. `router.jsx` shows it for `/home` when the switch is on. Stories: `Home/Home (Stage B)` with four interaction tests.
  - "Get set up": Add 5 titles (ticks at five titles saved, watching or logged), Pick your services (dialog saves `profiles.streaming_providers` only), Turn on alerts (writes `notification_preferences.episode_alerts = true`; ticks once a row says yes or push is on). Closing the card is remembered per device (`plot.homeSetup.<userId>`).
  - Two new events, `home_setup_step_completed` and `home_setup_dismissed`, and one new `action_failed` action, `home_setup_alerts` (documented in docs/analytics/README.md). Adding that action regenerated `supabase/functions/_shared/importEngine.generated.js` by two lines (the sync guard requires it); `pnpm run edge:check` passed.
  - Up next's check: a show in progress marks the next episode, a saved show not started marks S1 E1, a movie is logged as watched.
  - The For You card on Home deals from today's recommendation shelves until the real For You feed (#1872) is built.

- **Navigation on web (2026-12-14, #1874):** `apps/web/src/components/stageB/StageBNav.jsx` + `.css`, used by `AppShell.jsx` when the switch is on; `STAGE_B_NAV_ITEMS` in `packages/core/navigation.js`. Stories: `Shell/Navigation (Stage B)`, two interaction tests.

- **For You on web (2026-12-15, #1872):** rules in `packages/core/forYou.js` (+ 14 tests), the feed and its buttons in `packages/core/useForYou.js` (shared, so iPhone deals the same picks), wording `copy/forYou.js`, an `offline` icon. Screen: `apps/web/src/components/stageB/ForYouView.jsx` (render), `ForYouStageB.jsx` (data, Premium sheet), `ForYou.css`; route `/for-you` in `router.jsx` (sends you Home while the switch is off). Stories: `For You/For You (Stage B)`, six interaction tests that run the real feed over made-up titles.
  - Picks: the recommendation shelves first ("Because you rated X"), then TMDB's suggestions for up to two saved titles when there is no history, then this week's trending. Titles already saved, watched or turned down are never dealt.
  - Want to watch saves to the watchlist (toast with Undo). Seen it logs it, asks "How was it?", and moves on three seconds after a rating. Not for me hides the title on this device (`plot.forYou.<userId>`) and offers "Less {genre}" / "Fewer {kind}", which move those picks to the back of the deck.
  - Four events: `for_you_viewed`, `for_you_dismissed`, `for_you_less_asked`, `for_you_premium_control_opened` (docs/analytics/README.md). Saves and watches use the existing events.
  - Premium chips (Advanced filters, Mood, Media mix, The titles behind each pick) open a sheet that leads to the Premium page. The controls themselves are not built; no frame shows them unlocked.

- **Search on web (2026-12-15):** Stage B makes `/search` a page again (`apps/web/src/components/SearchView.jsx` picks it when the switch is on; off, it still opens the palette). Rules `packages/core/searchStageB.js` (+ 5 tests), trending hook `useSearchStageB.js`, wording `copy/searchStageB.js`, icons `film`, `tv`, `bolt`, `play`. Screen: `apps/web/src/components/stageB/SearchStageBView.jsx`, `SearchStageB.jsx`, `SearchStageB.css`. Stories: `Search/Search (Stage B)`, three interaction tests. Searching is the palette's own hook (`useUnifiedSearch`), so results and the `search_performed` event are unchanged. Departures: the line under a result is year and genre (the mockup's "3 seasons" or director needs a request per row); "See all" on Trending opens the rail into a grid; "Browse by media" has no "See all" with three kinds; the "..." menu holds Seen it and Remove from watchlist.

- **Calendar on web (2026-12-15):** `/calendar` shows `apps/web/src/components/stageB/CalendarStageB.jsx` (+ `CalendarStageBView.jsx`, `.css`) when the switch is on. Rules `packages/core/calendarStageB.js` (+ 7 tests), wording `copy/calendarStageB.js`. Stories: `Calendar/Calendar (Stage B)`, three interaction tests. The dates are the live Calendar's (`useCalendar`). Departures: "Released" lists saved movies that came out in the last 60 days (the app builds no past episode dates); the tag says "On {network}" or "Coming to {network}" for shows and "In theaters", "Streaming" or "Out now" for movies (no per-title service lookup); the live Calendar's "All releases" feed, type and genre filters and the suggestions sheet are not on the new page, as in the frame.

- **iPhone Home, tab bar and For You (2026-12-15, written by a helper agent, reviewed here):** `apps/mobile/components/stageB/HomeStageB.tsx`, `ServicesSheet.tsx`, `ForYouStageB.tsx`, `app/(app)/for-you.tsx`; `StageBTabsLayout` in `app/(app)/_layout.tsx`; Stage B branches in `components/ScreenHeaderBar.tsx`; two lines in `app/(app)/index.tsx`. The live tab layout gained one line (`for-you` hidden from the bar) so the new route file is not drawn as a sixth tab. `pnpm --filter @plot/mobile run typecheck` passes; lint has no errors and no new warnings. **Never run on a device or simulator.** Recorded in `docs/agents/web-mobile-parity.md`.

- **Sign in and Create account on web (2026-12-15):** a restyle only. `apps/web/src/pages/AuthPage.jsx` takes a `stageB` prop (default: the switch) that adds the class `auth-page--stage-b` and swaps the left shelf for three covers (`components/stageB/AuthCoversStageB.jsx`); the look is `components/stageB/AuthStageB.css`. The form, captcha, magic link and sign-in logic are untouched. Seen once in Storybook with a throwaway full-page story (1440 wide); the committed story draws the covers only, because the real form needs Supabase. Departures: "Forgot password?" stays under the password field instead of sharing a row with the button; the magic link line stays; the sub-heading keeps the live wording.

- **iPhone Search and Calendar (2026-12-15):** `apps/mobile/components/stageB/SearchStageB.tsx` and `CalendarStageB.tsx`, on the same shared rules as web (`searchStageB.js`, `calendarStageB.js`). A helper agent wrote both and was cut off by a usage limit before wiring or reporting; the coordinator added the switch in `app/(app)/search.tsx` and `calendar.tsx` (the old screens are now `LiveSearchScreen` and `LiveCalendarScreen`). Typecheck and lint pass. **Not compared against the Figma frames by eye, and never run on a device.**

- **Library on web (2026-12-15):** `/my-lists` shows `apps/web/src/components/stageB/LibraryStageB.jsx` (+ `LibraryStageBView.jsx`, `.css`) when the switch is on; a list's own page (`/my-lists/:key`) is unchanged. Rules `packages/core/libraryStageB.js` (+ 4 tests), wording `copy/libraryStageB.js`, a new `sort` icon. Stories: `Library/Library (Stage B)`, three interaction tests. Compared with frame `85:948` at 1440 and 390 wide. Departures: kind chips are All, Movies, TV, Anime only (the frame also shows books, games and podcasts, which the app does not hold yet); smart lists stay on their own pages and are not in the Lists tab; Grid / List and the sort are remembered on this device only; the bookmark on a cover removes the title from Want to watch and the other shelves have no cover button.

- **iPhone Library (2026-12-15, written by a helper agent, reviewed here):** `apps/mobile/components/stageB/LibraryStageB.tsx`, shown from `app/(app)/my-lists.tsx` (the old screen is now `LiveLibraryScreen`). Same shared rules and wording as web. Typecheck and lint pass. **Never run on a device.** Departures: phone tabs carry no count (the frame puts it on the line below); no row "..." menu; a list opens in place and is read-only there (rename, share and delete for a list are not reachable from the new screen yet); it has its own small new-list sheet because the live one is not exported.

- **Title page on web (2026-12-15, written by a helper agent, reviewed and mounted here):** `apps/web/src/components/stageB/TitleStageB.jsx` (+ `TitleStageBView.jsx`, `.css`), rules `packages/core/titleStageB.js` (+ 12 tests), wording `copy/titleStageB.js`, a `more` icon. `apps/web/src/App.jsx` shows it instead of `MediaPanel` for a movie or show when the switch is on (loaded on demand). Stories `Title/Title page (Stage B)`, five interaction tests; seen at 1440 and 390 wide. Saves are the old panel's. Departures: a movie's second button is "I've watched" (a movie has no watching state); no prices (TMDB has none); provider chips are plain labels and only affiliate services open the sign-up step; Details table is movies only; "See all" expands in place. **Left out of the new page and waiting on a decision:** cast and crew with follow, trailer, critic and audience scores, parental guide detail, keywords, collection card, custom artwork, private note and editing the watched date, episode and streaming alerts, creating a new list or Top 5 from the Add to list dialog. Never run against real TMDB or saves.

- **Profile, public profile and share sheet on web (2026-12-15, written by a helper agent, reviewed and routed here):** `/u/:username` shows `components/stageB/PublicProfileStageB.jsx` when the switch is on; it hands over to `ProfileStageB.jsx` for the owner. Shared hook `useProfilePageStageB.js`; share sheet `ShareCardStageB.jsx` (opened from the new own profile only). Rules `packages/core/profileStageB.js`, `shareCardStageB.js` (13 tests), wording `copy/profileStageB.js`, icons `download` and `copy`. `EditProfileModal` in `pages/PublicProfilePage.jsx` is now exported (one word) so Edit profile opens the live dialog. Loads through the live `usePublicProfile` and `publicProfileLayout()`, so nothing new is public. Ten story tests; own profile compared with frame `85:1103` at 1440. **The page cannot be reached today:** `PUBLIC_PROFILES_ENABLED` is off (and `FAVOURITES_ENABLED`, `FOLLOWS_ENABLED`, `TOP_FIVE_ENABLED`), so the route redirects Home whatever Stage B says. Departures: no year under covers and no "Joined" on someone else's profile (the queries return neither); the live shelves the frame does not draw are kept (Top movies, Top TV, history, Watching, Watchlist), with bio, links, followers, report/block; the card inside the share sheet is the live card, not the frame's three-cover card; the sheet drops the caption box and the X, Threads and Instagram buttons as the frame does, and sends `share_card_sent` with two new `target` values (`native`, `link`). History, Insights and `ShareCardHost` still open the old sheet. Never run against real data.

- **Settings, Premium paywall, Imports and Delete account on web (2026-12-15, written by a helper agent, reviewed and routed here):** a new look over the live machinery. `/settings` shows `components/stageB/SettingsStageB.jsx`; `/import` shows `ImportsStageBRoute.jsx` (a bare `/import` goes to `/settings?section=connections`, `?source=` and `?job=` keep the live import page); `components/UpgradeSheet.jsx` hands every caller to `PaywallStageB.jsx` when the switch is on (the old body is now `LiveUpgradeSheet`); `DeleteAccountStageB.jsx` is opened from the new Settings. Rules `packages/core/settingsStageB.js`, `paywallStageB.js`, `importsStageB.js` (30 tests), wording `copy/settingsStageB.js`. Checkout is the live `PremiumPurchaseAction`, Manage subscription is `premium.openPortal()`, imports use `useImportStart`, and the delete call is the live `deleteAccountAndSignOut` with the same arguments (compared line by line with `SettingsView.jsx`). 20 story tests; Settings and the paywall compared with frames `85:1143` and `85:1177` at 1440. Departures: the paywall lists the live four Premium lines and the live button and small print, not the frame's six lines and "Get Premium" (the frame names books, games, email alerts and themes, which are off); rows with no editor in the frame (Email, Region, Appearance, Export) open the live section inside the new page; a "More" group keeps every live setting reachable; the email switch is hidden while `ALERT_EMAIL_ENABLED` is off; import rows follow the live source order. **No real checkout, import or deletion was run, and the new Settings has never been opened with a signed-in account.** Billing and deletion are touched, so another agent must read this diff before a pull request opens (AGENTS.md, Ship checklist).

## Checks

- 2026-12-15, after For You: `pnpm run check` passed (bundle initial 78.2 / 82.0 KB), `pnpm run copy:check`, `pnpm run core:check`, `node --test packages/core/tests/unit/forYou.test.js` (14 pass), story tests for For You, Home and navigation (12 pass). `pnpm run test:unit` was last run before For You: one failure, `record_title_page_index inserts, then writes only when stale or renamed` (Postgres-backed, touches no file on this branch, cause not found yet). Re-check before a pull request.

- Passed: `pnpm run check`, `pnpm run test:unit` (the one Postgres-backed test only outside the sandbox), `pnpm run copy:check`, `pnpm run core:check`, `pnpm --filter @plot/mobile run typecheck`, the story's three interaction tests.
- **Not done:** the screen has not been run with the switch on against real TMDB titles or a real save, on web or on an iPhone simulator. Do that before the switch is flipped.

## Decided by Savannah (2026-12-14)

- "Do what Figma says": Pick 5 is the whole of setup and Continue opens Home. "Where do you watch?" is no longer asked during setup when the switch is on. Figma puts it on Home's "Get set up" card. Built on web; the iPhone Home is still to do, so do not turn the switch on before it is.
- The grid scrolls on (endless), as the Figma GridTile note says. Built: trending pages three at a time, anime one discover page at a time, repeats dropped, an empty batch ends the list.
- The phone mockups get a search field. Done in Figma: a SearchField instance ("Search for one you love") under the type tabs in `209:14290` (node `342:15168`) and `152:364` (node `342:15173`).

## Decisions made (reversible)

- A queued import unlocks Continue ("Imported titles count toward your 5"): imported titles arrive in the background and cannot be counted on the screen.
- Anime means Japanese animation (TMDB genre 16, original language `ja`). It is a label; the title is still saved as a movie or a show.
- Real posters carry their own title, so only the kind label sits on the artwork. The mockup's covers are placeholders.

## Next action

Web: settings, paywall, imports, delete account, notifications, history, insights, share card, public profile, smart lists, the remaining state frames, trial screens. iPhone: the same list. iPhone Library still needs a way to manage a list (rename, share, delete). Before the switch is flipped: run every Stage B screen on web and in an iPhone simulator against Staging with the switch on locally. `stageBLanding` in `forYou.js` is written and tested but not wired.

## Known departures from the Home mockup

- Rail cards show the kind only ("TV"), not "TV · Apple TV+": the service needs one more TMDB request per card.
- Rail covers carry a + badge (the mockup's subtitle says "Tap + to save" but draws none).
- The phone "Get set up" card has no close button or search, as in the phone mockup; its first step opens Search.

- For You: "Coming up" is headed "Coming up next"; kinds are Movies, TV and Anime only (Stage B); "Your taste so far" shows genres from watched titles and titles saved in this visit; the Premium controls open the Premium sheet and do nothing else yet.

## Approvals

- Given: none needed so far (everything is behind an off switch).
- Still needed: Savannah's yes before `STAGE_B_ENABLED` is turned on. A saved note says the Stage B build waits on the 7-day reliability gate; building behind the switch does not change the live app, turning it on would.

Delete this file in the last commit before merge.
