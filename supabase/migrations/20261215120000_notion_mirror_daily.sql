-- marketing-notion-mirror: once a day instead of every hour.
--
-- Production is short on memory and its background jobs have been timing out
-- on start (15 Dec 2026). Savannah chose daily for this one: the sweep is a
-- backstop. marketing-notion-sync wakes the same comparison for a single page
-- when Notion's webhook arrives, so most edits still apply straight away; the
-- sweep only catches what a webhook missed. The cost is that a missed webhook
-- can now take up to a day to apply.
--
-- 20:41 UTC is 07:41 in Sydney. No other job uses the 20:00 hour.
--
-- Schedule only. cron.alter_job leaves the job's command and active flag
-- untouched, and a job that does not exist is skipped rather than created, so
-- this cannot start a job on a project that deliberately has none. Same shape
-- as 20261107120000_background_job_schedules.

do $do$
declare
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped notion mirror schedule';
    return;
  end if;

  for job in
    select jobid from cron.job where jobname = 'marketing-notion-mirror'
  loop
    perform cron.alter_job(job_id := job.jobid, schedule := '41 20 * * *');
  end loop;
end
$do$;
