-- Remove the two scheduled jobs behind exact episode drop times.
--
-- Savannah, 18 Dec 2026: delete the exact-time parts of episode alerts. In its
-- first month the 15-minute alert told people about an episode 6 times; the
-- daily new-episode-notifications job did the rest. Production is on the Free
-- plan, the hourly time sync had already been paused by hand on 16 Dec, and
-- since then every due drop made episode-drop-alerts brake and answer 500.
--
--   episode-drop-alerts   every 15 minutes: alert at the exact air time
--   episode-air-times     hourly: read exact air times from TVmaze
--
-- Unscheduled, not paused: the Edge Functions they called are deleted in the
-- same change, so a paused job would only be a way to call something that is
-- gone. The apps stopped reading the times in the same change.
--
-- It also clears these two jobs' rows from pg_net_calls, the 8-day log of calls
-- to Edge Functions that the hourly health check reads (20261111190000). The
-- last call to episode-drop-alerts was a braked 500, and with the job gone no
-- later good call could replace it, so the check (and incident #1946) would
-- have stayed red until the row aged out. Log rows only, for jobs that no
-- longer exist.
--
-- Nothing else is removed. The tables (episode_airings, tvmaze_show_links),
-- the two SQL functions (run_episode_drop_alerts, run_episode_air_times) and
-- the notification_preferences columns stay: installed iPhone builds still
-- read episode_airings (its times are no longer refreshed, so those builds
-- show what was stored by 16 Dec), and uptime-watch uses a one-row read of it to check
-- that the database answers. The daily new-episode-notifications job,
-- send-push and push-receipts are untouched, so nobody stops getting episode
-- alerts; an episode is announced the day after it airs.
--
-- To bring them back: restore the functions from git and re-run the
-- cron.schedule calls in 20261119100000 and 20261120110000.
--
-- A job that does not exist is skipped. Safe to run twice.

do $do$
declare
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped removing the exact episode time jobs';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job
     where jobname in ('episode-drop-alerts', 'episode-air-times')
  loop
    perform cron.unschedule(job.jobid);
    raise notice 'removed pg_cron job %', job.jobname;
  end loop;
end
$do$;

do $do$
begin
  if to_regclass('public.pg_net_calls') is null then
    return;
  end if;
  delete from public.pg_net_calls
   where target in ('episode-drop-alerts', 'episode-air-times');
end
$do$;
