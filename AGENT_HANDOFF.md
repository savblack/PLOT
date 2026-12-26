# Handoff: imported watchlists (Trakt, Plex, files) go to the real watchlist

**In plain words:** A watchlist brought in from Trakt, Plex, or an imported file was being saved to a hidden list that no screen in Plot shows, so it never appeared. This branch saves those titles to the person's actual Plot watchlist. It only ever adds: a title already on the watchlist is left exactly as it is. Savannah needs to decide when to merge it, because merging changes two database functions in production straight away.

- **Updated:** 2026-12-26
- **Owner:** Claude (bb thread), for Savannah ("do the follow ups", 2026-12-26)
- **Branch:** `agent/2026-12-26-watchlist-my-list`, stacked on `agent/2026-12-26-simkl-watchlist-anime` (draft PR #2169). Merge #2169 first.
- **Worktree:** the bb harness worktree for this thread.

## What is done
- `supabase/functions/_shared/myList.ts` (new): `myListId()` and `addToMyList()`, moved out of `simkl-sync`. Add only, skips titles already on the list or in history, saves a row only once TMDB answered for it.
- `trakt-sync` and `media-sync`: their own `ensureWatchlist()` (list `__watchlist__`) and overwriting upsert are gone; both call `addToMyList()` after history is saved. Trakt no longer stores a made-up 1 January release date.
- `supabase/migrations/20261226100000_imported_watchlist_goes_to_my_list.sql`: rebuilds `import_saved_list` and `finish_tracking_page` from their live bodies with the list name swapped. It stops without changing anything unless each body names the old list exactly twice.
- Staging tests `tracking-jobs` and `import-worker-saves` now expect `My List`.

## Second read (done 2026-12-26, separate agent) and what changed after it
- Migration: found sound (keeps owner, grants, security definer, search path; all or nothing; nothing else names the old list).
- Fixed: a title removed in Plot would have come back on the next Trakt or Plex sync, because they send the whole watchlist each time. `addToMyList()` now records each title it has dealt with in `tracking_import_items` (key `sync:<source>:<type>:<id>`, the table `finish_tracking_page` already uses for this) and skips it afterwards. Only Simkl's hand-started full import says `again: true`.
- Fixed: a watchlist failure in Trakt or Plex is reported and no longer fails the sync. Plex gets 12 seconds with TMDB per snapshot.
- New `supabase/functions/_shared/myList.test.ts` runs the real queries against an in-memory stand-in (5 tests).
- Known and left: the two database functions still save a file or import-job watchlist title without release date or genres, and do not skip a title already in history. That is how they always behaved; it was invisible while the list was hidden. Changing it means retyping their bodies, which this change avoids.
- Known and left: someone whose watchlist was imported into the hidden list before will see "duplicates" on importing the same file again. Production has no such titles.

## Facts behind it (read-only, 2026-12-26)
- Production: one `__watchlist__` list, no titles in it. Nothing to move, and the migration moves nothing.
- Staging: two such lists with six titles. Left where they are.
- The two functions are byte-identical on production and Staging (same md5).

## Checks
- `pnpm run check`, `pnpm run test:unit` (829 + 2369 + 159), `pnpm run edge:check` (36), `migrations:check`, `migrations:contract`: pass.
- `pnpm run staging:test -- tracking-jobs` (14 checks) and `-- import-worker-saves` (11 checks): pass with the migration applied inside the rolled-back transaction.
- Not run: `db:migration-test` and `db:function-diff` (they restore a copy of production locally). No real Trakt or Plex account round trip.

## Next action
A second agent reads the diff (it has a migration), then open a draft PR against the #2169 branch. Do not merge unless Savannah asks. After merge: watch `supabase-deploy.yml` and confirm version `20261226100000` in production's `supabase_migrations.schema_migrations`.

---

# Earlier on this stack (PR #2169)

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
