# One free type after the trial (built, not used by any screen yet)

**In plain words.** The rule Savannah settled is now in the code: when the 14-day trial
ends, a person either subscribes to keep every type, or picks one type (Screen, Books or
Games) to keep tracking for free. The others become read-only and nothing is removed. No
screen asks the question yet and the trial itself is not built, so nobody is affected:
every account today stays exactly as it is. Savannah needs to say yes before this merges,
because it adds a table and permission rules to the live database.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-06.

- Goal: stage C/D of the pivot plan, "one type is free, combining types is Premium".
- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-06-free-type` (the bb thread's own checkout).

## What exists

- `supabase/migrations/20261206150000_account_free_type.sql`: table `account_free_type`
  (read your own row, write nothing), `choose_free_type(text)` (first choice stands; true
  only when this call made it), `can_user_track_type(uuid, text)` (service role),
  `can_track_type(text)`, `can_track_media_item(uuid)`, and the `media_library` insert and
  update policies now require the type to be trackable.
- `packages/core/freeType.js`: `typeAccess`, `canTrack`, `typeGroupFor`, `loadFreeType`,
  `chooseFreeType`. Event `free_type_chosen` (`analyticsEvents.js`, both apps' configure).
- `supabase/functions/import-worker/index.ts`: a books import asks the rule first.
- `supabase/functions/export-user-data/collect.js`: the data export now includes
  `media_library` and `account_free_type`.
- Tests: `packages/core/tests/unit/freeType.test.js`, `scripts/staging-free-type-test.sql`.

## Decisions and known gaps

- Savannah, 6 Dec 2026: at trial end, ask to subscribe; otherwise the person picks one
  type and stays free.
- Not decided: whether the choice can be changed later. It cannot, for now.
- An account with no choice is not limited in the database. The 14-day trial is not built,
  so nobody has been asked. The trial work must tighten `can_user_track_type()` and teach
  it about the trial.
- Movie and TV tables are not restricted yet. Someone who keeps Books or Games could still
  write to them. That is a separate change to live tables.

## Review

A second agent read the diff on 2026-12-06. Fixed: the background book import skipped the
rule (service role); the event could fire twice; a failed re-read gave a contradictory
answer. Documented: the trial and the database disagree until the trial ships.

## Checks

Passed locally: `pnpm run check`, core unit tests (1737), web unit tests, `migrations:check`,
`migrations:contract`, `copy:check`, `core:check`, `db:block-clause`, `deno check` on
import-worker and export-user-data, `deno lint`, `deno test` on `_shared`, mobile
typecheck. On Staging (rolled back): `staging:test -- free-type` 26 checks,
`catalog-quota` 20, `book-import-job` 10.

Not run: `db:migration-test` and `db:function-diff` (they restore a copy of production).

## Next action

Wait for Savannah's yes, then delete this file in the last commit (no `[skip ci]`) and merge.
