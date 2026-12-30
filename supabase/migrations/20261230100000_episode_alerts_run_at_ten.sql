-- Episode alerts run at 10:00 UTC instead of 12:00 UTC.
--
-- Why: same-day alerts for Netflix, Apple TV and Prime Video
-- (supabase/functions/_shared/episodeSameDay.ts). Those services release at or
-- before 12:00 a.m. US Pacific on the listed date, which is 08:00 UTC in winter
-- and 07:00 UTC in summer. 10:00 UTC is 8 or 9 p.m. in eastern Australia, where
-- 12:00 UTC was 10 or 11 p.m. and inside push quiet hours, so the phone alert
-- waited until the next morning.
--
-- Why not 09:00: the ordinary pass says yesterday's episodes are out. The
-- latest US network slot (12:35 a.m.) ends on the Pacific feed at about 1:37
-- a.m., which is 09:37 UTC in winter. 10:00 UTC is the first whole hour after
-- it. (Hawaii's late night runs later still; that was already true of some
-- of it at 12:00 UTC and is left as it was.) A US phone alert is still held
-- until 7 a.m. local by send-push.
--
-- Merge note: applied between 10:00 and 12:00 UTC, this skips that day's run
-- (10:00 has passed, 12:00 is gone). Merge outside those two hours.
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
    '0 10 * * *',
    $cron$select public.run_new_episode_notifications()$cron$
  );
end
$do$;
