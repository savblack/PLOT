# Handoff: point Plot at the US East database

**In plain words.** Plot's live database is moving from Mumbai to US East so it is faster for
US users. This branch changes every place in the code that names the old database so it names
the new one. It must not be merged until the switch itself, because merging makes the websites
and the automatic database jobs use the new database straight away.

- **Status:** paused, waiting for the switch. Do not merge early.
- **Goal and full record:** Linear SUH-717 (inventory, what was copied, the switch plan, approvals).
- **Owner:** Savannah. Agent work so far in bb thread `thr_y79i69v7yh`.
- **Branch:** `bb/analyze-user-geographic-distribution-thr_y79i69v7yh` (bb-managed worktree; the name predates the task).
- **Last updated:** 2026-12-31.

## What changed

- Old project ref `mkegtssedjyqldysvzga` replaced with `drtgqcyooqulexzeappt` in 41 files:
  Pages Functions, Worker configs, CSP headers, `supabase/config.toml`, the production checks in
  `supabase/functions/_shared/signupBypass.ts` and `posthogLog.ts`, scripts, tests, workflows, docs.
- Old publishable key replaced with the new project's publishable key (public by design).
- Production pooler host default changed to `aws-2-us-east-1.pooler.supabase.com` in
  `scripts/check-migration-drift.mjs` and `scripts/lib/pg-sandbox.sh`.

## Checks

- Passed: `node --test apps/web/tests/unit/middlewareNoindex.test.js apps/web/workers/uptime-watch/test/dbRestart.test.mjs` (26/26);
  `deno test` on the five changed or related `_shared` tests (39/39).
- **Not run:** `pnpm run check`, `pnpm run edge:check`, full unit suite. `pnpm install` fails inside the
  agent sandbox (EPERM copying into the store). Run them before `gh pr ready`.

## Next action

At the switch (SUH-717, "Switch plan"): rebase on `main`, re-run the replace if new files name the
old ref, run the checks, change the GitHub secrets and Cloudflare variables first, then merge.
Merging triggers `supabase-deploy.yml` against whatever `SUPABASE_DB_URL` points at.

## Approvals

- Given: move to US East; second free Supabase account; read-only connection to Mumbai; one-off
  secret handover function on Mumbai (given for after launch; ask again before running it earlier).
- Still needed: Savannah's go for the switch window; Google, Apple and Turnstile secrets.
