# Movies and TV become read-only for someone who keeps Books or Games (affects nobody yet)

**In plain words.** Savannah pointed out that someone might want to track games and not
movies and TV. With this change, a person who did not subscribe and chose to keep Books or
Games can still see everything they saved under movies and TV and can still remove things,
but cannot add or change anything there. Nobody has made that choice yet (no screen asks
for it), so nothing changes for any current user. Because it adds a check to the tables
every user writes to, Savannah needs to say yes before it merges, ideally at a quiet hour.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-07.

- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-07-screen-read-only` (the bb thread's own checkout).

## What exists

- `supabase/migrations/20261207100000_screen_read_only.sql`: trigger function
  `enforce_screen_tracking()` on ten tables (list_items, watch_events,
  episode_watch_overrides, history, watching_progress, user_custom_list_items,
  user_favourites, user_top_lists, private_title_notes, reminders). Before insert (each
  row) and before update (each statement). Raises `screen_read_only` (42501).
- `scripts/staging-screen-read-only-test.sql`.
- `packages/core/freeType.js`: comment only.

## How it decides

- No row in `account_free_type` naming another type: allowed. That is everyone today.
- Premium: allowed. Deletes: never checked. A write made by another trigger: allowed.
- Signed-in caller: judged as that person. Service role adding a row: judged as the row's
  owner. A migration, SQL editor or restore (no caller): never judged.

## Known and accepted

- Un-ticking an episode counts as a change and is refused. The apps should hide it.
- A shared list is judged by who adds, not who owns.
- A refused connected-account pull or import fails with the raw error after its retries.
  A cleaner stop (ask `can_user_track_type(user, 'screen')` first) is a follow-up.

## Review

A second agent read the diff on 2026-12-07 and found no way it changes anything for an
account that has not chosen. Fixed from its findings: maintenance writes with no caller are
no longer judged; the tables are locked in the order live writes take them. The Staging
test itself caught that removing a watched title was refused (a follow-on trigger writes
watching_progress); fixed.

## Checks

`pnpm run check`, core unit tests (1737), `migrations:check`, `migrations:contract`,
`db:block-clause`. On Staging, rolled back: `staging:test -- screen-read-only` (15 checks)
and `staging:test -- all` (34 tests, all pass with this migration applied).

Not run: `db:migration-test` (restores a copy of production).

## Next action

Wait for Savannah's yes. Merge at a quiet hour: creating the triggers briefly locks each
table (5 second limit, then the whole migration rolls back and can be retried). Delete
this file in the last commit before merge.
