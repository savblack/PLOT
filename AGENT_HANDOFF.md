# Handoff: same-day episode alerts for streaming shows

**Status:** active. Built and checked, NOT merged. Last updated 30 Dec 2026, about 14:40 Sydney (03:40 UTC).

## In plain words

Episode alerts arrive the day after an episode comes out, because the film database (TMDB) only gives a date. Savannah asked for alerts the same day for streaming shows, "correct and reliable for the US and Australia", and to find more data sources if needed. This branch adds a narrow same-day pass for Netflix, Apple TV and Prime Video, and moves the daily job from 12:00 UTC to 10:00 UTC (8 or 9 p.m. in eastern Australia, before the morning in the US). Anything the rule does not vouch for keeps the next-day alert, so the worst case is what Plot did before.

Merging changes a production schedule and a production job. Savannah has not said yes to merging.

## Record

- Branch `bb/same-day-episode-alerts-thr_d8aek5989c`, off `origin/main` at `95c98a5c2`. Worktree: the bb thread worktree `thr_d8aek5989c-1/PLOT`.
- `supabase/functions/_shared/episodeSameDay.ts` (+ `.test.ts`, 7 tests): the rule. Read its header first.
- `supabase/functions/new-episode-notifications/index.ts`: `checkShow` returns the ordinary block and, separately, a same-day block with the countries it is out in; `regionsOf` reads `profiles.region` for those followers only; the report gains `same_day`. Kill switch: function secret `EPISODE_SAME_DAY=off`.
- `supabase/migrations/20261230100000_episode_alerts_run_at_ten.sql`: cron `0 12 * * *` becomes `0 10 * * *`. Function body not redefined. MERGE OUTSIDE 10:00 to 12:00 UTC, or that day's run is skipped.
- `docs/features/episode-drop-times.md` ("Same-day alerts"), `docs/ops/monitoring.md`.

## Evidence

- Live TMDB probes on 30 Dec (02:47 to 03:10 UTC): `last_episode_to_air` is stale show by show; multi-network and live shows appear under Netflix. Details in the feature doc.
- Web research on release times and data sources: summarized in the feature doc's table. No outside source has trustworthy streaming release times.
- `pnpm run edge:check` clean (38 functions, 448 shared tests); `migrations:check`, `migrations:contract`, `db:block-clause` pass; `pnpm run db:migration-test` PASS on a copy of production.
- Deployed to PLOT Staging only and called with `{"dry_run": true}` at about 03:35 UTC: 200, ordinary pass found 1 show, `same_day.shows` 0 (correct: midnight Pacific had not passed). Nothing written.
- Production cron read (read-only) at 03:20 UTC: `new-episode-notifications 0 12 * * *`.

## Not done / next

1. A practice run AFTER 08:45 UTC, on Staging or production (`{"dry_run": true}`), to see real same-day titles and compare them with what is actually out in the US and Australia. This is the test that matters and has not been run.
2. A second agent read the diff on 30 Dec: no blocking bug. Fixed: the run is at 10:00 UTC, not 09:00 (a 12:35 a.m. Pacific-feed show ends about 09:37 UTC in winter); a failed same-day season read no longer costs the ordinary alert; the providers data is only asked for when the pass is on. Accepted and documented: a second alert if TMDB's season list changes overnight for a multi-episode drop.
3. Open gap: a one-off later release on a scripted show (an evening event premiere). The Streaming Availability feed was measured on 30 Dec with Savannah's free account and is too slow and patchy to confirm releases (feature doc, "Streaming Availability, measured"). Not wired. `STREAMING_AVAILABILITY_API_KEY` is in the main checkout's `.env`; 64 of 1,000 December requests used.
4. Candidates left next-day on purpose: reality shows (TMDB cannot tell live from pre-recorded), Paramount+, HBO Max and Disney+ (US evening; they gain from the 10:00 run in Australia only).
5. Staging now runs this branch's function. Staging's cron is still 12:00 UTC until the migration merges.
6. Remove this file in the last commit before merge.
