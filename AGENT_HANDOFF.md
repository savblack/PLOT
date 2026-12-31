# "Also as" on every kind of title

**In plain words:** "Also as" now covers movies, shows, books, audiobooks and games, on web and
iPhone. A movie or show links to its book, audiobook and games; a game links to the book, movie
or show it is based on or that was made from it. Anime and manga are not done. This includes one
small database change (Savannah said yes on 31 Dec 2026) that reaches the live database on merge.
Nothing is merged. It has been seen working in the web app against Staging; not yet on iPhone.

- **Status:** paused (slices 1 and 2 built and seen working on web, draft pull request #2227 open, waiting on Savannah)
- **Owner:** Claude Code thread in bb (`thr_wtmh24nuq9`)
- **Branch:** `bb/expand-also-as-panel-to-all-media-types-thr_wtmh24nuq9` (made by the bb harness, so not the `agent/<date-task>` name)
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_wtmh24nuq9-1/PLOT` (made by bb; outside the main checkout, not nested in it)
- **Last updated:** 31 Dec 2026

## Goal

"Also as" on movie, TV, book, audiobook and game pages (anime and manga if cheap), web and iPhone,
each link labelled by format. Only links the data really supports.

## Where honest links can come from (checked against Wikidata on 31 Dec 2026)

| Direction | Source | How a match is decided | State |
|---|---|---|---|
| Book to movie/show | Wikidata "based on", by Open Library work id | TMDB's own record must have the same title and a release within a year | Already live |
| Movie/show to book | Same, by the TMDB id the app holds | Same check, the other way round | Server code existed, no page called it. **Slice 1** |
| Book to audiobook, and back | Plot's own catalog | Same title and an author in common | Already live |
| Audiobook to movie/show | Through its matched book | Both checks above | **Slice 1** |
| Movie/show to audiobook | Through its books | Both checks above | **Slice 1** |
| Game to/from book, movie, show | Wikidata "based on", by IGDB slug (property P5794). About 2,680 games have such a link: 221 to a book with an Open Library id, 639 to a movie or show with a TMDB id; 341 movies/shows are based on a game | Would confirm the game's name with IGDB, as TMDB is used today | **Slice 2.** The slug is asked from IGDB at lookup time, so nothing new is stored on the game |
| Anime to/from manga | AniList's own relations, or Wikidata (about 2,540 anime-from-manga pairs with AniList ids on both sides) | Exact ids | Not built. Same migration |
| Anime (AniList) to the same show on TMDB | Wikidata entries carrying both ids (about 5,460) | TMDB title check | Not built |

Not possible honestly: "same franchise" links. Wikidata says Dune: Awakening is part of the Dune
franchise, not that it is based on the novel, so the Figma concept's "Game · Dune: Awakening" on
the Dune book would not appear under exact rules. Linking by franchise would also attach every
spin-off to every title. Recommended: do not.

## Done (slice 1)

- `packages/core/useAlsoAs.js`: the hook a movie's or show's page uses. Signed-in only (the function refuses anyone else).
- `packages/core/mediaLibrary.js`: `loadAlsoAs` sends `formats: true` for movies and shows; `reportAlsoAsOpen` fires the new event.
- `packages/core/mediaItemPage.js`: `alsoAsLabel` ("Book · 1965"), used by all four surfaces.
- `packages/core/analyticsEvents.js`, `config.js`, both apps' `configure()`: `also_as_opened` `{ from_kind, to_kind }`. Documented in `docs/analytics/README.md`.
- `supabase/functions/_shared/alsoAs.ts`: `formats` on a movie/show adds each book's audiobook; an audiobook gets its book's movies and shows. Older apps that do not send `formats` get what they got before. Tests in `alsoAs.test.ts`.
- Web: `TitleStageBView.jsx` (`AlsoAs` section, right column, above "More like this"), `TitleStageB.jsx`, `TitleStageB.css`. Opening a book leaves the title panel through App.jsx's existing `onBrowse` handler.
- iPhone: `TitleStageBView.tsx` (`AlsoAs`), `TitleStageB.tsx`. Existing book pages on both apps now fire the event and use the shared label.
- `importEngine.generated.js` regenerated (it bundles `config.js`).

## Done (slice 2: games)

- `supabase/migrations/20261231100000_also_as_games.sql`: adds `media_also_as.version` (default 1) and widens the `subject` check to `igdb:<id>` and `anilist:(anime|manga):<id>`. Additive; every old subject still passes. Nothing writes an AniList subject yet.
- `packages/core/mediaCatalog.js`: `wikidataGameClaims`, `confirmIgdbLink`, `wikidataGameSources`, `wikidataRowIsTmdbTitle`, `sameGameName`, `IGDB_SLUG` (bundle regenerated with `pnpm run media-catalog`).
- `supabase/functions/_shared/alsoAs.ts`: three new Wikidata queries (games of a book, games of a movie/show, what a game is based on or led to). A game claim is confirmed by asking IGDB for the slug and requiring IGDB's name to be Wikidata's label or an English alias, and the years within one. Stored answers below `ALSO_AS_VERSION` (2) are worked out again. `alsoAs()` takes `{ igdb, tmdbKey }`; `catalog-search/index.ts` passes `igdbForPicks()`.
- A second agent read the whole diff on 31 Dec 2026 and found nothing blocking. Three of its points were fixed: IGDB being down no longer hides a title's book and movie links (the answer is stored as version 1 and tried again after a day); an answer worked out without IGDB is no longer stored as complete; the migration finds the old `subject` rule by what it checks instead of by an assumed name. Not changed: firing the event on a link that then fails to open (edge cases only), and the trust level (a Wikidata entry that copies both a game's slug and its name could attach a title to it, the same as the book links already live).
- Request flag `kinds: ['game']`: an app that does not send it never gets a game link (old iPhone builds would draw one as a broken movie link).
- Core: `loadAlsoAs` accepts a game and sends the flag; `useMediaItem` loads links for games; `alsoAsInCatalog` decides which page a link opens. Both apps' book/game pages use it.

Seen working against the real sources on 31 Dec 2026 (a local script running `alsoAs()` with an in-memory catalog, real Wikidata, IGDB, TMDB and Open Library): a Harry Potter book gave its movie, the new show and two games; the Last of Us show gave the game and the game gave the show; The Witcher 3 gave six of the books; an app without the flag got no games.

## Checks

- `pnpm run test:unit`: all pass except `scripts/tests/titlePageIndexWrite.test.mjs`, which starts a local Postgres and is blocked by this session's sandbox (shared memory). Unrelated to this change; CI runs it.
- `pnpm run check`: pass (0 errors; the 127 lint warnings are the existing backlog).
- `pnpm --filter @plot/mobile run typecheck`: pass. `pnpm run copy:check`: pass.
- `pnpm run edge:check`: type check and the 507 `_shared` tests pass; its lint step could not write `/tmp/edge-lint.out` in the sandbox, so `deno lint` was run directly and is clean.
- `pnpm run migrations:check`, `pnpm run migrations:contract`: pass. The migration was applied twice to a throwaway local Postgres 17 holding the original table and two old rows: old rows keep version 1, new subjects insert, a bad one is refused.
- **Not done:** `pnpm run db:migration-test` (it restores a copy of production; CI runs it on the ready pull request with scrubbed data). `database.types.ts` not regenerated: it is read from production, which does not have the column until this merges.
- Seen working in the web app against Staging (see Staging below). **Not done:** the iPhone simulator.

## Staging (31 Dec 2026, about 12:00 to 12:30 UTC)

- Savannah said yes to putting the change on Staging. Done: `pnpm run staging:migrate` applied and recorded `20261231100000_also_as_games` (it was the only pending migration), and `catalog-search` was deployed to Staging with `SUPABASE_ACCESS_TOKEN` set from `SUPABASE_STAGING_ACCESS_TOKEN` in `.env` (the CLI's own login has no access to Staging's secrets). Staging has the TMDB, Twitch, Hardcover and `CATALOG_SEARCH_ENABLED` secrets.
- Staging's data service (PostgREST) had answered nothing since about 11:20 UTC, roughly 40 minutes before anything above: every `/rest/v1/` request hung, the gateway returned 504, and its last log lines were `Warp server error: Thread killed by timeout manager`. Cause unknown. With Savannah's yes the Staging project was restarted through the Management API (`POST /v1/projects/<staging ref>/restart`) at about 12:45 UTC, and all services reported healthy about three minutes later.
- **Seen working on web** (local `pnpm run dev` against Staging, signed in as the Staging test account, Playwright): a show's page listed its game ("Game · 2013"); pressing it opened the game's page, whose "Also as" listed the show ("TV show · 2023"); pressing that opened the show's title page over the game page; a movie's page listed its book and three games, at desktop width and at 390px. `catalog-search` answered 200 each time with `failed: []`.
- To repeat it: `pnpm run staging:session`, `pnpm run dev` outside a sandbox (the server listens on `localhost`, IPv6 only), then open `/home?panel=tv-<id>` or `/home?panel=movie-<id>`. A bare `/?panel=` redirects to `/home` and drops the title.
- **Not seen on iPhone.** No simulator run.

## Next action

1. See it in the iPhone simulator (`docs/ops/mobile-builds.md`): a show with a game, the game's page back to the show, a movie with a book.
2. After merge: check `supabase_migrations.schema_migrations` on production, watch the `supabase-deploy.yml` run, and run `pnpm run gen:db-types`.
3. Slice 3, anime and manga. Open question: AniList's own relations link a manga to an AniList anime, but Plot hides an AniList anime that TMDB already has, so that link could open a second page for a show people track as a TMDB title. Wikidata has about 5,460 entries carrying both an AniList anime id and a TMDB id, which could send the link to the TMDB title instead.
4. A movie's other screen versions (a remake, a miniseries) through the shared book.

## Approvals

- Given: Savannah's yes to the database change for games, anime and manga (31 Dec 2026, in the bb thread).
- Given: her yes to putting the migration and function on Staging (31 Dec 2026).
- Given: her yes to restart the Staging project (31 Dec 2026).
- Needed: her say-so to merge.

## Risks

- Every stored answer older than a day is worked out again once after this ships (the version bump), so the first open of each book page costs a lookup again.
- If the function is ever rolled back to the build before this one after version 2 answers exist, that old build would hand stored game links to old iPhone builds, which cannot draw them. Roll forward instead.
- A game page listing a whole series: a game based on a book series links to each book in it (up to 8), as a show already does.
- A movie or show page opened for the first time now spends two Wikidata requests, one TMDB request and at most one IGDB request (answer stored 30 days) and one of the shared 120-a-minute catalog allowance. Movie pages are opened far more often than book pages.
- Merging touches `supabase/functions/`, so `supabase-deploy.yml` redeploys `catalog-search` and the functions that bundle `importEngine.generated.js`. Watch that run.
