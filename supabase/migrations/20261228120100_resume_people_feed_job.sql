-- Restart the daily job that keeps the Your people feed current.
--
-- Owner decision (Savannah, 2026-12-28): follows are back on (FOLLOWS_ENABLED
-- in packages/core/features.js) and she said yes to restarting this job.
--
-- 20261204140000_pause_hidden_feature_jobs.sql paused premium-alerts-people
-- when Your people was hidden. Your people reads people_feed, and only this
-- job refreshes it after the first fill, so with the job paused nobody's feed
-- picked up a newly announced title or a changed date.
--
-- Only premium-alerts-people is resumed. premium-alerts-seasons stays paused
-- (season-ready alerts have their own decision, docs/ops/pivot-cut-flags.md).
--
-- What starts again with it: the job calls TMDB for every followed person once
-- a day (21:00 UTC), and it writes person_release notification rows again.
-- Those rows stay hidden (HIDDEN_NOTIFICATION_TYPES in features.js lists
-- person_release whatever the switches say), because person alerts are worked
-- out on the device now. It looks back three days only, so resuming produces
-- no backlog.
--
-- cron.alter_job(active := true) changes nothing else: the job keeps the
-- schedule and command it was created with (20260928120000). A job that does
-- not exist is skipped rather than created. Safe to run twice.
--
-- To pause it again:
--   select cron.alter_job(job_id := jobid, active := false)
--     from cron.job where jobname = 'premium-alerts-people';

do $do$
declare
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped resuming premium-alerts-people';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job
     where jobname = 'premium-alerts-people' and not active
  loop
    perform cron.alter_job(job_id := job.jobid, active := true);
    raise notice 'resumed pg_cron job %', job.jobname;
  end loop;
end
$do$;
