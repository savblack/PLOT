-- Remove the scheduled job and SQL functions behind the Notion article review.
--
-- Marketing publishes with no review step (Savannah, 22 Dec 2026). The weekly
-- batch approves an article when its copy has passed validation and its cards
-- have rendered, so nobody sets a Status on the What's On Articles board any
-- more. The board was the only reason marketing-notion-mirror existed. Its job
-- was already switched off by hand on production; this removes it everywhere,
-- so nothing can call an edge function this change deletes.
--
--   pg_cron job   marketing-notion-mirror               unscheduled
--   function      run_marketing_notion_mirror()         dropped (the job's command)
--   function      claim_marketing_notion_mirror(uuid)   dropped (the sweep's lock)
--   function      release_marketing_notion_mirror(uuid) dropped (the sweep's lock)
--
-- The edge functions marketing-notion-mirror and marketing-notion-sync are
-- deleted from the repository in the same change.
--
-- Left in place: the marketing_posts.notion_* columns, the
-- marketing_notion_mirror_lease table, and the 'notion' and 'notion_mirror'
-- values the audit tables accept. Old rows use them, and dropping a table or
-- column is a separate, confirmed step. No marketing_posts row is changed:
-- an article left at needs_review stays unpublished.
--
-- Feedback and problem reports still open Notion pages (notify-feedback,
-- notify-report). That path has its own functions and is not touched.
--
-- A job that does not exist is skipped. Safe to run twice.
--
-- contracts: run_marketing_notion_mirror (the marketing-notion-mirror job is unscheduled above and the edge function is deleted in this change; nothing else calls it)
-- contracts: claim_marketing_notion_mirror (only the deleted marketing-notion-mirror and marketing-notion-sync edge functions called it)
-- contracts: release_marketing_notion_mirror (only the deleted marketing-notion-mirror and marketing-notion-sync edge functions called it)

do $do$
declare
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped removing marketing-notion-mirror';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job where jobname = 'marketing-notion-mirror'
  loop
    perform cron.unschedule(job.jobid);
    raise notice 'removed pg_cron job %', job.jobname;
  end loop;
end
$do$;

drop function if exists public.run_marketing_notion_mirror();
drop function if exists public.claim_marketing_notion_mirror(uuid);
drop function if exists public.release_marketing_notion_mirror(uuid);

-- The rows this job left in the 8-day call log (20261111190000), so the
-- hourly check has nothing to report for a job that no longer exists.
do $do$
begin
  if to_regclass('public.pg_net_calls') is null then
    return;
  end if;
  delete from public.pg_net_calls where target = 'marketing-notion-mirror';
end
$do$;
