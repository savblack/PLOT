# Books import in the background (pivot stage D, slice 3)

**In plain words:** a Goodreads or StoryGraph import can now run in the
background, so a big file keeps importing after the tab is closed. It is still
switched off, so nobody sees a change. Savannah needs to do nothing now.

- Status: ready for review. Not to be merged without Savannah's yes (it adds
  a migration, which applies to production on merge).
- Goal: move the book import from #1896 onto the import-worker.
- Owner: Claude Code (bb thread thr_bcnve4rmvf)
- Branch: `agent/2026-12-06-book-import-worker`
- Worktree: bb-managed, outside the main checkout (not nested)
- Last updated: 2026-12-06

## Done
- `supabase/migrations/20261206100000_import_jobs_book_sources.sql`: lets an
  import job carry the source `goodreads` or `storygraph`.
- `supabase/functions/import-worker/index.ts`: `runBookJob` (parse, match in
  slices with checkpoints, write). Refused until `CATALOG_SEARCH_ENABLED` is
  `true`. Counts each Open Library request against the job owner's allowance.
- `supabase/functions/_shared/catalogBooks.ts`: Open Library code moved out
  of `catalog-search` so both functions share it.
- `packages/core/bookImport.js`: the worker names the account on reads and
  writes; the apps still never send an owner.
- `packages/core/importJobs.js`: `BOOK_IMPORT_SOURCES`; a books job cannot be
  queued while `MEDIA_CATALOG_ENABLED` is off.
- A second agent read the diff; its job-lifecycle findings are fixed.

## Checks
- Passed: `pnpm run check`, core unit 1691, web unit 754, mobile typecheck,
  `migrations:check`, `migrations:contract`, `copy:check`, `core:check`,
  `deno check` on every edge function, `deno lint`, `_shared` deno tests,
  `staging:test book-import-job` (10 checks) and `rls-coverage`.
- Run on Staging, 6 Dec 2026 (`scripts/staging-book-import-e2e.mjs`, new):
  a 26-book Goodreads-format file went through the deployed worker. 24 saved,
  1 second edition counted as a duplicate, 1 made-up title left unmatched,
  0 failed, in 36 seconds. Statuses, ratings, notes and dates came across.
  The same file again added nothing (13 seconds). Uploads were removed.
  The file was built in Goodreads' export layout with ISBNs taken from Open
  Library; it was not Savannah's own export, and no StoryGraph file was run.
- Staging state after the test: migration 20261206100000 applied and
  recorded; this branch's `import-worker` deployed; `CATALOG_SEARCH_ENABLED`
  set for the test and unset again afterwards.
- `runBookJob` still has no unit test of its own; the e2e script is its test.

## Next action
- Savannah: merge or not.
- Before the switch goes on: try Savannah's own Goodreads export and a
  StoryGraph export with the e2e script; wording on the import card for books
  ("titles", "history").
- Then: book and game detail lookups, "Also as" links, Hardcover.

## Approvals
- Given (Savannah, 6 Dec 2026): build this; a books import counts toward
  activation; keep building, confirm before turning anything on.
- Still needed: merge; turning on `CATALOG_SEARCH_ENABLED` /
  `MEDIA_CATALOG_ENABLED`.

Delete this file in the last commit before merge.
