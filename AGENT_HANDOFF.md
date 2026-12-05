# stage-d-catalog

Status: paused (checkpoint, unfinished)
Branch: agent/2026-12-05-stage-d-catalog
Updated: 2026-12-05

## In plain words
This is the first slice of getting books, audiobooks and games into Plot. It adds the
place to store them (four new database tables), the shared rules for how a book or game
looks and what "finished" is called, and code that turns Open Library and IGDB answers
into that shape. Nothing in the app shows any of it yet, and the switch for it is off.
Savannah's instruction (5 Dec): keep building stages D and E now; the IGDB and Hardcover
agreement emails wait until go-live.

What Savannah needs to do: nothing yet. Before launch: email partner@igdb.com (commercial
partnership), ask Hardcover for written OK, decide on AniList (its terms ban competing
trackers). Do not merge this branch until she says so: the migration applies to PRODUCTION
on merge to main.

## Record
- Goal: stage D/E foundation per Notion "Strategy: Plot pivot to core loop + books, audiobooks & games" (PLO-646).
- Owner: Claude Code for Savannah. Worktree `~/Developer/PLOT-worktrees/2026-12-05-stage-d-catalog`.
- Done: `packages/core/mediaCatalog.js` (+ unit test, 8 pass), `MEDIA_CATALOG_ENABLED=false` in `packages/core/features.js`, migration `supabase/migrations/20261205100000_media_items_catalog.sql` (additive, read-only RLS).
- Checks passed: core unit tests (1653 pass, 0 fail), core:check, migrations:check, migrations:contract, lint (0 errors).
- Checks pending: `pnpm run db:migration-test` (needs postgresql@17 and prod credentials), `pnpm run staging:test`, `pnpm run build`, `pnpm run check`.
- Done (2nd checkpoint): edge function `supabase/functions/catalog-search/index.ts` (books via Open Library, games via IGDB, signed-in users only, caches into `media_items` + `media_book`/`media_game`), `verify_jwt` entry in `supabase/config.toml`, generated bundle `_shared/mediaCatalog.generated.js` via `scripts/build-media-catalog.mjs` (wired into `pnpm run lint`), doc line in `docs/ops/ci-sync-guards.md`. `pnpm run edge:check`: 43 functions clean. NOT run against live providers (no Twitch keys, no deployed function, tables not on any database yet), so the HTTP calls are untested.
- Needed before launch: secrets `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` (after the IGDB agreement), optional `OPENLIBRARY_CONTACT`; a per-caller rate limit like `critic-score`'s (none yet); a Staging run of the function after the migration is applied there.
- Done (3rd checkpoint, library + search UI):
  - Migration `20261205110000_media_library.sql`: new `media_library` table (user, catalog item, status, progress, rating, note, dates). Owner-only RLS. Column-by-column grants: a client can never send `user_id` or `id`. Chose a NEW table rather than widening `history`/`list_items`, so no existing table or CHECK is touched (nothing to contract).
  - `packages/core/mediaLibrary.js`: `searchCatalog`, `saveMediaItem` (insert; on 23505 update only the allowed fields), `loadMediaLibrary`. `packages/core/useCatalogSearch.js` hook.
  - Event `media_item_saved` (`EVENTS.MEDIA_ITEM_SAVED`, fired once per new save via `onMediaItemSave`, wired in web `main.jsx` and mobile `configureCore.ts`); `action_failed` with `media_item_save`; `load_failed` with `media_library`.
  - Web: `apps/web/src/components/CatalogResults.jsx` + `.css`, mounted in `SearchPalette.jsx` under the title results. Copy in `packages/core/copy/searchPalette.js` (`CATALOG_SEARCH`). Edge function changed from GET to POST body.
  - Tests: `mediaLibrary.test.js` (7, incl. a guard that the migration grants exactly the written columns and never `user_id`); `config.test.js` default list updated.
  - Checks passed: lint 0 errors, build, copy:check, core:check, migrations:check, migrations:contract, tokens:check, core tests 1660 pass/0 fail, web unit tests 754 pass, mobile typecheck, edge:check 43 clean.
  - NOT done / NOT verified: the palette section has never been seen in a browser (switch is off; function and tables are not on any database); mobile has NO UI for this yet (core logic is shared); no Library page shows books/games yet (`loadMediaLibrary` exists, nothing renders it); PostHog Tier 2 "Committed action" does not include `media_item_saved` yet, so saves do not count as activation until added in PostHog (docs/analytics/README.md).
- Next actions, in order:
  1. Hardcover adapter: check the live GraphQL response shape with a key before writing the normalizer (not guessed here).
  2. Show books/games in the one Library (web `LibraryView.jsx`, then mobile) using `loadMediaLibrary`; status change + progress controls; stats hours via `hoursForItem`.
  3. Mobile search UI for books/games (`apps/mobile/app/(app)/search.tsx`) using `useCatalogSearch`.
  4. Title panel for book/game, onboarding verbs ("Read it / Want to read", "Played it / Want to play").
  5. Per-caller rate limit on `catalog-search`; Staging run once the migrations are on Staging.
  6. Goodreads/StoryGraph CSV parsers in the import engine.
- Approvals given: build ahead of the retention gate (Savannah, 5 Dec). Emails deferred to go-live.
- Approvals still needed: merging the migration to production; flipping `MEDIA_CATALOG_ENABLED`.
- Blockers: none for building. Launch blockers: IGDB agreement, Hardcover OK, AniList decision, Audnexus legal review (do not depend on it).
- Note: the reliability gate (Notion stage A) is not confirmed passed; this work stays behind the flag.
- Delete this file in the last commit before merge.
