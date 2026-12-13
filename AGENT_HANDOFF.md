# Books and games: try them on a private preview (not live)

**In plain words:** games (and books) are already built on web and iPhone and were switched off. This branch switches them on so a private preview link can show them against Staging, the practice copy of Plot. Nothing here is live. **Do not merge this branch yet**: merging turns books and games on for every web user.

Status: paused, waiting on Savannah for the game data keys (see Blockers).
Last updated: 2026-12-13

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
- IGDB data is fetched with a Twitch developer app's Client ID and Client Secret. Savannah has to create that app (dev.twitch.tv, Applications, Register). Until both are set as Staging function secrets, a game search answers with `failed: ['game']` and shows no games. Books do not need them.

## Exact next action
1. Set `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` and `CATALOG_SEARCH_ENABLED=true` on Staging: `pnpm run supabase:staging -- secrets set ...` (the npx copy of the CLI was broken on this machine; `/opt/homebrew/bin/supabase ... --project-ref uzrhfivnhdcfieuaxzip` works).
2. Open the branch's Cloudflare preview, search for a game, save it, open its page.
3. Before going live, work through "Before the day" in `docs/ops/free-plan-switch-on.md`. Production secrets, the merge and the `free_type_rule` row each need Savannah's yes.
4. Delete this file in the last commit before merge.
