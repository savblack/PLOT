# Search: a title followed by a person

**Status:** paused (finished and checked; no pull request opened yet)
**Last updated:** 2026-12-13

## In everyday words

Search now understands a title followed by a person's name, such as
"heat al pacino" or "falling viggo mortensen". It shows the titles with that
name that the person worked on, on web and iPhone. If the name is one TMDB
(the film database Plot reads from) does not have, it shows the titles
matching the title words instead of an empty list. Savannah needs to decide
whether to open a pull request.

## Record

- **Goal:** "falling aj kapa" should search "falling" + "aj kapa".
- **Owner:** Claude Code (bb thread thr_mpszi9bzne)
- **Branch:** `bb/implement-fuzzy-search-query-parsing-thr_mpszi9bzne`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_mpszi9bzne-1/PLOT`
  (opened by bb, outside the main checkout, not under `PLOT-worktrees/`)
- **Done:**
  - `packages/core/search.js`: `titleNameSplits`, `personNameMatches`,
    `creditsMatchingTitle`, `hasTitleMatch`.
  - `packages/core/tmdb.js`: `searchTitles` calls `searchTitlesByPerson`, then
    `searchTitleWithoutTail`, only when the ordinary search found no title
    containing the query. A plain title search still costs one request.
  - Tests in `packages/core/tests/unit/search.test.js` and `tmdb.test.js`.
- **Checks passed:** `pnpm run check`, `pnpm run core:check`,
  `pnpm run copy:check`, core unit tests (1765), web unit tests (754).
  `scripts/tests/titlePageIndexWrite.test.mjs` could not run in the sandbox
  (it starts a local Postgres); unrelated to this change.
- **Tried against real TMDB data through the Staging proxy:** "heat al pacino",
  "falling viggo mortensen", "falling keeley hawes", "lady bird greta gerwig",
  "her spike jonze", "dune villeneuve movie 2021" each lead with the right
  title. TMDB has no person called "AJ Kapa", so "falling aj kapa" falls back
  to the titles called Falling.
- **Not done:** not clicked through in the web app or on iPhone.
- **Next action:** open a pull request if Savannah wants it (remove this file
  in the last commit before merge).
- **Known limits:** the name has to come after the title; the viewer's own
  library rows at the top of the palette still match on the whole typed text.
- **Approvals:** none needed so far; none given for merge.
