# SEO recovery stack, rebuilt on today's main

**Status:** paused (rebuild finished, draft pull request open, waiting for Savannah's go to merge; nothing merged, nothing written to production)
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
  - Three migrations, numbered after main's newest:
    `20261213110100_title_keep_list`, `20261213110200_title_editor_summaries`,
    `20261213110300_title_keep_list_seed`. #1836's own migration is dropped
    (the keep-list one removed everything it created).
  - The seed migration loads the 3,703 CSV rows in the same deploy, marks the
    29 that `adultTitleReason()` flagged against TMDB on 13 Dec 2026, and
    writes log rows. TMDB still had all 3,703.
  - `title-page/index.ts` pages the whole keep-list (ordered by media_type,
    tmdb_id, until an empty page). An empty or unreadable list gives a 503
    allowlist, an `unknown` lookup and no sitemap write. The Cloudflare layer
    also refuses an empty allowlist.
  - The view takes titles from `title_page_index`; the sitemap build fills
    missing ones from TMDB in saved chunks of 300 and leaves untitled rows out.
  - `origin/main` (a3a22e875) merged in on 13 Dec 2026.
- **Checks passed (13 Dec 2026, after the last code change):** `pnpm run check`;
  `pnpm run lint`; `test:website` (130); `test:marketing` (305); web unit
  (764); core unit (1783); `scripts/tests/*` incl. `titlePageIndexWrite`
  (outside the sandbox); `edge:check` (43 functions, 197 tests);
  `migrations:check`; `migrations:contract`; `db:block-clause`. The three
  migrations ran in order on a throwaway local Postgres 17: 3,703 loaded,
  29 adult, 3,674 in the view, 3,674 log rows.
- **Checks not run:** `db:migration-test`, `db:function-diff`, `db:write-paths`
  and `db:drift` read production, which was not asked for; `staging:test`.
  CI runs the scrubbed-snapshot and Staging versions on the pull request.
- **Migration review (second agent, twice on 13 Dec 2026):** second pass says
  no blocking defects. Its open notes, none fixed here:
  1. Do not run or schedule `refresh_title_keep_list()` yet. It adds rows
     without the adult check, and its first run removes seed rows whose only
     reasons are database-derived (108 on an empty local database).
  2. After the deploy, trigger `title-page?sitemap=refresh` once and check
     `url_count` is near 3,674. The first build may need more than one run
     while it looks up titles. Until a build finishes the old sitemap stays.
  3. `20261213110200_title_editor_summaries.sql` is not re-runnable; it fails
     on a database that already has those objects (Staging was not checked).
  4. `database.types.ts` lacks the editor summary objects; regenerate with
     `pnpm run gen:db-types` after the migrations apply.
  5. Re-running `scripts/seed-title-keep-list.mjs --apply` or the summaries
     seed undoes later decisions. The migration has replaced the first one.
- **Next action:** wait for Savannah's go, then delete this file in the last
  commit and squash-merge with a hand-written message (no `[skip ci]`).
  Close #1836, #1860, #1861, #1863, #1864, #1865 only after it merges.
- **Not included:** #1837 (sitemap lastmod), which also conflicts with main.
