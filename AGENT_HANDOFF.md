# Handoff: unanswered accounts become read-only after 14 days

**Status:** active (last updated 2026-12-16)
**Branch:** agent/2026-12-16-unanswered-read-only, worktree PLOT-worktrees/2026-12-16-unanswered-read-only

## Plain English
When the free-plan rule is switched on, an account whose 14 days are over now has to pick one free group (Screen, Books or Games) or subscribe before it can save anything new. Before this, the database only limited accounts that had already picked. Nothing changes today: the rule has no row in production, so this does nothing until it is switched on.

## Done
- Migration `20261216100000_free_plan_unanswered_is_read_only.sql`: `free_trial_over()`, `can_user_track_type`, `enforce_screen_tracking` redefined.
- Staging tests extended (`free-type` 54 checks, `screen-read-only` 24 checks) and passing on Staging.
- `migrations:check`, `migrations:contract`, lint, unit tests pass (one unrelated test needs local `initdb`).

## Next
- Read the independent review, fix anything it finds, push, draft PR. Do not merge. Do not apply to production without Savannah's yes.

## Needs Savannah
- Yes to apply the migration to production after merge (Supabase is not auto-deploying).
- Answer on anime as a fourth bucket (AniList catalog vs re-bucketing TMDB anime).
