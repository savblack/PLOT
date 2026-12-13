# SEO recovery stack, rebuilt on today's main

**Status:** paused (rebuild unfinished, usage limit reached; nothing merged, nothing written to production)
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
- **Migration review (second agent, 13 Dec 2026): ship only after fixes.**
  Fixed in `20261213110100_title_keep_list.sql`:
  - `import_title_keep_signals` raised on every call (`r.elem`); confirmed on
    a local Postgres 17 and fixed.
  - A re-import cleared `is_adult`; now it never clears it.
  - The refresh removed seeded rows whose reasons are `us_streaming_top10` or
    `tracked_title`; both are now protected.
  STILL OPEN, do not merge until done:
  1. Allowlist is capped at 1,000 rows (PostgREST) but the list has 3,703.
     `titleIndexAllowlist()` in `supabase/functions/title-page/index.ts` must
     page through `title_indexable_titles` ordered by media_type, tmdb_id.
  2. Empty keep-list window: every page noindex, and the 02:20 UTC cron
     stores an empty sitemap. Plan: a fourth migration that loads the 3,703
     CSV rows through `import_title_keep_signals`, plus guards (503 from the
     allowlist on zero keys, never store a 0-URL sitemap, edge lookup returns
     `unknown` while the list is empty). Add a test that the migration's row
     count equals the CSV's.
  3. Sitemap URLs all redirect: the view's title is `movie/123`. Join
     `title_page_index` for the real title, fill missing ones from TMDB in
     `buildTitlesSitemap` and record them, and leave untitled rows out.
  4. `refresh_title_keep_list`: add `distinct` to the trending insert (a
     duplicate item aborts it). Nothing schedules it yet.
  5. Sitemap paging orders by `tmdb_id` only; add `media_type`.
  6. Delete `20261213110000_title_indexability.sql`: the next migration drops
     everything it creates. Update the "DO NOT apply" header comments.
  7. `database.types.ts` was hand-edited and lacks the editor summary
     objects; regenerate after the migrations apply.
  8. Re-running either seed script undoes later decisions (reactivates
     removed rows; demotes approved summaries to draft).
  Then rerun every check, run the migrations on the local Postgres 17
  (`/opt/homebrew/opt/postgresql@17/bin`, needs `LC_ALL=en_US.UTF-8`), and
  open one draft pull request.
- **Next action:** item 1 above.
- **Not included:** #1837 (sitemap lastmod), which also conflicts with main.
