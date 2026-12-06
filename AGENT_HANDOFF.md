# Library shelves for books, audiobooks and games (still off)

**In plain words.** Plot can now sort someone's books, audiobooks and games into the
shelves a library screen needs: what they are part-way through, what they have saved that
is not out yet, and how many they have of each. Nothing shows yet: there is no screen for
it and the books and games switch is off. Savannah does not need to do anything.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-06.

- Goal: stage D/E of the pivot plan (Notion "Strategy: Plot pivot to core loop + books,
  audiobooks & games"): the "continue" shelf, "Upcoming", and type chips.
- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-06-library-shelves` (the bb thread's own checkout).

## What exists

- `packages/core/mediaShelves.js`: `libraryCounts`, `filterLibrary`, `continueShelf`,
  `progressPercent`, `releaseDay`, `upcomingShelf`. Pure functions over the rows
  `loadMediaLibrary` already returns. No database change, no new request.
- `packages/core/tests/unit/mediaShelves.test.js`.

## Decisions made

- A book's date from Open Library is only a first-published year (stored as 1 January),
  so it is never shown as an upcoming day. In practice "upcoming" is games until
  Hardcover supplies real book dates.
- Progress with nothing to measure against is "unknown", not 0 percent.
- An item out today is out, not upcoming; the caller passes the person's own day.

## Checks

Passed locally: `pnpm run check`, `pnpm --filter @plot/core run test:unit` (1702 pass),
`core:check`, mobile typecheck.

## Next action

Wait for Savannah's yes, then delete this file in the last commit (no `[skip ci]`) and merge.

## Approvals

- Given: Savannah asked to "continue".
- Still needed: her yes to merge; her confirmation before the switch is turned on.
