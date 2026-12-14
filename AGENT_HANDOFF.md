# Handoff: title-page review fixes

**In plain words.** A review of the four title-page caching changes merged on 14 Dec 2026 (#1950 to #1953) found three faults. All three are fixed on this branch and a pull request is open. Nothing is merged and nothing is deployed. Savannah needs to decide whether to merge, and then give a separate OK for a manual deploy of the `title-page` Supabase function (merging alone does not update it).

- **Goal:** fix the three confirmed defects without adding database reads in the normal path and without changing what a page shows.
- **Owner:** Claude (agent), for Savannah.
- **Status:** paused. Work finished, pull request open, waiting on Savannah.
- **Branch:** `agent/2026-12-14-title-page-review-fixes` (from `origin/main` at `835ddc0b4`)
- **Worktree:** `~/Developer/PLOT-worktrees/2026-12-14-title-page-review-fixes`
- **Last updated:** 2026-12-14

## Done (one commit each)

1. `fix(title-page): keep the answer from a load that finishes after its timeout`
   `supabase/functions/_shared/ttlCache.ts`, `ttlCache.test.ts`. A slow load used to be thrown away at its timeout and restarted every 30 seconds. A late success is now stored; no second load starts while one is still running; a load that never settles is given up on after ten timeouts.
2. `fix(title-page): confirm a keep=member hint before reading Plot content`
   `titleKeepList.ts` (`confirmMember`), `titlePageData.ts` (`keepStateFor`, `keptPlotContent`), `title-page/index.ts`, `titlePageData.test.ts`. The public `keep=member` hint is no longer believed outright: a held snapshot answers, else one cached one-row read.
3. `fix(title-page): keep a partial Plot content answer for an hour, not a week`
   `titlePlotContent.ts` (`partial`), `titlePageData.ts`, `title-page/index.ts` (`X-Plot-Content-State` header), `apps/website/functions/_lib/title.js`, `sharedCache.js`, `titleCachePolicy.js` (`contentPartial` tier), tests on both sides.

## Checks passed (2026-12-14, local)

- `DENO_NO_PACKAGE_JSON=1 deno test --node-modules-dir=none --cached-only supabase/functions/_shared/`: 243 passed, 0 failed
- `node --test apps/website/functions/_lib/titleTiers.test.js apps/website/functions/_lib/title.test.js scripts/tests/titlePageCache.test.mjs`: 93 passed, 0 failed
- `node scripts/build-title-page-renderer.mjs --check`: clean (generated renderer unchanged)
- `pnpm run edge:check`: 43 functions typecheck, tests pass, lint clean
- `pnpm run check`: pass
- `pnpm run test:unit`: pass

Not done: no deploy, no run against Staging or production, no measurement under a really slow database (the behaviour is covered by tests with a stand-in database).

## Exact next action

Savannah reviews the pull request. After merge (the Cloudflare half deploys by itself), the `title-page` function needs a manual deploy from `main`, with her OK. Rollback for the function: redeploy `title-page` from commit `835ddc0b` (the current v1254).

## Approvals

- Given: fix the three defects and open a pull request.
- Still needed: merge; the manual production deploy of `title-page`.

## Blockers

None.

## Before merge

Delete this file in the last commit (see `docs/ops/agent-worktrees.md`).
