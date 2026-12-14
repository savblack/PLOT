# Handoff: build the redesign screens from Figma (Stage B first)

**In plain words:** Two redesigned screens are built so far: "Pick 5 to get going" (the new first step after sign-up) for web and iPhone, and the new Home for web (new account, skipped, and returning), including the "Get set up" card that asks for services and alerts. They sit behind a switch that is off, so nobody using Plot sees any change yet. Nothing is needed from Savannah to keep going; turning it on later needs her yes.

- **Status:** active, unfinished (checkpoint)
- **Goal:** build the Figma "Stage B /" first-session screens (movies and TV only) into web and iPhone, then the rest of the redesign (issues #1871 to #1876)
- **Owner:** Claude Code in bb thread thr_rtnidsypax
- **Branch:** `bb/implement-figma-designs-in-apps-thr_rtnidsypax`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_rtnidsypax-1/PLOT` (opened by bb; outside the main checkout, not nested in it)
- **Last updated:** 2026-12-14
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

## Checks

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

Web top navigation and the five-item phone tab bar (#1874), then the iPhone Home (`apps/mobile/components/stageB/HomeStageB.tsx`, same core rules), then For You (#1872), then the remaining frames on "Screens (Light)" (auth, search, title pages, library, calendar, profile, settings, paywall, imports, notifications, history, insights, share card, public profile, smart lists, states, trial).

## Known departures from the Home mockup

- Rail cards show the kind only ("TV"), not "TV · Apple TV+": the service needs one more TMDB request per card.
- Rail covers carry a + badge (the mockup's subtitle says "Tap + to save" but draws none).
- The phone "Get set up" card has no close button or search, as in the phone mockup; its first step opens Search.

## Approvals

- Given: none needed so far (everything is behind an off switch).
- Still needed: Savannah's yes before `STAGE_B_ENABLED` is turned on. A saved note says the Stage B build waits on the 7-day reliability gate; building behind the switch does not change the live app, turning it on would.

Delete this file in the last commit before merge.
