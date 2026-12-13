# Handoff: try before sign-up on the homepage

**In plain words:** the homepage can now let a visitor add up to five titles before
making an account, then save them by signing up. It is switched off for everyone
until a PostHog flag is created. Nothing for Savannah to do yet; the pull request
is not open.

- Status: active (unfinished checkpoint)
- Owner: Claude (bb thread thr_f6n4k6tha2)
- Branch: `bb/build-try-before-sign-up-homepage-flow-thr_f6n4k6tha2`
- Worktree: bb-managed, `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_f6n4k6tha2-1/PLOT` (outside the main checkout, not nested)
- Last updated: 2026-12-13

## Goal
Figma file IKQq2pMF7Z98NeiUs5GGnI, Website page, row "Concept / Try before sign-up"
(frames 300:614, 300:657, 300:727, 300:780, 301:650).

## Approvals already given (Savannah, 13 Dec 2026)
- Picks live in the browser only, for 24 hours.
- Ship switched off, private preview (`?try=1`), then a 50/50 A/B test on her go.
- Email sign-up stays email plus password, as today.
- Phone: the list tray is pinned to the bottom of the screen.
- Save from 1 title; 5 is the cap without an account.

## Approvals still needed
- Creating the PostHog flag `homepage_try_before_signup` and starting the test.
- Adding the two new homepage events to the Bots / Real visitors cohort in PostHog.
- Merging the PR.

## Done
- Homepage: `apps/website/js/try-list.js` (new), `js/hero-search.js`, `js/config.js`,
  `index.html` (markup, styles, shelf data attributes), CSP regenerated.
- App: `/save?picks=` in `SavePage.jsx`, `pendingPicks.js`, `drainPendingPicks.js`,
  `usePendingPicks.js`, `TryListHeader.jsx`, `AuthPage.jsx`, `OnboardingFlow.jsx`, `App.jsx`.
- Core: four event names, copy in `authPage.js` and `sharing.js`.
- Docs: `docs/analytics/README.md` "Try before sign-up (homepage)".
- Checked in a browser: homepage desktop 1440 and phone 390, dark mode, five-title
  cap, remove, reload, and the unchanged control hero. `pnpm run lint` clean,
  `apps/web/tests/unit/pendingPicks.test.js` 14 of 14.

## Next
1. Check the app side in a browser (`pnpm run dev`, `/save?picks=…`).
2. `pnpm run check`, `test:unit`, `test:website`, `csp:check`, `copy:check`.
3. Open the PR (do not merge). Delete this file in the last commit before merge.

## Local notes
- `pnpm run dev:website` needs `WRANGLER_REGISTRY_PATH` and `WRANGLER_LOG_PATH`
  pointed at a temp folder inside the agent sandbox, and `/api/discover` cannot
  reach TMDB from there.
