# Search: a title with a person before or after it

**Status:** paused (finished and checked; no pull request opened yet)
**Last updated:** 2026-12-13

## In everyday words

Search now understands a title with a person's name before or after it,
such as "falling kj apa", "kj apa falling" or "al pacino heat". It shows the
titles with that name that the person worked on, on web and iPhone. If the
name is one TMDB (the film database Plot reads from) does not have, it shows
the titles matching the title words instead of an empty list.

Searching for an actor or director on their own is also back. It had been
switched off on 2 Dec 2026 along with person pages; Savannah chose on
13 Dec 2026 to bring all of it back: people in search, a person's page, and
tappable cast and crew names. Following a person stays hidden. Savannah needs
to decide whether to open a pull request.

## Record

- **Goal:** "falling kj apa" should search "falling" + "kj apa"; the name may also come first.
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
  - `packages/core/features.js`: `TALENT_PAGES_ENABLED` is `true` (approved by
    Savannah, 13 Dec 2026). No server job or migration belongs to it. Tests
    and `docs/ops/pivot-cut-flags.md` updated to match.
- **Checks passed:** `pnpm run check`, `pnpm run core:check`,
  `pnpm run copy:check`, core unit tests (1767), web unit tests (754),
  `tests/smoke/panel-route.spec.js` (6 passed, 1 skipped: the people-hidden case).
  `scripts/tests/titlePageIndexWrite.test.mjs` could not run in the sandbox
  (it starts a local Postgres); unrelated to this change.
- **Tried against real TMDB data through the Staging proxy:** "falling kj apa",
  "kj apa falling", "al pacino heat", "greta gerwig lady bird",
  "jeremy allen white the bear", "spike jonze her" and "tom hanks big" each
  lead with the right title. A name TMDB does not have ("aj kapa falling")
  falls back to the titles called Falling.
- **Not done:** not clicked through in the web app or on iPhone.
- **Next action:** open a pull request if Savannah wants it (remove this file
  in the last commit before merge).
- **Known limits:** a surname on its own can be mistaken for a half-typed
  title ("falling apa" reads as "Falling Apart"); the viewer's own library
  rows at the top of the palette still match on the whole typed text. A
  query nothing answers can cost up to 13 requests (1 title, 6 person,
  then either 3 credits or 6 shortened titles); the Worker caches each.
- **Approvals:** turning talent pages back on, given by Savannah on 13 Dec 2026. None given for merge.
- **Still to check before merge:** a person in search and a person's page in the Cloudflare preview and on iPhone; the pricing and marketing copy was being rewritten on the assumption this stayed hidden.
