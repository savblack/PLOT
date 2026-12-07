# Free plan follow-ups: clear messages and the shared-list gap

**In plain words:** an account that keeps Books or Games for free has movies and TV
read-only (that went live in #1907). This tidies three loose ends from it. Imports and
account pulls now stop straight away with a sentence a person can read, instead of
failing halfway. A shared list owned by a read-only account can no longer gain movies
through another member. And the apps get one helper that recognises "this was refused
because it is read-only" so a screen can say so. Nobody is affected today: no account
has made the choice yet, because the trial and the screen that asks the question are
not built. Savannah needs to say yes before this merges (it changes a database rule).

- **Status:** active
- **Owner:** Claude Code (bb thread thr_bcnve4rmvf)
- **Branch:** `agent/2026-12-07-free-type-follow-ups`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_bcnve4rmvf-1/PLOT`
- **Last updated:** 2026-12-07

## Done

- `supabase/migrations/20261207110000_screen_read_only_owner.sql`: replaces
  `enforce_screen_tracking()`; a new row is judged for the caller and for the row's
  owner. No triggers change, no table locks.
- `supabase/functions/_shared/freeTypeGuard.ts` (+ test): `screenReadOnly()` asks
  `can_user_track_type`; a failed question is not a refusal.
- `trakt-sync`, `media-sync` (including the companion snapshot), `simkl-sync`: 403 with
  code `screen_read_only` before any provider request.
- `import-worker`: file and connection jobs end with the read-only sentence.
- `tracking-worker`: the job ends as terminal, and no retry is reported.
- `packages/core/freeType.js`: `isReadOnlyRefusal(error)`; copy string
  `screenNotTracked` in `packages/core/copy/importJobs.js`.
- `scripts/staging-screen-read-only-test.sql`: shared-list section added.

## Checks

Passed: `pnpm run check`; core unit tests (1738); web unit tests (one known
sandbox-only failure, `record_title_page_index`); `migrations:check`,
`migrations:contract`, `copy:check`, `core:check`, `db:block-clause`; `deno check` on
the five functions; `deno lint`; `deno test` on `_shared` (194);
`pnpm run staging:test -- all` (363 PASS, 0 FAIL); `staging:test -- screen-read-only`
again after the review fixes (18 PASS). A second agent read the diff: no blockers, four
small findings, all fixed.

Not verified: the edge function changes on a deployed function.

## Next action

Wait for CI, then ask Savannah for a yes to merge. Delete this file in the last commit
before merge.

## Approvals

Given: "merge 1907 and action all follow ups" (covers doing this work, not merging it).
Needed: a yes to merge this pull request.

## Cannot be done here

- Hiding the un-tick control on an episode for a read-only account: no screen reads
  the free-plan state yet.
- The 14-day trial and the screen that asks the question: not built, needs design.
