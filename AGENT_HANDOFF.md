# Handoff: build the redesign screens from Figma (Stage B first)

**In plain words:** The first redesigned screen, "Pick 5 to get going" (the new first step after sign-up), is built for web and iPhone. It sits behind a switch that is off, so nobody using Plot sees any change yet. Nothing is needed from Savannah to keep going; turning it on later needs her yes.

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

## Checks

- Passed: `pnpm run check`, `pnpm run test:unit` (the one Postgres-backed test only outside the sandbox), `pnpm run copy:check`, `pnpm run core:check`, `pnpm --filter @plot/mobile run typecheck`, the story's two interaction tests.
- **Not done:** the screen has not been run with the switch on against real TMDB titles or a real save, on web or on an iPhone simulator. Do that before the switch is flipped.

## Decisions made (reversible)

- Until Home's "Get set up" card exists, "Where do you watch?" still follows Pick 5. The design moves services onto that card.
- A queued import unlocks Continue ("Imported titles count toward your 5"): imported titles arrive in the background and cannot be counted on the screen.
- Anime means Japanese animation (TMDB genre 16, original language `ja`). It is a label; the title is still saved as a movie or a show.
- Real posters carry their own title, so only the kind label sits on the artwork. The mockup's covers are placeholders.
- The grid shows one load per tab (48 titles), not the endless scroll the Figma note describes.
- iPhone keeps a search field; the mobile mockup shows none.

## Next action

Build the Stage B Home (new user with the "Get set up" card, returning, skipped) on web, then iPhone, behind the same switch. Then the web top navigation and five-item iPhone tab bar (#1874), then For You (#1872).

## Approvals

- Given: none needed so far (everything is behind an off switch).
- Still needed: Savannah's yes before `STAGE_B_ENABLED` is turned on. A saved note says the Stage B build waits on the 7-day reliability gate; building behind the switch does not change the live app, turning it on would.

Delete this file in the last commit before merge.
