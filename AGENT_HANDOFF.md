# Handoff: adult title check false alarm, and the out-of-date title sitemap (#1868)

## In plain words

The daily check that looks for adult titles in Plot's public title list (the sitemap, which is the list of pages Plot asks Google to read) was never actually reading the list. Cloudflare turned the checker away every day, and the check reported that refusal as "adult titles found". This branch fixes the check so "I could not read the list" and "I found adult titles" are different results, and so it can get past the refusal.

Reading the list by hand turned up the real problem: the public list is an old copy with 26,904 titles, when it should hold only the roughly 3,700 kept titles. Seven of the extra titles carry an explicit TMDB tag. All seven pages already tell Google not to index them. None of the seven is on the keep-list, so rebuilding the list removes them. No title was added to the deny list.

Savannah needs to do two things: merge the pull request, and say yes (or no) to rebuilding the stored list in production. Nothing was written to production.

## Record

- Goal: fix GitHub issue #1868 (adult title health check failing daily since 4 Dec 2026).
- Owner: Claude Code (subagent for the overnight automation session). Status: finished, pull request open, not merged.
- Branch: `agent/2026-12-14-adult-sitemap-denylist`
- Worktree: `~/Developer/PLOT-worktrees/2026-12-14-adult-sitemap-denylist`
- Latest pushed commit: see the pull request (this file is updated before the push, so it cannot name its own commit).
- Last updated: 2026-12-14, about 23:30 AEDT.

## What was found (evidence)

1. All ten scheduled runs of "Adult title health" (4 to 13 Dec) logged `Failed to fetch sitemap: 403` and nothing else. Example: run 49156670558. The workflow raised "adult-flagged titles found" for any failure. The check has never completed a run.
2. `whats-on-health.yml` logs show the same Cloudflare challenge on GitHub's runners (`HTTP 403, cf-mitigated: challenge` on attempts 1 and 2, readable on attempt 3).
3. Run by hand from this Mac on 14 Dec (`node scripts/adult-title-health.mjs --live`, TMDB key from `.env`): 26,904 titles in the sitemap, 7 flagged, all by the TMDB keyword rule (6 `ecchi`, 1 `softcore`), all 7 pages already serving noindex in both the meta tag and the header. Keys from that log: tv:69607, tv:68634, tv:45125, tv:285818, tv:63525, tv:44300, movie:45491.
4. None of the 7 is in the keep-list seed (`supabase/migrations/20261213110300_title_keep_list_seed.sql`, 3,703 rows, 29 marked adult).
5. The stored sitemap is out of date. `title-page?sitemap=1` itself returns 26,904 URLs (read once, directly, 14 Dec about 12:15 GMT). The current code builds the sitemap from the keep-list only, so a rebuilt copy holds at most 3,674. The new function code is live (title pages answer `x-plot-backend: tmdb`, which needs the keep-list endpoint added in #1931), so the daily rebuild job `title-sitemap-refresh` (02:20 UTC) has not produced a new copy since the keep-list merged on 13 Dec 08:53 UTC.
6. Why the daily rebuild did not happen is NOT known. It cannot be read from the repo. The `cron-health` workflow cannot reach the production database right now (`ECHECKOUTTIMEOUT`, issues #1946 and #1947). No migration in the repo pauses `title-sitemap-refresh`.

## What changed

- `scripts/adult-title-health.mjs`: three end states (clean exit 0, found exit 1, unreadable exit 2) written to `GITHUB_OUTPUT`; the sitemap read retries a Cloudflare refusal (4 attempts, 60 s apart) and then reads the same sitemap from the `title-page` function; an empty sitemap and a TMDB outage are unreadable, not clean and not found; a refused page fetch is no longer logged as "MISSING noindex".
- `.github/workflows/adult-title-health.yml`: the issue is raised only for `found`, closed only for `clean`; timeout 30 to 60 minutes.
- `scripts/tests/adultTitleHealth.test.mjs`: 11 new tests, including the whole script end to end for each state.
- `marketing/REVIEW.md`: what the three states mean, and what to do when the check finds a title.

## Checks

- `node scripts/adult-title-health.mjs --offline`: passed.
- `node --test scripts/tests/adultTitleHealth.test.mjs scripts/tests/adultTitles.test.mjs`: 41 of 41 passed.
- `pnpm run check`: passed (lint 0 errors, build, bundle size).
- `pnpm run test:unit`: 1 failure, not from this change: `scripts/tests/titlePageIndexWrite.test.mjs` could not start a local Postgres on this Mac (`could not create shared memory segment`). Everything else passed.
- `pnpm run edge:check`: not run. Nothing under `supabase/functions/` changed.

## Exact next action

1. Savannah merges the pull request (after this file is deleted, see below). No Supabase deploy is needed: only a script, a workflow, tests and a doc changed.
2. Savannah says yes or no to the production rebuild: `select public.run_title_sitemap_refresh();` in the production SQL editor, then `select url_count, generated_at from public.title_sitemap_cache;`. Expect `url_count` near 3,674 and a new `generated_at`. If it has not moved after about three minutes, run it once more (the first run may run out of time while it looks up titles, and it saves what it found).
3. Find out why the daily job did not rebuild it (read-only): `select jobname, schedule, active from cron.job where jobname = 'title-sitemap-refresh';` and `select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'title-sitemap-refresh') order by start_time desc limit 5;`.
4. Start "Adult title health" by hand (Actions, Run workflow) once the public sitemap has refreshed. A clean run closes #1868 by itself.

## Approvals

- Given: none needed for this branch (no production write, no deploy, no list change).
- Still needed: Savannah's yes for the production sitemap rebuild in step 2.

## Blockers

None for the pull request. The rebuild waits on Savannah.

## Before merge

Delete this file in the last commit (`pnpm run worktrees -- done`), so it does not land on `main`.
