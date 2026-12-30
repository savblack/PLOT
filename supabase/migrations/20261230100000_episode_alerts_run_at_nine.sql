-- Episode alerts run at 09:00 UTC instead of 12:00 UTC.
--
-- Why: same-day alerts for Netflix, Apple TV and Prime Video
-- (supabase/functions/_shared/episodeSameDay.ts). Those services release at or
-- before 12:00 a.m. US Pacific on the listed date, which is 08:00 UTC in winter
-- and 07:00 UTC in summer. 09:00 UTC is the first whole hour after both, and it
-- is 7 or 8 p.m. in eastern Australia, where 12:00 UTC was 10 or 11 p.m. and
-- inside push quiet hours, so the phone alert waited until the next morning.
--
-- Nothing else changes for the ordinary pass (yesterday and the day before):
-- the last US evening broadcast of "yesterday" ends by about 08:40 UTC, and a
-- US phone alert is still held until 7 a.m. local by send-push.
--
-- Only the schedule moves. run_new_episode_notifications() is not redefined.
do $do$
begin
  -- scripts/db-migration-test.sh has no cron schema (see
  -- 20260913230451_schedule_pg_stat_statements_reset.sql). Skip out loud there.
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped rescheduling new-episode-notifications';
    return;
  end if;

  perform cron.unschedule('new-episode-notifications')
    where exists (select 1 from cron.job where jobname = 'new-episode-notifications');

  perform cron.schedule(
    'new-episode-notifications',
    '0 9 * * *',
    $cron$select public.run_new_episode_notifications()$cron$
  );
end
$do$;
