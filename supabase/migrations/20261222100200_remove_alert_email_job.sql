-- Remove the scheduled job and SQL functions behind streaming alert emails.
--
-- The Premium "also email me" option was never switched on: delivery needed
-- the ALERT_EMAIL_DELIVER secret, and without it alert-email-delivery planned
-- and sent nothing on every run. Its job has been paused since 4 Dec 2026
-- (20261204140000), and the option itself (the Settings row, the switch and
-- the /email/unsubscribe page) was deleted from both apps on 21 Dec 2026
-- (#2060, Savannah). Nothing can turn it back on, so the paused job is only a
-- way to call a function that this change deletes.
--
--   pg_cron job   alert-email-delivery        unscheduled
--   function      run_alert_email_delivery()  dropped (the job's command)
--   function      alert_email_recipients()    dropped (read only by the edge function)
--
-- The edge functions alert-email-delivery and alert-email-unsubscribe are
-- deleted from the repository in the same change.
--
-- Left in place: the notification_deliveries table, the
-- notification_preferences.streaming_email column and its Premium trigger.
-- Dropping a table or column is a separate, confirmed step.
--
-- A job that does not exist is skipped. Safe to run twice.
--
-- contracts: run_alert_email_delivery (the alert-email-delivery job is unscheduled above and the edge function is deleted in this change; nothing else calls it)
-- contracts: alert_email_recipients (only the deleted alert-email-delivery edge function called it)

do $do$
declare
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped removing alert-email-delivery';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job where jobname = 'alert-email-delivery'
  loop
    perform cron.unschedule(job.jobid);
    raise notice 'removed pg_cron job %', job.jobname;
  end loop;
end
$do$;

drop function if exists public.run_alert_email_delivery();
drop function if exists public.alert_email_recipients(uuid[]);

-- The rows this job left in the 8-day call log (20261111190000), so the
-- hourly check has nothing to report for a job that no longer exists.
do $do$
begin
  if to_regclass('public.pg_net_calls') is null then
    return;
  end if;
  delete from public.pg_net_calls where target = 'alert-email-delivery';
end
$do$;
