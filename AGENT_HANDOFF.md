# Handoff: Simkl "plan to watch" goes to the Plot watchlist

**In plain words:** After today's first Simkl change (#2163, merged and live), titles a person only planned to watch in Simkl were skipped. This branch puts them on the person's Plot watchlist instead. It also makes the full "Import history and watchlist" button read everything from Simkl again, and asks Simkl for read-only permission now that Plot never writes there. Nothing is merged. Savannah needs to say whether to open the pull request.

- **Status:** paused (built and checked; no pull request yet)
- **Owner:** Claude Code thread, for Savannah
- **Branch:** `agent/2026-12-26-simkl-watchlist-anime` (bb harness worktree; anime was investigated and NOT built, see below)
- **Last updated:** 2026-12-26

## Done
- `supabase/functions/_shared/simklSync.js`: `parseSimklWatchlist()` (plantowatch only).
- `supabase/functions/simkl-sync/index.ts`: `addToWatchlist()` writes to the list named "My List" (the one the apps read). Add only; skips titles already on the list or already in history. `full` flag on `sync`. Scope is now `media:read`.
- `supabase/functions/_shared/tmdbTitleFacts.ts`: poster and release date from TMDB for the added rows (40 second budget, rows are saved without them past that).
- `supabase/functions/import-worker/index.ts`: the full import asks Simkl for everything (`full: true`).
- Core and apps: `watchlistCount` in the summary sentence, `LISTS_CHANGED_EVENT`, `watchlist` on `simkl_synced`.

## Checks
- `pnpm run check`, `pnpm run test:unit` (825 + 2368 + 159), `pnpm run edge:check` (36), `pnpm run copy:check`, mobile `typecheck`, Playwright `trakt-sync.spec.js` (6): all pass.
- Not done: no real Simkl account; no deployed run of `addToWatchlist` (it has no unit test of its own, only the parser does).

## Findings that need Savannah
1. **Trakt and Plex watchlist imports go to a list the apps never show.** `trakt-sync` and `media-sync` write watchlist titles to a `lists` row named `__watchlist__`. The apps read only `My List`. No trigger copies between them. Staging has 2 such lists holding 6 titles. Not fixed here: it touches other imports and existing user data. Whether the file imports (Letterboxd `watchlist.csv`) are affected is unverified.
2. **Anime is not built.** Simkl's documented anime entries carry no TMDB id, and the docs do not say whether one would be a movie or a show. Needs one real Simkl response before any code.
3. **Old wrong history rows** (plan-to-watch saved as watched before #2163) are still there. They also block this feature for those people: a title already in history is not added to the watchlist. A cleanup needs her yes.

## Settled
- Plot is on Simkl's newer sign-in system (AUTH V2): the code uses `/oauth2/*`, which rejects old-system apps, and Staging has a working Simkl connection. The April 2027 shutdown does not apply.

## Next action
Open a draft pull request when Savannah says so. A second agent should read the diff first (it writes to people's watchlists with the service key).
