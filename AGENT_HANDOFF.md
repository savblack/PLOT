# "Also as" links between books and their movies or shows (still off)

**In plain words.** Plot can now work out that a book was made into a movie or show, and
which books a movie or show came from, so a title page can later say "Also a movie" or
"Also a book". Nothing shows yet: there is no screen for it and both switches are off.
Savannah does not need to do anything; this waits for the same go-ahead as the rest of
books and games.

Status: **paused** (ready for review; do not merge without Savannah's say).
Last updated: 2026-12-06.

- Goal: stage D of the pivot plan (Notion "Strategy: Plot pivot to core loop + books,
  audiobooks & games"), the "Also as" cross-links, starting with movie/TV ↔ book.
- Owner: Claude Code session in bb thread thr_bcnve4rmvf.
- Branch: `agent/2026-12-06-also-as` (worktree is the bb thread's own checkout, not
  under `../PLOT-worktrees/`).

## What exists

- `supabase/migrations/20261206130000_media_also_as.sql`: new service-only table
  `media_also_as` (subject, links, fetched_at). Additive.
- `supabase/functions/_shared/alsoAs.ts`: the lookup. Wikidata "based on" (and "part of
  the series") finds the links; each TMDB id is then confirmed with TMDB, each Open
  Library id with Open Library. Stored 30 days, empty answers included.
- `supabase/functions/catalog-search/index.ts`: new request
  `{ alsoAs: { kind: 'book', id } | { kind: 'movie'|'tv', tmdbId } }`.
- `supabase/functions/_shared/catalogBooks.ts`: `lookupWorks(olids)`, `userAgent` exported.
- `packages/core/mediaCatalog.js`: `wikidataScreenClaims`, `wikidataBookWorks`,
  `confirmTmdbLink`, `ALSO_AS_MAX` (bundle regenerated with `pnpm run media-catalog`).
- `packages/core/mediaLibrary.js`: `loadAlsoAs(subject)` → `{ links, pending }`.
- Tests: `packages/core/tests/unit/mediaCatalog.test.js`, `mediaLibrary.test.js`,
  `scripts/staging-catalog-quota-test.sql` (new block for the table).

## Decisions made

- No new switch: it sits behind `MEDIA_CATALOG_ENABLED` (apps) and
  `CATALOG_SEARCH_ENABLED` (function), because a link to a book needs book pages.
- The "never guess a TMDB ID" rule: a TMDB id from Wikidata is used only to ask TMDB for
  that title, and kept only if TMDB's answer has the same title or a release within a
  year of Wikidata's date. What is stored is TMDB's own id, title and poster. Flagged to
  Savannah as a judgement call.
- Adult-flagged TMDB titles are dropped.

## Checks

Passed locally: `pnpm run check`, `pnpm --filter @plot/core run test:unit` (1702 pass),
`migrations:check`, `migrations:contract`, `copy:check`, `core:check`, `deno check` on
catalog-search and import-worker, `deno lint` on `supabase/functions`, `deno test` on
`_shared` (186 pass). The lookup itself was run locally against live Wikidata, TMDB and
Open Library with a stand-in database (The Hobbit → 5 films; A Game of Thrones → the
show; a film → its book).

Not done: the new request has not run on a deployed function (Staging deploy needs
Savannah's yes each time). The `media_also_as` migration must be on Staging before
`pnpm run staging:test -- catalog-quota` passes.

## Next action

Second-agent review of the diff (required for a migration), fix findings, apply the
migration to Staging, run the Staging test, open the PR. Delete this file in the last
commit before merge.

## Approvals

- Given: none needed to build. Savannah asked to "keep going".
- Still needed: Savannah's yes to merge; her confirmation (and the IGDB and Hardcover
  agreements) before either switch is turned on.
