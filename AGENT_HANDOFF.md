# Books and games: try them on a private preview (not live)

**In plain words:** games (and books) are already built on web and iPhone and were switched off. This branch switches them on so a private preview link can show them against Staging, the practice copy of Plot. Nothing here is live. **Do not merge this branch yet**: merging turns books and games on for every web user.

Status: paused, waiting on Savannah to try the preview.
Last updated: 2026-12-14

## Goal
Let Savannah try games on Staging. Later, the same switch is what puts them live.

## Record
- Branch: `bb/implement-game-integration-thr_wr756j4x8s` (a bb harness worktree, outside the main checkout, not under `PLOT-worktrees/`).
- Approvals given (Savannah, 13 Dec 2026): IGDB agreed to commercial use in writing; books and games go on together, not games alone; take it as far as Staging only.
- Approvals still needed: anything in production (function secrets, the `free_type_rule` row, merging this branch).

## Done
- `MEDIA_CATALOG_ENABLED` is `true` in `packages/core/features.js`; `importEngine.generated.js` regenerated from it (`pnpm run import-engine`).
- Eight unit tests that pinned the switched-off behaviour now describe the switched-on behaviour. `neq` added to the in-memory Supabase test double.
- Checked on Staging (read-only): `catalog-search` is deployed (v6, 13 Dec 2026) and a `CATALOG_SEARCH_ENABLED` secret exists (value not read). `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` do not exist, on Staging or in `.env`.

## Checks
- After merging `origin/main` (4d2f73f51) on 13 Dec 2026: `pnpm run check` pass (0 errors); `pnpm run test:unit` web 796, core 1802 pass. `scripts/tests/titlePageIndexWrite.test.mjs` could not start its local Postgres inside the agent sandbox (shmget not permitted); it does not touch this change.
- `pnpm run edge:check`: pass (43 functions), run outside the sandbox because the script writes to `/tmp`.
- All PR checks passed on the first push, including both Cloudflare previews.
- Not done: a browser pass on the preview.

## Related
- PR #1941 (`agent/2026-12-13-free-plan-copy`, draft): the plan wording for switch-on day. It merges after this one, on the day the `free_type_rule` row is written.
- Docs updated here: `docs/agents/web-mobile-parity.md`, `docs/analytics/README.md`, `docs/design/shared-design-system.md`, and the checklist in `docs/ops/free-plan-switch-on.md` (IGDB ticked, Twitch keys added as their own line).

## Blockers
- None for Staging. The Twitch application exists (Savannah, 14 Dec 2026). `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` are in the main checkout's `.env` and set as function secrets on Staging. They are not set in production.

## Proof on Staging (14 Dec 2026)
Through the deployed `catalog-search`, signed in as the dedicated test account (`plot-import-e2e@example.invalid`, emptied afterwards), with a one-off script that was not committed:
- a game search returned 10 results with `failed: []`; the first had a catalog id, a cover and genres, `source: igdb`
- a search with no kinds returned 10 books and 10 games
- `detail` filled `media_game` (platforms, developers, publishers, the three time-to-beat figures)
- saving that game to `media_library` as `in_progress` succeeded
Not done: seeing a game on the preview in a browser.

## Search order (14 Dec 2026)
Savannah searched "grand theft auto" on the preview and got movies and books above the games. Fixed so the best-known result leads whatever kind it is:
- `packages/core/search.js`: `weaveCatalogResults` ranks each result by name match times how well known it is among its own kind (`resultReach`, `resultRank`, `REACH_CEILING`). Movies and TV keep TMDB's order; a book or game goes above the next one only when it outranks every movie still to come. The viewer's own saved titles stay first.
- `packages/core/mediaCatalog.js`: results carry `reach` (IGDB `total_rating_count`, Open Library `readinglog_count`). It is sent with search results and not stored, so there is no migration.
- `supabase/functions/catalog-search/index.ts`: IGDB is asked two things at once (its text search, and the most-rated games whose name contains the words), and editions, add-ons, mods, packs and updates are left out. **Deployed to Staging by hand from this branch** (`supabase functions deploy catalog-search`), so Staging's copy is ahead of `main` until this merges.
- Checked with real searches through Staging and TMDB: grand theft auto, gta, zelda, minecraft and the last of us lead with the game; pride and prejudice, the hobbit and the lord of the rings with the book; dune, inception, severance and the bear with the movie or show.
- Known and left: halo, fallout and the witcher lead with the TV show of that exact name, with the games straight after. Each game's title is longer than the search ("Halo: Combat Evolved"), so the exact-name show wins. Savannah confirmed on 14 Dec 2026 that this is right: in these cases the show has overtaken the game in popularity. Do not add a boost for a series of games.
- Each game search now makes two IGDB requests. IGDB allows 4 a second; Plot's own limit is 120 searches a minute for everyone together, which is exactly that.

## Exact next action
1. Savannah tries the preview (sign in with a Staging account, search for a game, save it, open its page).
2. If IGDB's agreement asks for a visible credit, add it before go-live. Their FAQ is reported to ask for "user-facing attribution to IGDB.com in a static, visible location"; Savannah has not yet said what her agreement asks for.
3. Before going live, work through "Before the day" in `docs/ops/free-plan-switch-on.md`. Production secrets, the merge and the `free_type_rule` row each need Savannah's yes.
4. Delete this file in the last commit before merge.
