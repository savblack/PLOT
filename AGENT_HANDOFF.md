# SEO recovery stack, rebuilt on today's main

**Status:** active (rebuild in progress; nothing merged, nothing written to production)
**Last updated:** 2026-12-13

## In everyday words

Six of Jacob's SEO pull requests could not be merged because each one
conflicted with `main`. This branch combines all six on top of today's `main`
so they can ship as one pull request. It keeps the adult-title rule that
`main` gained after they were written, and credits articles to "By Plot" as
Savannah decided. Nothing is live. Savannah needs to give the go before the
release, because it changes what Google sees and changes the production
database.

## Record

- **Goal:** ship #1836, #1861, #1863, #1864, #1865 and #1860 as one pull request.
- **Owner:** Claude Code (bb thread thr_mpszi9bzne). Jacob's branches are untouched.
- **Branch:** `agent/2026-12-13-seo-recovery-stack`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_mpszi9bzne-1/PLOT`
- **Approvals given (Savannah, 13 Dec 2026):** override the "wait for the
  Google December core update" hold; rebuild as one pull request; articles are
  "By Plot" with no personal author page; submitting the sitemap is fine.
- **Approvals still needed:** the go to merge (deploys to production and runs
  three migrations); any write to the production database, including loading
  the keep-list.
- **Done:**
  - Merged `jacob/seo-editor-summaries` (contains #1836, #1861, #1864, #1865),
    `jacob/seo-us-default-region` (#1863) and
    `jacob/seo-articles-credits-noindex` (#1860).
  - A title page is indexable only when it is on the keep-list AND
    `adultTitleReason()` clears it, in the edge function and the generated
    Cloudflare renderer. `TITLE_CACHE_VERSION` is 12.
  - Article author is the Plot organization; `apps/website/authors/` is not added.
  - Migrations renumbered to run after main's newest:
    `20261213110000_title_indexability`, `20261213110100_title_keep_list`,
    `20261213110200_title_editor_summaries`.
- **Checks passed so far:** `pnpm run check`; `test:website` (130);
  `test:marketing` (305); web unit (761); core unit (1783); `edge:check`
  (43 functions, 197 tests); `migrations:check`; `migrations:contract`;
  `db:block-clause`.
- **Checks not run:** `db:migration-test` and `db:function-diff` (no local
  Postgres 17 on this machine); `staging:test` (CI runs it on a pull request
  that touches migrations); `scripts/tests/titlePageIndexWrite.test.mjs`
  (starts a local Postgres, blocked by the sandbox).
- **In progress:** an independent read of the three migrations by a second agent.
- **Open problem:** the keep-list starts empty. Between the merge and the
  keep-list load, every title page would be noindex and the sitemap empty.
  The release must not have that window.
- **Next action:** act on the migration review; close the empty keep-list
  window; open one draft pull request; close #1836, #1860, #1861, #1863,
  #1864, #1865 only after it merges.
- **Not included:** #1837 (sitemap lastmod), which also conflicts with main.
