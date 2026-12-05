# Books and games backend, slice 2 (pivot stage D)

**In plain words:** this adds the next backend pieces for books and games: a
limit on how often one account can search, the code to update or remove a
saved book or game, and a Goodreads / StoryGraph file import. Everything is
still switched off, so nobody sees a change. Savannah needs to do nothing now.

- Status: ready for review. Do not merge without Savannah's yes (it adds a
  migration, which applies to production on merge).
- Goal: continue the backend for the Notion page "Strategy: Plot pivot to core
  loop + books, audiobooks & games" (stage D), following #1895.
- Owner: Claude Code (bb thread thr_bcnve4rmvf)
- Branch: `bb/implement-core-loop-backend-pivot-thr_bcnve4rmvf`
- Worktree: bb-managed, outside the main checkout (not nested)
- Last updated: 2026-12-05

## Done
- `supabase/migrations/20261205120000_catalog_search_quota.sql`: new table and
  `admit_catalog_search_request(uuid)`. 40 a minute and 600 an hour per
  account, 120 a minute for everyone. Service role only.
- `supabase/functions/catalog-search/index.ts`: asks that function before any
  outside request; new `{ isbns: [...] }` lookup (up to 20 in one Open Library
  request, checked live against openlibrary.org on 2026-12-05).
- `packages/core/mediaLibrary.js`: `lookupCatalogIsbns`, `updateMediaItem`
  (progress, rating, note), `removeMediaItem`.
- `packages/core/bookImportParsing.js`, `packages/core/bookImport.js`:
  Goodreads and StoryGraph CSV readers and a foreground import.
- A second agent read the diff; its findings (per-account minute cap, resume,
  stricter title match, ISBN check digit, cache failure reporting) are fixed.

## Checks
- Passed: `pnpm run check`, core unit (1686 pass, 1 skipped as before), web
  unit 754, mobile typecheck, `migrations:check`, `migrations:contract`,
  `copy:check`, `core:check`, `deno check` and `deno lint` on edge functions,
  `staging:test catalog-quota` (16 checks) and `rls-coverage`.
- Not run: `db:migration-test` (restores a copy of production locally; waits
  for Savannah's yes). `edge:check`'s own lint step and
  `titlePageIndexWrite.test.mjs` could not run inside the agent sandbox (they
  write to /tmp or start a local Postgres); the lint was run by hand instead.
  Nothing was run against IGDB, and the import has not been run end to end
  against the deployed function (it is off). The StoryGraph column names come
  from its documented export, not from a real file.

## Next action
- Savannah: say yes to `db:migration-test` and to merging.
- Then: screens (after designs lock), moving the book import onto the
  background import-worker, Hardcover and audiobooks, regenerate
  `database.types.ts` once the migration is on production.

## Approvals
- Given: build the backend ahead of the designs (Savannah, this thread).
- Still needed: merge; turning on `CATALOG_SEARCH_ENABLED` /
  `MEDIA_CATALOG_ENABLED` (blocked on IGDB and Hardcover agreements).

Delete this file in the last commit before merge.
