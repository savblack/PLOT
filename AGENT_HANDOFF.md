# Handoff: imported watchlist titles skip what is already watched, and carry date and genres

**In plain words:** When someone imports a watchlist from a file or through an import job, Plot used to put titles they had already watched on their watchlist, and saved each title without its release date or genres. Now a watched title is left off, and the date and genres are saved when the import knows them. Savannah decides when to merge: merging changes two database functions in production straight away.

- **Updated:** 2026-12-26
- **Owner:** Claude (bb thread), for Savannah ("can you do the follow ups?", 2026-12-26)
- **Branch:** `agent/2026-12-26-imported-watchlist-rows`, off `main` after #2169 and #2170 merged.
- **Worktree:** the bb harness worktree for this thread.

## What is done
- `supabase/migrations/20261226110000_imported_watchlist_rows_complete.sql`: swaps the one watchlist insert in `import_saved_list` and `finish_tracking_page`, built from the live bodies (not retyped). Stops unless each body holds that insert exactly once.
- `packages/core/importPipeline.js` keeps the matched title's release date; `packages/core/importLists.js` sends `release_date` and `genre_ids` in the summary. `importEngine.generated.js` regenerated.
- `scripts/staging-import-worker-saves-test.sql`: three checks (date and genres saved, watched title left off, plain summary saves as before).

## Checks
- `pnpm run check`, `pnpm run test:unit` (829 + 2370 + 159), `pnpm run edge:check` (36), `migrations:check`, `migrations:contract`: pass.
- `pnpm run staging:test -- import-worker-saves` (13 checks) and `-- tracking-jobs` (14): pass, rolled back.
- `pnpm run db:function-diff` on a copy of production: 2 functions, only the watchlist insert differs (4 lines out, 16 in).
- Not checked: `finish_tracking_page`'s watched-skip has no Staging test of its own (same statement as `import_saved_list`, which has one). The account import job (`trackingPolicy.ts`) still sends no date or genres.

## Next action
Second agent reads the diff, then draft PR. Do not merge unless Savannah asks. After merge: watch `supabase-deploy.yml`, confirm `20261226110000` in production's `supabase_migrations.schema_migrations`.

## Still open from the Simkl work (not on this branch)
- Anime, and the read-only Simkl permission: need one real Simkl account.
- The one production Simkl user's history cleanup has not run. Running it for them needs Savannah's yes to a production write.
