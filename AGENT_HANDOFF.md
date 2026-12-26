# Handoff: Simkl "plan to watch" goes to the Plot watchlist

**In plain words:** After today's first Simkl change (#2163, merged and live), titles a person only planned to watch in Simkl were skipped. This branch puts them on the person's Plot watchlist instead. It also makes the full "Import history and watchlist" button read everything from Simkl again, and asks Simkl for read-only permission now that Plot never writes there. Nothing is merged. Savannah needs to say whether to open the pull request.

- **Status:** paused (built, checked, read by a second agent; draft pull request open)
- **Owner:** Claude Code thread, for Savannah
- **Branch:** `agent/2026-12-26-simkl-watchlist-anime` (bb harness worktree; anime was investigated and NOT built, see below)
- **Last updated:** 2026-12-26

## Done
- `supabase/functions/_shared/simklSync.js`: `parseSimklWatchlist()` (plantowatch only).
- `supabase/functions/simkl-sync/index.ts`: `addToWatchlist()` writes to the list named "My List" (the one the apps read). Add only; skips titles already on the list or already in history. A row is saved only once TMDB answered for it (poster, release date, genres). If TMDB did not get through them all in 25 seconds, the Simkl stamp is not moved and the next sync carries on.
- A watchlist failure is reported and does not fail the sync.
- `full` on `sync` re-reads everything. Only the import-worker can ask for it.
- `supabase/functions/_shared/tmdbTitleFacts.ts`: the TMDB lookup.
- Core and apps: `watchlistCount` in the summary sentence (web and iPhone), `LISTS_CHANGED_EVENT` after a sync and after a finished Simkl import job, `watchlist` on `simkl_synced`.

## Cleanup of old wrong history (read by a second agent on 2026-12-26, fixes applied)
Savannah said "do the follow ups" on 2026-12-26, which included this cleanup.
- Production, read-only, 2026-12-26: exactly one Simkl connection, a real user (not the owner), connected and synced once on 2026-11-09. All 1,023 of their history rows came from that sync. 826 carry the old import's marks (dated the day they were made, no rating, note or mood).
- `removeMisimportedHistory()` in `simkl-sync/index.ts` runs on a full read only (the import-worker's "Import history and watchlist"). It deletes a history row only when Simkl now lists the title as planned or dropped with no watch at all (`parseSimklNeverWatched`) AND the row passes `simklHistoryRowWasMisimported` (made before the fix at `SIMKL_STATUS_FIX_AT`, dated its creation day, no rating, note, mood, not given up). Undated completed titles are kept. Planned titles then go to the watchlist.
- Second read found one serious gap, now closed: a one-tap "watched today" log in Plot has the same marks as the old import, so an account that logged titles in Plot and connected Simkl later could have lost them. The repair now also needs the Simkl connection to predate the fix and the row to be made after the connection (`integration.created_at`). Also from that read: a title Simkl lists twice (once watched) is kept, the delete repeats the rating and date tests, and each removed row is written to the function log (type, TMDB id, created time) so it can be put back.
- Still not covered by a test that runs against a database: `removeMisimportedHistory` itself (the tests cover the two helpers and match the source text).
- If the watchlist step runs out of its 25 seconds, removed planned titles reach the watchlist on a later sync, not this one.
- It has run nowhere. Nothing triggers it for that user until they press the button, or someone runs the import for them (Savannah's call).

## Second read (done 2026-12-26, separate agent)
No data-safety problem found: rows go to the right account and list, the write cannot overwrite a row, and no alert flood is expected. Fixed from it: the full import now refreshes the watchlist on screen; a watchlist failure no longer marks a good sync as failed; iPhone shows the watchlist count; rows are no longer saved without a release date (they would have joined the daily release-alert lookups for good); genres are saved; a signed-in caller cannot ask for a full re-read; a null answer from Simkl no longer throws.
**Reverted:** the scope change to `media:read`. Nobody could confirm with a real account that Simkl's list endpoint works under it, and getting it wrong would break new connections. Still `media:write`.

## Checks
- `pnpm run check`, `pnpm run test:unit` (825 + 2369 + 159), `pnpm run edge:check` (36), `pnpm run copy:check`, mobile `typecheck`, Playwright `trakt-sync.spec.js` (6): all pass.
- Not done: no real Simkl account; `addToWatchlist`, `myListId` and `tmdbTitleFacts` have never run against a database or TMDB. Their tests are source checks only.
- Known limit: Sync now and automatic sync read only what changed in Simkl. An account connected before this ships gets its existing plan-to-watch titles only from the full "Import history and watchlist" button.

## Findings that need Savannah
1. **Trakt and Plex watchlist imports go to a list the apps never show.** `trakt-sync` and `media-sync` write watchlist titles to a `lists` row named `__watchlist__`. The apps read only `My List`. No trigger copies between them. Staging has 2 such lists holding 6 titles. Not fixed here: it touches other imports and existing user data. Whether the file imports (Letterboxd `watchlist.csv`) are affected is unverified.
2. **Anime is not built.** Simkl's documented anime entries carry no TMDB id, and the docs do not say whether one would be a movie or a show. Needs one real Simkl response before any code.
3. **Old wrong history rows** (plan-to-watch saved as watched before #2163) are still there. They also block this feature for those people: a title already in history is not added to the watchlist. A cleanup needs her yes.

## Settled
- Plot is on Simkl's newer sign-in system (AUTH V2): the code uses `/oauth2/*`, which rejects old-system apps, and Staging has a working Simkl connection. The April 2027 shutdown does not apply.

## Next action
Draft pull request is open. When Savannah says go: delete this file in the same push as the last change, `gh pr ready`, merge with `pnpm run pr:merge -- <number> --wait`, then watch `supabase-deploy.yml` (it redeploys `simkl-sync` and `import-worker`).
