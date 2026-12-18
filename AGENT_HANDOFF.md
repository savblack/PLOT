# Library and Profile as one page (iPhone)

Status: active, unfinished checkpoint
Last updated: 2026-12-18

## In plain words

The iPhone Library is being rebuilt as one page in the style of the new Home:
your profile picture, Sort and filter, New list and Search at the top, the
media chips, a "Pick up where you left off" card, then a row of covers for In
progress, Want, Finished and Lists. A panel sorts and filters every row at
once, and the button shows how many filters are on. The first version is
written and passes the code checks. It has not been seen running on an iPhone
yet. Nothing is merged and nothing changed for real users.

Savannah needs to do nothing right now. Decisions waiting for her are under
"Still needed".

## Goal

Build Figma "Proposal / Library + Profile · Option 1" (file
`IKQq2pMF7Z98NeiUs5GGnI`, page "Screens (Light)", frames `486:19946` page,
`492:20258` sort and filter panel, `494:20623` filters on) on iPhone. Savannah
approved the three frames on 2026-12-18 and asked to "start building that out
on iphone".

## Owner, branch, worktree

- Owner: bb thread `thr_u2k8nvzw8m` (Claude Code).
- Branch: `bb/merge-library-and-profile-in-figma-thr_u2k8nvzw8m`, based on `main` at `871d528f1`.
- Worktree: `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_u2k8nvzw8m-1/PLOT` (bb's own worktree, not nested in the main checkout).
- Latest pushed commit: see `git log -1` on the branch.

## Done

- `packages/core/libraryStageB.js`: `refineLibrary`, `libraryPage`, `libraryFilterCount`, `libraryFiltersAppliedProps`, the decade and rating filters, and `stars` on each library item.
- `packages/core/copy/libraryStageB.js`: `LIBRARY_STAGE_B.page`, the wording for the new page and panel.
- `packages/core/analyticsEvents.js`: `LIBRARY_FILTERS_APPLIED` (`library_filters_applied`), one event when the panel closes with a filter on.
- `packages/core/tests/unit/libraryStageB.test.js`: three new tests for search, filters, the one-page shelves and the event props.
- `apps/mobile/components/stageB/LibraryStageB.tsx`: the page, the shelf and list views behind each row's arrow, the Sort and filter sheet, the filters-on badge and line, the search box.

## Checks

- Passed: `pnpm run check` (lint, mobile typecheck, build, bundle size), `pnpm run copy:check`, `node --test packages/core/tests/unit/libraryStageB.test.js` (7 of 7), web unit tests (853) and core unit tests (2089) inside `pnpm run test:unit`.
- Failed, not caused by this change: `scripts/tests/titlePageIndexWrite.test.mjs` in `pnpm run test:unit`. It starts a local Postgres and `initdb` was refused shared memory on this machine (`shmget ... No space left on device`).
- Pending: seeing it run. A Release build for the simulator "Plot Library test" (`1B0097ED-A6C3-4A1C-88A0-D3446E433FED`) was started with `npx expo run:ios --configuration Release --no-bundler`; log at `/tmp/plot-library-ios-build.log`.

## Exact next action

1. When the simulator build finishes, sign in with a Staging-only test account, open the Library tab and check: the rows, the hero card, the arrow into a shelf, a list opening, the search box, the panel, the badge and the "Clear" line, light and dark.
2. Fix what that shows, then record the run in `docs/agents/web-mobile-parity.md`.
3. Open the pull request (title and body through `/unslop`; delete this file in the last commit before merge).

## Still needed from Savannah

- The profile tab. The app's last tab is the profile picture. The mockup opens the profile from the picture on the Library page instead. This build keeps the tab and also adds the picture, so nothing is removed until she says which she wants.
- Notifications. The mockup's Library has no bell, so this page has none. Every other page still has it.
- Insights and Favorites rows. Both features are switched off in `packages/core/features.js` (`INSIGHTS_ENABLED`, `FAVOURITES_ENABLED`), so their rows are built but hidden until those switches are on.
- Genre and "Only on my services" in the panel. Not built: a saved title does not store its genres or where it streams. The panel has Sort by, Released and Your rating.

## Not done

- Web has no version of this page (web parity issue not opened yet).
- The Insights row is a plain card with four counts, not the artwork card with the watching type from the mockup.
- Rename, share and delete for a list are still missing on this screen, as before.

## Approvals

- Given: build the approved Figma design on iPhone (2026-12-18).
- Not given: merging, removing the profile tab, turning on Insights or Favorites.
