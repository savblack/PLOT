# The week on What's On

Status: ready for review (pull request open). Remove this file in the last commit before merge.

## In plain words

The weekly letter ("the week") now gets published on theplot.tv, in its own This week section of What's On. A drafted issue lands on the What's On Articles board in Notion with the other articles. Savannah sets its Status to Scheduled and it goes live on the issue's Monday. Substack and the separate Notion Newsletters board are gone from the code and the instructions. Nothing is public until she approves an issue, and no database change is needed.

## Record

- Goal: publish each issue of the week on What's On in its own section; remove Substack and the Notion Newsletters board from the flow (Savannah, 18 Dec 2026).
- Owner: Claude (this thread).
- Branch: `agent/2026-12-18-the-week-on-whats-on`
- Worktree: `~/Developer/PLOT-worktrees/2026-12-18-the-week-on-whats-on`
- Last updated: 18 Dec 2026.

## How it works

- An issue is a `marketing_posts` row with `post_type = 'guide'` and `payload.series = 'the_week'`. No new post type, no migration.
- `marketing/newsletter/publish-issue.mjs` checks the issue file and inserts it at `needs_review` (or replaces the words of an unpublished one and sends it back to review). It refuses to touch an issue that is already public. `write-issue.mjs` calls it after a draft passes (`--no-queue` skips it).
- `supabase/functions/_shared/theWeek.js` holds the shared logic: the row shape, the markdown-to-page renderer, and the Notion blocks for the review page.
- `supabase/functions/marketing-feed/index.ts`: This week section on the front page, `?type=the_week` filter, and the issue page layout.
- `/copy` comments in Notion are refused for an issue; it is corrected in its file and published again.

## Done and checked

- `node --test marketing/tests/*.test.mjs`: 299 pass.
- `pnpm run edge:check`: 43 functions type-check clean, 300 shared tests pass.
- `pnpm run check`: see the pull request for the result.
- Viewed locally against stand-in data (no real database): front page section, the filter page, and the 2 November issue page on desktop and phone width.

## Not done, on purpose

- No issue has been put on the real review board. The first real run is `node --env-file=.env marketing/newsletter/publish-issue.mjs marketing/newsletter/issues/<date>.md`, which writes one review-stage row to production. That needs Savannah's go-ahead.
- The Notion Newsletters board itself still exists in Notion. Archiving it is hers to do (or to ask for); this thread has no Notion connection.
- Any Substack publication is untouched; that is outside the code.
- The old saved issues under `marketing/newsletter/issues/` stay, minus their `.substack.md` files.
- Names (Savannah, 18 Dec 2026): the letter's section is "This week" (`THE_WEEK_LABEL` in `theWeek.js`); the week's releases filter and tag, formerly "This week" and "Upcoming this week", are "New releases".

## Approvals

- Given: build this and open a pull request.
- Still needed: merge; the first real publish to the review board.
