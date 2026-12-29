# News on Home: follow-ups

**In everyday words:** The first day of collected headlines put three stories
on the wrong movie or show. This tightens the rules so those three land on the
right title, and adds a Storybook page for the shelf. Nothing a user sees
changes: the shelf is still switched off.

- **Status:** paused (waiting for Savannah's yes to merge)
- **Pull request:** https://github.com/savblack/PLOT/pull/2189 (draft)
- **Latest code commit:** 6d398af6d
- **Owner:** Claude Code (bb thread thr_ndfebbm7hs)
- **Branch:** `agent/2026-12-29-news-followups`
- **Worktree:** `~/.bb/plugins/environment-git-worktree/host-data/worktrees/thr_ndfebbm7hs-1/PLOT` (opened by bb)
- **Last updated:** 2026-12-29
- **Full record:** `docs/features/news.md`

## Done

- `supabase/functions/_shared/newsFeed.js`, `news-refresh/index.ts`: three new matching rules, with tests in `apps/web/tests/unit/newsFeed.test.js`.
- `apps/web/src/stories/HomeStageB.stories.jsx`: "Returning With News", "Returning No News".
- Read the first production run (read-only): 21 published, 3 unmatched, 6 skipped; 3 of the 21 on the wrong title.

## Next action

1. With Savannah's yes: remove this file in the last push, `gh pr ready 2189`, `pnpm run pr:merge -- 2189 --wait`, then watch the Supabase deploy run. (Auto mode refused the merge on 2026-12-29 because she had not said "merge" for this pull request.)
2. With Savannah's yes: delete the three wrong rows from `news_posts` on production (a production write).
3. Then set `NEWS_ENABLED = true` in `packages/core/features.js`.

## Approvals

- Given (Savannah, 2026-12-29): "do all the follow ups" from the merge report.
- Still needed: deleting production rows; sending the permission emails; a lawyer's read.

## Checks

Passed: `pnpm run check`, web unit tests (862), `edge:check` type check for `news-refresh`, `deno lint` run directly, Storybook interaction tests for the Home stories (14, run outside the agent sandbox because Chromium cannot start inside it).
Not run: core unit suite, mobile type check (neither touched).

## Not done, and why

- Generated database types: regenerating breaks `edge:check` in seven other functions. See `docs/features/news.md`.
- Customize Home, and books, games and anime: see "Not built yet" in `docs/features/news.md`.
