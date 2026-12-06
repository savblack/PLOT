# "Also as": skip Open Library for books already in the catalog, plus a Staging test

**In plain words.** A real test on Staging showed Open Library is sometimes too slow, which
made "which book is this movie from" fail now and then. Plot now uses the copy of the book
it already has instead of asking again. The test itself is saved so it can be rerun before
books are switched on. Nothing visible changes; books are still off.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-06.

- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-06-catalog-staging-e2e` (the bb thread's own checkout).
- `supabase/functions/_shared/alsoAs.ts`: `bookLinks` reads books the catalog holds and
  asks Open Library only for the rest.
- `scripts/staging-catalog-requests-e2e.mjs`: run by hand,
  `node --env-file-if-exists=.env scripts/staging-catalog-requests-e2e.mjs`. Needs
  `CATALOG_SEARCH_ENABLED=true` on Staging for the run (Savannah's yes each time).

## Checks

`pnpm run check`, `deno check` and `deno lint` pass. The script passed all 14 checks on
Staging on 2026-12-06 against this branch's function. Staging's switch is unset again.

## Known

Open Library book search timed out (5 second limit) on 2 of 4 runs from Staging. The
function reports it as a failed source and the apps can retry; whether to lengthen the
limit is open.

## Next action

Wait for Savannah's yes, then delete this file in the last commit and merge.
