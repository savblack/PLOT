-- Pause the scheduled jobs that only serve features Plot has hidden.
--
-- Savannah, 4 Dec 2026: "turn off background jobs for hidden features". The
-- apps hide these behind switches in packages/core/features.js, which the
-- database cannot read, so the jobs kept running every day for nobody:
--
--   premium-alerts-people    person_release rows (PERSON_ALERTS_ENABLED) and
--                            the Your people feed (FOLLOWS_ENABLED)
--   premium-alerts-seasons   season_ready rows (PERSON_ALERTS_ENABLED)
--   alert-email-delivery     the Premium "also email me" option
--                            (ALERT_EMAIL_ENABLED); it was never switched on
--                            and each run only planned and sent nothing
--
-- Paused, not removed. cron.alter_job(active := false) keeps the job, its
-- schedule and its command, so nothing is dropped and nothing is deleted:
-- no table, row, function or edge function changes. The hourly pg_cron health
-- check skips a paused job (scripts/lib/cronHealth.mjs), so this raises no alert.
--
-- Left running on purpose: new-episode-notifications,
-- movie-release-notifications, streaming-arrival-alerts, episode-drop-alerts,
-- send-push and push-receipts (the free alerts people still see),
-- smart-list-digest and refresh-premium-badges (still-visible features).
--
-- To bring one back, in the same change that flips its switch to true:
--   select cron.alter_job(job_id := jobid, active := true)
--     from cron.job where jobname = '<name>';
-- Only alerts for releases in the last three days (people), or emails for
-- notifications from the last seven days, are produced on the next run, so
-- un-pausing never floods anyone with a backlog.
--
-- A job that does not exist is skipped rather than created, so this cannot
-- start a job on a project that deliberately has none. Safe to run twice.

do $do$
declare
  paused constant text[] := array[
    'premium-alerts-people',
    'premium-alerts-seasons',
    'alert-email-delivery'
  ];
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped pausing hidden-feature jobs';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job where jobname = any (paused) and active
  loop
    perform cron.alter_job(job_id := job.jobid, active := false);
    raise notice 'paused pg_cron job %', job.jobname;
  end loop;
end
$do$;
