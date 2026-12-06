# Hours across books, audiobooks and games (still off)

**In plain words.** Plot can now add up the time someone has spent on books, audiobooks
and games, and put it in one total with movies and TV. This is the sum behind
"cross-media stats" and Year in Review. Nothing shows yet: there is no screen for it and
the books and games switch is off. Savannah does not need to do anything.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-06.

- Goal: stage D/E of the pivot plan (Notion "Strategy: Plot pivot to core loop + books,
  audiobooks & games"): "Stats and Year in Review turn everything into hours".
- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-06-media-hours` (the bb thread's own checkout).

## What exists

- `packages/core/mediaStats.js`: `libraryRowMinutes`, `libraryMinutes(rows, { year })`,
  `combineMinutes({ movieMinutes, tvMinutes, library })`. Pure; no database change.
- `packages/core/mediaLibrary.js`: `loadMediaLibraryStats()`, behind `MEDIA_CATALOG_ENABLED`.
- Tests: `packages/core/tests/unit/mediaStats.test.js`, `mediaLibrary.test.js`.

## Decisions made

- A book is pages x 1.5 minutes scaled by percent read, always marked as an estimate.
- A finished game with no hours recorded counts IGDB's main-story time, marked as an
  estimate. A game still being played with no hours recorded counts nothing.
- A year counts only what was finished in it. Unfinished or undated rows are all-time only.
- A started item with nothing to count from is reported as `unknown`, never guessed.
- TV minutes are passed in by the caller: today's stats count films only
  (`movieMinutes` in historyStats.js), and that is unchanged.

## Checks

Passed locally: `pnpm run check`, `pnpm --filter @plot/core run test:unit` (1709 pass),
`core:check`, `copy:check`, mobile typecheck. No migration, no edge function change.

## Next action

Wait for Savannah's yes, then delete this file in the last commit (no `[skip ci]`) and merge.

## Approvals

- Given: Savannah asked to "keep going".
- Still needed: her yes to merge; her confirmation before the switch is turned on.
