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

## Exact next action
1. Savannah tries the preview (sign in with a Staging account, search for a game, save it, open its page).
2. If IGDB's agreement asks for a visible credit, add it before go-live. Their FAQ is reported to ask for "user-facing attribution to IGDB.com in a static, visible location"; Savannah has not yet said what her agreement asks for.
3. Before going live, work through "Before the day" in `docs/ops/free-plan-switch-on.md`. Production secrets, the merge and the `free_type_rule` row each need Savannah's yes.
4. Delete this file in the last commit before merge.
