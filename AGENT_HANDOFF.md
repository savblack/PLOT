# Audit fixes (security, bugs, speed): handoff

**In plain words:** on 14 Dec 2026 a security and code review of the website, the web app,
the iPhone app and the server found one medium security gap in the database, a few smaller
ones, and several bugs and slow spots. This branch holds the fixes for all of them. Nothing
is merged. Savannah needs to do nothing until the pull requests are open; then the order to
merge and the one secret to set are in the pull request descriptions.

- **Owner:** Claude Code (bb thread `thr_5v6cn7fd48`), for Savannah
- **Branch:** `bb/security-and-performance-audit-thr_5v6cn7fd48`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_5v6cn7fd48-1/PLOT`
  (a bb harness worktree: outside the main checkout, not nested)
- **Last updated:** 2026-12-15

## State

This commit is a CHECKPOINT holding every fix in one place so nothing is lost. It is not
the shape that merges. The plan is three pull requests cut from it, by path, each from
`origin/main`:

1. **Database rules** (`supabase/migrations/20261214100000_*`, `20261214100100_*`,
   `scripts/staging-list-item-owner-test.sql`). Applies to production on merge.
2. **Server and site** (`supabase/functions/**`, `functions/**`, `apps/website/**`,
   `README.md`, `docs/**`, `.github/dependabot.yml`, `pnpm-workspace.yaml`,
   `apps/web/tests/unit/{middlewareNoindex,ogCardCache,pushDelivery}.test.js`,
   `apps/web/src/pages/NewsletterConfirmPage.jsx`, `packages/core/analyticsEvents.js`,
   `packages/core/copy/newsletterConfirm.js`).
3. **Apps** (the rest of `packages/core/**`, `apps/web/**`, `apps/mobile/**`).

The three sets touch different files and work in any merge order.

## Done, with evidence (run on the combined tree, 2026-12-14)

- `pnpm run check` (lint incl. mobile typecheck, build, bundle size): pass.
- Sync guards `footer csp changelog skills tokens colors tokens:marketing emails copy core`: pass.
- `migrations:check`, `migrations:contract`, `db:block-clause`: pass.
- `test:unit`: core 1858 pass / 0 fail; web + scripts 141 of 142. The one failure,
  `scripts/tests/titlePageIndexWrite.test.mjs`, needs a local Postgres that the sandbox
  cannot start (shmget refused). CI runs it.
- `test:website` 165, `test:workers` 120, `test:marketing` 305: pass.
- `edge:check`: all 44 functions type-check, `_shared` tests 272 pass. The script's lint
  step writes to `/tmp`, which the sandbox refuses; `deno lint` run directly is clean.

## Not verified here

- `pnpm run staging:test -- list-item-owner`: the permission check refused the direct
  database connection from this session. `.github/workflows/staging-tests.yml` runs it on
  any pull request touching `supabase/migrations/`. Read that result before merging.
- `db:migration-test` and `db:function-diff` (both restore a copy of production): not run.
  `is_premium` was copied from its newest definition (`20260924030000`) and only gains lines.
- Nothing was run on a phone, in a browser, or against a live service.

## Next action

1. Read the independent review of the risky pieces (migrations, iPhone sign-in link,
   shared-secret gate, waitlist confirm, push, Trakt) and fix what it finds.
2. Cut the three branches from `origin/main`, run the checks on each, push, open the three
   pull requests. Delete this file in the last commit of each.

## Approvals

- Given: Savannah asked for every flagged issue to be fixed and reported (14 Dec 2026).
- Still needed: merging each pull request; setting `PLOT_PAGES_SHARED_SECRET` (Cloudflare
  Pages app project, then Pages website project, redeploy, then Supabase production
  function secrets, in that order); an iPhone test of sign-in links and My Lists before the
  next App Store build.

## Decisions made (and why)

- Simkl sync left free: README, plan copy and a unit test say manual Simkl sync is free by
  design. The audit item was a false alarm.
- `list_items` unique key left as `(list_id, tmdb_id)`: trakt-sync, media-sync and four
  SQL functions upsert on it, and installed iPhone builds delete by number only. The apps
  now tell a movie from a show themselves.
- Favourites still load while the heart is hidden: My Lists counts an old favourite as
  "started", so skipping the read would show the activation nudge wrongly.
