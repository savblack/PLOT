# Handoff: same-day episode alerts for streaming shows

**Status:** active. Built and checked, NOT merged. Last updated 30 Dec 2026, about 17:00 Sydney (06:00 UTC).

## In plain words

Episode alerts arrive the day after an episode comes out, because the film database (TMDB) only gives a date. Savannah asked for alerts the same day for streaming shows, "correct and reliable for the US and Australia", and to find more data sources if needed. This branch adds a narrow same-day pass for Netflix, Apple TV and Prime Video, and moves the daily job from 12:00 UTC to 10:00 UTC (8 or 9 p.m. in eastern Australia, before the morning in the US). Anything the rule does not vouch for keeps the next-day alert, so the worst case is what Plot did before.

It also adds an evening run for HBO Max (Savannah said yes to building it on 30 Dec): HBO episodes come out in the US evening, after the daily job, so a second small job at 04:30 UTC announces them that night to followers in the US and Australia, about 3:30 p.m. in Sydney instead of the following evening.

Merging changes a production schedule, adds a production table and a second scheduled job, and changes a production job. Savannah has not said yes to merging.

## Record

- Branch `bb/same-day-episode-alerts-thr_d8aek5989c`, off `origin/main` at `95c98a5c2`. Worktree: the bb thread worktree `thr_d8aek5989c-1/PLOT`.
- `supabase/functions/_shared/episodeSameDay.ts` (+ `.test.ts`, 7 tests): the rule. Read its header first.
- `supabase/functions/new-episode-notifications/index.ts`: `checkShow` returns the ordinary block and, separately, a same-day block with the countries it is out in; `regionsOf` reads `profiles.region` for those followers only; the report gains `same_day`. Kill switch: function secret `EPISODE_SAME_DAY=off`.
- `supabase/migrations/20261230100000_episode_alerts_run_at_ten.sql`: cron `0 12 * * *` becomes `0 10 * * *`. Function body not redefined. MERGE OUTSIDE 10:00 to 12:00 UTC, or that day's run is skipped.
- Evening run: rule in the second half of `_shared/episodeSameDay.ts` (`eveningShow`, `eveningReleasedBy`, `eveningRegions`; 10 tests in the file now). `index.ts`: the daily run notes due shows in `episode_evening_due`; `eveningRun` handles `{"pass": "evening"}`. `supabase/migrations/20261230110000_episode_evening_run.sql`: the table (service role only), `run_new_episode_evening()` and cron `new-episode-evening` at `30 4 * * *`. The SQL function calls the Edge Function only when the list has a row for the date, so it cannot reach a deployed function that predates the evening run.
- `database.types.ts` has the new table and function added as the generator prints them (generated from Staging, which equals production plus this branch; the committed file's older one-line style kept). A full regenerate was tried and NOT kept: the current Supabase CLI emits `NonNullable<Json>` and breaks other functions' type-checks, which is its own job.
- Later on 30 Dec (Savannah: "see if there is anything else we can do" for Disney+, Paramount+ and reality): Disney+ originals join the evening run (`eveningService` in `episodeSameDay.ts`; evidence is Disney's own monthly schedule, see the feature doc), and Reality shows on Netflix, Apple TV and Prime Video get the same-day alert on a date they drop two or more episodes (`batchService`). 11 tests in the file. Paramount+, Hulu, Peacock, Stan and Binge stay next-day: Hulu's FX shows are listed at 9 p.m. Pacific, the others publish nothing.
- `docs/features/episode-drop-times.md` ("Same-day alerts"), `docs/ops/monitoring.md`.

## Evidence

- Live TMDB probes on 30 Dec (02:47 to 03:10 UTC): `last_episode_to_air` is stale show by show; multi-network and live shows appear under Netflix. Details in the feature doc.
- Web research on release times and data sources: summarized in the feature doc's table. No outside source has trustworthy streaming release times.
- `pnpm run edge:check` clean (38 functions, 448 shared tests); `migrations:check`, `migrations:contract`, `db:block-clause` pass; `pnpm run db:migration-test` PASS on a copy of production.
- Deployed to PLOT Staging only and called with `{"dry_run": true}` at about 03:35 UTC: 200, ordinary pass found 1 show, `same_day.shows` 0 (correct: midnight Pacific had not passed). Nothing written.
- Production cron read (read-only) at 03:20 UTC: `new-episode-notifications 0 12 * * *`.

- Evening run, 30 Dec: `edge:check` clean; migration checks pass; `db:migration-test` PASS for both branch migrations on three runs. (That script is flaky: `printf: write error: Broken pipe` at line 63 makes it replay long-applied migrations on some runs and report those as failures. Not this branch's doing.)
- Both branch migrations are APPLIED AND RECORDED on PLOT Staging (`pnpm run staging:migrate`), and `run_new_episode_evening()` was updated there by hand to the final body. If either migration file changes again, repair Staging by hand. Staging test: empty list, no call; one noted show, one call, 200, nothing written; earlier dates deleted; anon and authenticated have no access, RLS on.
- A second agent read the evening-run diff: nothing blocking in the SQL or dates. Its one real finding (the migration deploys before the function, and the old function would treat the evening call as a full daily run) is fixed by the "call only when the list has rows" guard.
- Practice run on production data, 30 Dec: read-only read of the 295 followed show ids with US/AU follower counts, run through the rule locally against TMDB. No followed show has an episode dated 30 Dec. Across the 245 most popular shows with an episode that day, none is a scripted single-network Netflix, Apple TV or Prime Video show (only reality, live and multi-network), so the rule correctly announces nothing. FIRST DAY WITH A REAL TEST: Friday 1 Jan 2027 (TMDB lists Old Dog, New Tricks on Netflix, Devils' Crest on Prime Video, It's Florida, Man. on HBO). Script and inputs: thread storage `practice/run.ts`, `practice/followed.txt`.

## Not done / next

1. A practice run after 08:45 UTC on 1 Jan 2027 (and the evening one after 04:30 UTC on 2 Jan), comparing the titles with what is actually out in the US and Australia. This is the test that matters and has not been possible yet: 30 Dec had nothing to announce.
2. A second agent read the diff on 30 Dec: no blocking bug. Fixed: the run is at 10:00 UTC, not 09:00 (a 12:35 a.m. Pacific-feed show ends about 09:37 UTC in winter); a failed same-day season read no longer costs the ordinary alert; the providers data is only asked for when the pass is on. Accepted and documented: a second alert if TMDB's season list changes overnight for a multi-episode drop.
3. Open gap: a one-off later release on a scripted show (an evening event premiere). The Streaming Availability feed was measured on 30 Dec with Savannah's free account and is too slow and patchy to confirm releases (feature doc, "Streaming Availability, measured"). Not wired. `STREAMING_AVAILABILITY_API_KEY` is in the main checkout's `.env`; 64 of 1,000 December requests used.
4. Left next-day on purpose: single reality episodes, Hulu, Paramount+, Peacock, Stan, Binge, and the morning alert for Disney+'s untimed releases.
5. Staging now runs this branch's function and both cron jobs (10:00 and 04:30 UTC).
7. Merge clear of 10:00 to 12:00 UTC (see the first migration).
6. Remove this file in the last commit before merge.
