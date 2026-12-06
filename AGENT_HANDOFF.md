# Book and game detail lookups (pivot stage D/E, slice 4)

**In plain words:** when someone opens a book or game, Plot can now fetch the
details search does not carry: a book's description, and a game's "time to
beat". It is still switched off, so nobody sees a change. Savannah needs to do
nothing now.

- Status: ready for review. Not to be merged without Savannah's yes (it adds
  a migration, which applies to production on merge).
- Owner: Claude Code (bb thread thr_bcnve4rmvf)
- Branch: `agent/2026-12-06-catalog-details`
- Worktree: bb-managed, outside the main checkout (not nested)
- Last updated: 2026-12-06

## Done
- `supabase/migrations/20261206110000_media_items_details.sql`: three
  nullable columns (`media_items.details_fetched_at`, two more time-to-beat
  figures on `media_game`).
- `supabase/functions/catalog-search/index.ts`: `{ detail: <id> }` request.
  Fetched once per item, kept 30 days, counted against the search allowance
  only when a provider request is made.
- `supabase/functions/_shared/catalogBooks.ts`: `fetchWorkDescription`; a
  later search no longer wipes a stored description.
- `packages/core/mediaCatalog.js`: `openLibraryWorkDescription`,
  `normalizeIgdbTimeToBeat`. `packages/core/mediaLibrary.js`: `loadCatalogItem`.
- A second agent read the diff; its findings are fixed (slow patterns on
  hostile text, permanent failures retried for ever, allowance spent with
  nothing to fetch, an empty refresh blanking stored figures).

## Checks
- Passed: `pnpm run check`, core unit 1696, web unit 754, mobile typecheck,
  `migrations:check`, `migrations:contract`, `copy:check`, `core:check`,
  `deno check` on every edge function, `deno lint`, `_shared` deno tests 186,
  `staging:test` catalog-quota, book-import-job and rls-coverage with the
  migration applied in a rolled-back transaction.
- Not run: the `detail` request has not run on a deployed function (it is
  off). The Open Library response shape was checked against two live work
  records on 6 Dec. The IGDB time-to-beat request is written from IGDB's
  documentation as I recall it and has never been run: there are no IGDB
  keys. Treat the games half as untested until there are.

## Next action
- Savannah: merge or not.
- Before the switch goes on: run a `detail` request for a book on Staging;
  test time to beat once IGDB keys exist.
- Then: "Also as" links from Wikidata, stats in hours across types.

## Approvals
- Given (Savannah, 6 Dec 2026): keep building; confirm before turning on.
- Still needed: merge; turning on `CATALOG_SEARCH_ENABLED` /
  `MEDIA_CATALOG_ENABLED`.

Delete this file in the last commit before merge.
