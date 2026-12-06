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
  that title, and kept only if TMDB's answer has the same title and no conflicting date.
  What is stored is TMDB's own id, title and poster. Flagged to Savannah as a judgement call.
- A movie or show Plot treats as adult (`adultTitleReason`) is never linked.

## Review

A second agent read the diff on 2026-12-06. Six findings, all fixed: the movie/show to
book direction now confirms the Wikidata entry with TMDB; a matching year alone no longer
confirms a link; the full adult rule is applied; the TMDB key cannot reach an error
report; the work-id pattern matches the table's check; an Open Library answer with none
of the works is a failure, not "no books".

## Checks

Passed locally: `pnpm run check`, `pnpm --filter @plot/core run test:unit` (1703 pass),
`migrations:check`, `migrations:contract`, `copy:check`, `core:check`, `deno check` on
catalog-search and import-worker, `deno lint` on `supabase/functions`, `deno test` on
`_shared`. Migration applied to Staging; `pnpm run staging:test -- catalog-quota` passes.
The lookup was run locally against live Wikidata, TMDB and Open Library with a stand-in
database (The Hobbit to its films; A Game of Thrones to the show; a film back to its book).

Not done: the new request has not run on a deployed function (a Staging deploy needs
Savannah's yes each time).

## Next action

Wait for Savannah's yes, then delete this file in the last commit (no `[skip ci]`) and merge.

## Approvals

- Given: none needed to build. Savannah asked to "keep going".
- Still needed: Savannah's yes to merge; her confirmation (and the IGDB and Hardcover
  agreements) before either switch is turned on.
