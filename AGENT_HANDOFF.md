# News on Home

**In everyday words:** Plot now collects movie and TV headlines from Deadline,
The Hollywood Reporter and IndieWire once a day, works out which movie or show
each one is about, and has an "In the news" shelf ready on Home for web and
iPhone. Each post is the publication's own headline and a link, with no
caption and no AI. The shelf is switched off, so nobody sees anything yet.
Savannah needs to decide when to merge and when to switch it on.

- **Status:** paused (ready for review; nothing merged)
- **Owner:** Claude Code (bb thread thr_ndfebbm7hs)
- **Branch:** `bb/integrate-reliable-news-into-media-feed-thr_ndfebbm7hs`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_ndfebbm7hs-1/PLOT`
  (opened by bb; not under `../PLOT-worktrees/`, and not nested in the main checkout)
- **Pull request:** https://github.com/savblack/PLOT/pull/2186 (draft)
- **Latest code commit:** the daily-schedule commit of 2026-12-28 (see `git log`)
- **Last updated:** 2026-12-28
- **Full record:** `docs/features/news.md`

## Done

- `supabase/functions/_shared/newsFeed.js`: feed reading and headline-to-title rules. Tests: `apps/web/tests/unit/newsFeed.test.js`.
- `supabase/functions/news-refresh/index.ts`: the daily job. `supabase/config.toml` entry added.
- `supabase/migrations/20261228120000_news_posts.sql`: `news_posts` table, read policy, `run_news_refresh()`, daily cron at 21:50 UTC.
- `packages/core/news.js`, `useNews.js`, `copy/news.js`, `NEWS_ENABLED` (off) in `features.js`, `NEWS_POST_OPENED` in `analyticsEvents.js`. Tests: `packages/core/tests/unit/news.test.js`.
- Web shelf: `HomeShelvesStageBView.jsx`, `HomeShelvesStageB.jsx`, `HomeShelvesStageB.css`.
- iPhone shelf: `HomeSections.tsx`, `HomeShelvesStageB.tsx` (opens the article with `expo-web-browser`).
- Docs: `docs/features/news.md`, `docs/analytics/README.md`, `docs/ops/monitoring.md`.
- Tried on the real feeds of 2026-12-28 with TMDB: 19 posts from 34 stories, all on the right title.
- Designed in the Plot Figma file ("Screens (Light)", frames `590:22368` web, `590:22754` iPhone, component `590:22367`). Savannah approved the look on 2026-12-28 with two changes, both made in Figma and code: the subtitle is "Daily entertainment headlines", and the shelf sits just above "Movies of the moment".
- A second agent read the migration and the job before the pull request opened. It found that a link the table refuses ("HTTPS://", over 2000 characters) would fail a whole write; fixed and tested, with a one-by-one fallback write. It found nothing wrong in the migration or the reading code.

## Checks

Passed: `pnpm run check`, `pnpm --filter @plot/mobile run typecheck`, web and core unit tests,
`copy:check`, `core:check`, `migrations:check`, `migrations:contract`, `db:block-clause`,
`edge:check` type checks and its 423 `_shared` tests, `deno lint` run directly.

Not run:
- `pnpm run db:migration-test` (needs `postgresql@17`, which is not installed here).
- `pnpm run staging:test -- all` and `pnpm run db:drift`.
- `scripts/tests/titlePageIndexWrite.test.mjs` cannot start Postgres inside the agent sandbox. Unrelated to this change.
- The `edge:check` lint step writes to `/tmp`, which the sandbox refuses, so it reports a failure there. `deno lint` on the same files is clean.
- Neither app was run. The shelf is off, and the table does not exist on Staging until the migration is applied.

## Next action

1. Savannah reviews the pull request. Merging applies the migration to production and starts the daily job.
2. After a day or two of rows, read `news_posts` and `alert_job_runs` (job `news-refresh`) on production, then set `NEWS_ENABLED = true`.
3. After the first deploy, run `pnpm run gen:db-types` so `news_posts` is in `database.types.ts` (the function types the table by hand until then).

## Approvals

- Given (Savannah, 2026-12-28): build headline-and-link posts from publications whose feeds can be read, accepting that their terms do not clearly allow it; skip any that block automated readers.
- Given (Savannah, 2026-12-28): posts stay headline and link only. No captions, no AI writer, no paid key.
- Still needed: merge; switching the shelf on; sending the permission emails (licensing@pmc.com, Brand_Licensing@ziffdavis.com). A lawyer's read before switch-on was recommended.

## Blockers

None for review.
