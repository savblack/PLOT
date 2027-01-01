# Remove all loading screens

**In plain words:** Plot no longer draws anything while it waits for content, on the web app
or the iPhone app. The wordmark loader, the spinners and the grey placeholder shapes are
gone; the background shows and the page appears when it is ready. A button you just pressed
still shows it is working. Savannah asked for this on 1 Jan 2027 ("get rid of ALL loading
screens"). Nothing is merged; she needs to look at it and say whether to open a pull request.

- **Status:** paused, work finished and checked, not yet a pull request
- **Owner:** Claude (bb thread thr_7j63ybf2gk)
- **Branch:** `bb/remove-all-loading-screens-thr_7j63ybf2gk`
- **Worktree:** a bb harness worktree under `~/.bb/plugins/environment-git-worktree/`, outside
  the main checkout (not nested), not under `../PLOT-worktrees/`
- **Last updated:** 2027-01-01

## Done

- Web: `apps/web/src/components/Waiting.jsx` replaces `LoadingSpinner`, `ListsLoading`,
  `StateStageBSkeleton` and every per-screen skeleton. It holds the space and carries
  `role="status"` with the loading label, and draws nothing.
- Web first paint: `apps/web/index.html` no longer carries the wordmark, only the theme
  background. `scripts/build-tokens.mjs` generates one line per theme instead of three.
- Web gates (`router.jsx`, `ProtectedRoute.jsx`, `RootRoute.jsx`, `App.jsx`, `SavePage.jsx`)
  show the background only.
- iPhone: `apps/mobile/components/Loader.tsx` became `Waiting.tsx` (blank, same space,
  VoiceOver label). Start-up in `app/_layout.tsx` shows the themed background.
  `packages/ui/PlotLoader.native.tsx` is deleted (nothing used it any more).
- Rule written down in `docs/design/shared-design-system.md` ("No loading screens").
- Guard: `apps/web/tests/unit/initialPaint.test.js` fails if the document or the gates draw
  a loader again.

## Kept on purpose

A control that was just pressed still shows it is working: the sign-in and reset-password
buttons, Smart list "Load more", an episode tick, a running import (row spinner, Home card,
Settings source chip), the username check in Edit profile, and iPhone `Button busy`.
Import steps that wait say so in words ("Connecting…") with no spinner.

## Checks

- `pnpm run lint`: 0 errors (127 warnings, the existing mobile backlog)
- `pnpm run build`, `pnpm run bundle:check`: pass
- `pnpm --filter @plot/mobile run typecheck`: pass
- `pnpm run test:unit`: web 870/870 and core 2465/2465 pass. One script test,
  `scripts/tests/titlePageIndexWrite.test.mjs`, could not start its local Postgres inside
  the agent sandbox (`shmget: Operation not permitted`). It does not touch this change.
  Re-run it outside the sandbox before merge.
- `pnpm run test:smoke`: 145 passed, 1 skipped
- `pnpm run test-storybook:web`: 173 passed
- `tokens:check`, `copy:check`, `csp:check`, `core:check`: pass

## Next action

Savannah looks at it (a draft pull request gives a Cloudflare preview). Not checked by eye
on a phone or in a browser yet: pages that used to show placeholders are blank for the
moment before content arrives, and that is worth seeing on a slow connection.

## Approvals

- Given: remove all loading screens (1 Jan 2027).
- Still needed: opening the pull request and merging.
