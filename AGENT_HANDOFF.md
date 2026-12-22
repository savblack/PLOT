# Handoff: search empty wording and faster first posters

**In plain words:** when a search finds nothing, Plot now says what to try next
(check the spelling, add a year, try an actor or director, or clear the search
to see what is trending). The web app also starts connecting to the poster
server earlier, so the first posters appear a little sooner. Both ideas came
from looking at a competitor site (cinehall.lol). Nothing for Savannah to do
except look at the preview and say whether to open a pull request.

- **Status:** paused. Finished and checked, no pull request opened yet.
- **Goal:** two small tips taken from the cinehall.lol review.
- **Owner:** Claude Code (bb thread thr_6bbkctaaz2).
- **Branch:** `bb/security-analysis-of-cinehall-lol-thr_6bbkctaaz2` (named by the bb harness, not `agent/<date-task>`).
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_6bbkctaaz2-1/PLOT` (outside the main checkout, not nested).
- **Last updated:** 2026-12-22.

## Done

- `apps/web/index.html`: `<link rel="preconnect" href="https://image.tmdb.org" />`, without
  `crossorigin` because posters are plain `<img>` requests.
- `packages/core/copy/searchPalette.js`: `noResultsBody` now names things to try. Actor or
  director is only mentioned while `TALENT_PAGES_ENABLED` is on. Shown by the web palette,
  the iPhone search screen and iPhone Stage B search.
- `packages/core/copy/searchStageB.js`: `noMatchesBody` no longer says "try a different
  filter" (it only shows when no filter has a match) and points at Clear search, which
  brings Trending now back.

## Checks

- Passed: `pnpm run check`, `pnpm run copy:check`, `pnpm run core:check`, `pnpm run csp:check`.
- `pnpm run test:unit`: 155 files passed, 1 failed once
  (`packages/core/tests/unit/mediaCatalog.test.js`, a timing test, while the build was
  running beside it). Run alone it passes 35 of 35. Not touched by this change.
- Not done: no look at the screens in a browser or simulator. The Figma frame
  "States / Search / Empty" still has the old body line.

## Next action

Open a pull request if Savannah wants it, after updating the Figma empty-state line to match.
`git fetch` was blocked in the sandbox, so confirm the branch is still on top of `origin/main` first.

## Approvals

- Given: Savannah asked for the poster change and the search wording on 2026-12-22.
- Not needed now: Plot already has "Top 10 by platform" for the viewer's region on Home, and
  try-before-sign-up on the homepage, so neither was built.
