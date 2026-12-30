-- The evening run of episode alerts, for HBO Max.
--
-- Why: HBO Max puts an HBO episode up in the US evening of its listed date
-- (as it starts on HBO's East Coast feed), in the US and in Australia. That is
-- after the daily run at 10:00 UTC, so until now those followers heard at the
-- NEXT daily run: the following evening in Australia, the next morning in the
-- US. The rule is in supabase/functions/_shared/episodeSameDay.ts.
--
-- How: the daily run notes the followed HBO shows that have an episode dated
-- today in episode_evening_due. At 04:30 UTC a second call to the same Edge
-- Function, {"pass": "evening"}, reads the rows for the date that has just
-- ended in the US, asks TMDB about those shows only, and writes the alerts.
-- A handful of rows a day; run_new_episode_evening() deletes earlier dates.
--
-- The job calls the Edge Function ONLY when that list has a row for the date.
-- Two reasons. Most nights no followed HBO show has an episode, and the call is
-- skipped. And only the new function code writes the list: this migration is
-- applied before the function is redeployed, and the function then live reads
-- no "pass" and would treat the call as a full daily run, five hours early.
-- With no rows there is no call, so the order of the two deploys cannot matter.
--
-- 04:30 UTC is 11:30 p.m. US Eastern in winter and 12:30 a.m. in summer, after
-- the latest scripted start on HBO (the function itself refuses before 11:15
-- p.m. Eastern). It is the afternoon in Australia. send-push (hourly at :25)
-- then delivers at 05:25 UTC: 9:25 p.m. Pacific and 10:25 p.m. Mountain in
-- winter. Eastern and Central phones are inside quiet hours by then and get the
-- push at 7 a.m.; the alert is in the app that night either way.
--
-- Nothing here is needed for correctness: with the table empty or the job
-- missing, every episode is announced by the daily run as before.

create table if not exists public.episode_evening_due (
  tmdb_id    integer not null,
  air_date   date not null,
  created_at timestamptz not null default now(),
  primary key (air_date, tmdb_id)
);

comment on table public.episode_evening_due is
  'Followed HBO shows with an episode on air_date, noted by the daily new-episode-notifications run for that night''s evening run. Service role only.';

-- Service role only: RLS on with no policy, and no table privileges.
alter table public.episode_evening_due enable row level security;
revoke all on public.episode_evening_due from public, anon, authenticated;

-- Same shape as run_new_episode_notifications() (20261001090000): the bearer
-- and base URL come from Vault, so no credential lands in the schema.
create or replace function public.run_new_episode_evening() returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  bearer   text;
  base_url text;
  -- The US date whose evening has just ended: the UTC day before this run.
  air_day  date := (now() at time zone 'utc')::date - 1;
begin
  delete from public.episode_evening_due where air_date < air_day;

  -- Nothing noted for that date: no call. This is also what keeps the job from
  -- reaching a function that does not know the evening run (see the header).
  if not exists (select 1 from public.episode_evening_due where air_date = air_day) then
    return;
  end if;

  select decrypted_secret into bearer
    from vault.decrypted_secrets where name = 'edge_webhook_bearer';
  select decrypted_secret into base_url
    from vault.decrypted_secrets where name = 'edge_webhook_base_url';

  if bearer is null or base_url is null then
    raise warning 'run_new_episode_evening: vault secrets missing; skipping this run';
    return;
  end if;

  perform net.http_post(
    url := base_url || '/functions/v1/new-episode-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || bearer
    ),
    body := '{"pass": "evening"}'::jsonb,
    -- Two TMDB calls per noted show. pg_net is async; this bounds the request,
    -- not the cron tick.
    timeout_milliseconds := 120000
  );
end;
$fn$;

revoke execute on function public.run_new_episode_evening() from public, anon, authenticated;

comment on function public.run_new_episode_evening() is
  'Calls the new-episode-notifications Edge Function for its evening run (HBO Max), only when episode_evening_due has a row for the UTC day before. Bearer and base URL come from Vault so no credential lands in the schema.';

do $do$
begin
  -- scripts/db-migration-test.sh has no cron schema (see
  -- 20260913230451_schedule_pg_stat_statements_reset.sql). Skip out loud there.
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped scheduling new-episode-evening';
    return;
  end if;

  perform cron.unschedule('new-episode-evening')
    where exists (select 1 from cron.job where jobname = 'new-episode-evening');

  perform cron.schedule(
    'new-episode-evening',
    '30 4 * * *',
    $cron$select public.run_new_episode_evening()$cron$
  );
end
$do$;
