# Handoff: deploy Supabase from GitHub Actions

**Status: pull request open, waiting for CI and Savannah's review.** Last updated 2026-12-16.

## In plain words

Plot's Supabase has no GitHub connection, so nothing was putting merged database
changes or backend functions live. This pull request adds a GitHub Action that
does it after each merge, the same way the Staging copy of the database already
works. After it is merged, the first run should be a safe "dry run" that only
lists what it would do. You will be asked before anything real runs on production.

## Record

- Goal: replace the assumed Supabase GitHub integration (it does not exist; Savannah checked the dashboard 2026-12-16) with `.github/workflows/supabase-deploy.yml`.
- Owner: Claude (this thread). Branch: `bb/supabase-deploy-action`. Worktree: `thr_yt8a8uw8av-1/PLOT`.
- Files: workflow; `scripts/production-apply-migrations.mjs` and `scripts/lib/productionApply.mjs` (migrations); `scripts/changed-edge-functions.mjs` and `scripts/lib/edgeFunctionDeploy.mjs` (which functions); tests `apps/web/tests/unit/edgeFunctionDeploy.test.js` and `productionApply.test.js`; doc fixes in AGENTS.md, README.md, docs/ops/migrations.md, docs/ops/migration-recovery.md, and the guard workflow's header.
- Independent review by a separate agent found 8 issues; the valid ones are fixed (functions diffed from the last successful run, only `main` deploys, stale commits cannot deploy functions, hand-applied-under-another-version collision, transaction-control and `concurrently` refusal, lock timeout, config.toml removed blocks, external imports, `--no-renames`, wider log redaction).
- Evidence: production already holds all 220 migrations (latest `20261215120000`, applied by hand 2026-12-16 with Savannah's OK). Replaying the planner on real commits gives exact answers (a title-page fix redeploys only `title-page`).
- Checks passed: `pnpm --filter @plot/web run test:unit` (830), eslint on the new files, `migrations:check`, `copy:check`, `core:check`. Not passing locally and unrelated: `build-import-engine.mjs --check` (this machine's installed packages differ from CI's; file untouched).
- Not covered by a test: the live database steps of `production-apply-migrations.mjs` and the git calls in `changed-edge-functions.mjs`. The dry run after merge is the first real proof.
- Open question for the first run: whether `SUPABASE_DB_URL` can write. The script now checks this read-only and says so in the dry run.
- Known trade-off: a change to a file at the root of `supabase/functions` (deno.json) redeploys all 43 functions.
- Next action: Savannah reviews and merges. Then run the workflow by hand from the Actions tab with "Dry run" ticked and read the output; only then untick it, with her yes.
- Approvals: she approved building this and created `SUPABASE_ACCESS_TOKEN`. Still needed: her merge, and her yes before any real (non-dry) run on production.
- Delete this file in the last commit before merge.
