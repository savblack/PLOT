# Handoff: Simkl import only counts titles that were watched

**In plain words:** Simkl now has an app that pulls a person's Netflix and Crunchyroll watches into Simkl. Plot already connects to Simkl, so those watches can reach Plot. Before leaning on that, this branch fixes a mistake in Plot's Simkl import: titles a person only planned to watch, or gave up on, were being saved in Plot as watched. Nothing is merged or live. Savannah needs to decide whether the later steps (below) go ahead and whether sync-on-open is free or Premium.

- **Status:** paused (unfinished: only step 1 of 5 is done)
- **Goal:** make Plot keep up with Simkl correctly, then by itself
- **Owner:** Claude Code thread, for Savannah
- **Branch:** `bb/integrate-with-simkl-api-thr_qtvcqr86vw` (bb harness worktree, not under the main checkout)
- **Last updated:** 2026-12-26

## Done
- `supabase/functions/_shared/simklSync.js`: `simklEntryWasWatched()` reads Simkl's `status`. completed = watched; watching/hold = watched only with a watch date; plantowatch/dropped = never; no status = only with a watch date.
- `apps/web/tests/unit/simklSync.test.js`: test for each status.
- Evidence for the bug: Simkl's all-items reference shows a `dropped` movie with `last_watched_at: null` in the same answer Plot reads (https://api.simkl.org/api-reference/simkl/get-all-items). Found by reading code and docs, not by a live account.

## Checks
- `pnpm run check`: pass. `pnpm run test:unit`: pass. `pnpm run edge:check`: pass (36 functions).
- Not done: no real Simkl account round trip.

## Next action
Savannah's call on each, none started:
1. Plan-to-watch titles go to Plot's watchlist (no import writes the watchlist today, so this is new work, not a tweak).
2. Sync when Plot opens (check `/sync/activities`, one request). **Decided by Savannah, 2026-12-26: Premium.** Fit it to the existing Premium switch "Keep importing new watches" (`SETTINGS_VIEW.integrations.automaticLabel`), not a new control. Not started: she also wants the Simkl feature reworded and repositioned first, and has not yet approved the proposed wording.
3. Read Simkl's separate `anime` bucket (Crunchyroll watches land there; Plot skips it).
4. Send only new titles back to Simkl; today every sync re-sends the whole history.
5. Copy: "Plot keeps up with Simkl", never "Plot tracks your Netflix".

## Open questions
- Is Plot's Simkl app on Simkl's new sign-in system (AUTH V2)? Old-system apps are expected to stop around April 2027. The code uses PKCE and refresh tokens, which looks like V2, unconfirmed. Simkl developer settings would show it.
- Titles already wrongly imported as watched for existing Simkl users are not cleaned up here. That would touch real user data and needs Savannah's yes.

## Approvals
- Given: start on the status fix (implied by the conversation, 2026-12-26).
- Given: sync-on-open is Premium (Savannah, 2026-12-26).
- Still needed: the new Simkl wording and whether Plot keeps sending history back to Simkl; steps 1 to 5 above; any cleanup of existing rows; opening a pull request.
