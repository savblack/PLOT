-- Wake the database far less often for imports and push alerts.
--
-- Production is on the Free plan's smallest server. Three jobs polled all day:
--
--   plot-import-worker   every 5 minutes    288 runs a day
--   send-push            every 15 minutes    96 runs a day
--   push-receipts        every 15 minutes    96 runs a day
--
-- Each run is a new database session, and since 20261110130000 each one
-- already asks "is there any work?" before it calls an edge function. So an
-- idle run was cheap, but there were 480 of them a day, and the send-push
-- question was too loose: one phone with alerts switched on made it answer
-- yes every time, so all 96 runs called the function, which then read five
-- tables to find nothing to send.
--
-- After this migration:
--
--   plot-import-worker   every 30 minutes    48 runs a day (a safety net)
--   send-push            hourly, at :25      24 runs a day
--   push-receipts        every 6 hours        4 runs a day
--
-- and none of them calls an edge function unless there is real work.
--
-- 1. Imports start themselves. A trigger on import_jobs calls import-worker
--    the moment a job is queued, and again each time a job leaves "running"
--    while something is still waiting (the next slice of a large import, or
--    the next job in the queue). That is what the 5-minute tick used to do, so
--    an import with the app closed now moves from slice to slice at once
--    instead of waiting up to 5 minutes between them.
--
--    The tick stays, every 30 minutes, for what a trigger cannot do: a retry
--    whose wait has run out (retry_wait, 30 seconds to 15 minutes), a worker
--    that died and left its lease to expire, and a kick that was lost. Worst
--    case for a person: an import that hit an error resumes up to 30 minutes
--    later than it does today. An open app still nudges every 4 seconds.
--
--    A run of the worker that ends "queued" exactly where it was claimed (same
--    phase, progress and checkpoint) is not kicked again. Only the tick
--    retakes it. That is a books import told to slow down by Open Library
--    (import-worker pauses without progress), which must not call the worker
--    in a tight loop. The worker saves its progress as it goes
--    (progress_import_job), so "where it was claimed" is remembered on the row
--    in a new column, claim_mark, set by a trigger at each claim.
--
-- 2. send-push asks a precise question (push_send_waiting): is there a push
--    alert from the last two days, for someone with alerts on and a live
--    device, not muted, not inside their quiet hours, that has not been sent?
--    It mirrors send-push/index.ts and _shared/pushDelivery.js and is never
--    stricter than they are: where it cannot be sure (a time zone Postgres
--    may read differently) it answers yes and lets the function decide.
--
--    Push alerts are only created by three daily jobs (12:00, 21:45 and 22:15
--    UTC), and held ones are released at 7 AM in the person's own time zone,
--    which falls on the hour for nearly everyone. Hourly at :25 sends them 10
--    to 40 minutes after they are created (today: up to 15), and morning
--    alerts at 7:25 instead of 7:00.
--
-- 3. push-receipts asks Expo whether a sent push arrived, and switches off
--    dead devices. Nobody sees it. Expo keeps a receipt for 24 hours, so four
--    runs a day still gives every push three chances. The check also waits
--    for the 15 minutes Expo needs, as the function itself does.
--
-- redefines: run_push_job (adds the push_send_waiting check and the 15-minute receipt delay; body otherwise identical to 20261110130000)

-- Wait at most 10 seconds for a table lock, then fail and change nothing,
-- rather than queue every write to a busy table behind this migration.
set local lock_timeout = '10s';

-- ── 1. Imports ──────────────────────────────────────────────────────────────

-- Where a job stood when it was last claimed. Null on jobs claimed before
-- this migration, which are kicked as if they had moved.
alter table public.import_jobs add column if not exists claim_mark text;

create or replace function public.import_job_mark(p_phase text, p_progress_done integer, p_checkpoint jsonb)
returns text
language sql
immutable
set search_path to 'public'
as $function$
  select md5(p_phase || ':' || p_progress_done || ':' || p_checkpoint::text);
$function$;

revoke all on function public.import_job_mark(text, integer, jsonb) from public, anon, authenticated;

-- claim_import_job sets status to 'running' and nothing else does, so this
-- records the claim without redefining that function.
create or replace function public.mark_import_job_claim()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  new.claim_mark := public.import_job_mark(new.phase, new.progress_done, new.checkpoint);
  return new;
end;
$function$;

revoke all on function public.mark_import_job_claim() from public, anon, authenticated;

create or replace trigger import_jobs_mark_claim
  before update of status on public.import_jobs
  for each row
  when (new.status = 'running')
  execute function public.mark_import_job_claim();

create or replace function public.kick_import_worker()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  bearer text;
  base_url text;
begin
  -- A run that ended where it was claimed waits for the tick (see the header).
  if tg_op = 'UPDATE' and new.status = 'queued' and old.status = 'running'
     and new.claim_mark = public.import_job_mark(new.phase, new.progress_done, new.checkpoint) then
    return null;
  end if;
  -- Is a job claimable right now? Same test as run_import_worker_tick, minus
  -- accounts whose other job still holds a live lease (claim_import_job skips
  -- those, so calling the worker for them would find nothing).
  if not exists (
    select 1 from public.import_jobs j
     where ((j.status in ('queued','retry_wait') and j.available_at <= now())
         or (j.status = 'running' and j.lease_until < now()))
       and not exists (
         select 1 from public.import_jobs r
          where r.user_id = j.user_id and r.status = 'running' and r.lease_until >= now())
  ) then
    return null;
  end if;
  select decrypted_secret into bearer from vault.decrypted_secrets where name = 'edge_webhook_bearer';
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'edge_webhook_base_url';
  if bearer is null or base_url is null then
    raise warning 'kick_import_worker: vault secrets missing; the tick will take the job';
    return null;
  end if;
  perform net.http_post(
    url := base_url || '/functions/v1/import-worker',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || bearer),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  );
  return null;
exception when others then
  -- Queueing or finishing an import must never fail because the kick did.
  raise warning 'kick_import_worker: % (the tick will take the job)', sqlerrm;
  return null;
end;
$function$;

revoke all on function public.kick_import_worker() from public, anon, authenticated;

comment on function public.kick_import_worker() is
  'Calls the import-worker edge function when an import job is queued or leaves "running" while a job is claimable. The 30-minute plot-import-worker tick covers retries and expired leases.';

-- create or replace, not drop and create: a drop takes the table's strongest
-- lock even when there is nothing to drop, and this runs on a live database.
create or replace trigger import_jobs_kick_worker
  after insert or update of status on public.import_jobs
  for each row
  when (new.status <> 'running')
  execute function public.kick_import_worker();

-- ── 2 and 3. Push ───────────────────────────────────────────────────────────

-- The person's local hour, or null when Postgres might read the zone
-- differently from the edge function. Only Area/Location names under the
-- usual areas are trusted: Postgres also accepts abbreviations, POSIX offsets
-- and its own "posix/..." copies ("PST", "UTC+5", "posix/Asia/Tokyo") that
-- JavaScript rejects and then treats as Eastern. No zone means Eastern, as in
-- _shared/pushDelivery.js (DEFAULT_TIME_ZONE).
create or replace function public.push_local_hour(p_zone text)
returns integer
language plpgsql
stable
set search_path to 'public'
as $function$
begin
  if p_zone is null or p_zone = '' then
    return extract(hour from now() at time zone 'America/New_York')::integer;
  end if;
  if p_zone !~ '^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)/[A-Za-z0-9_/+-]+$' then
    return null;
  end if;
  return extract(hour from now() at time zone p_zone)::integer;
exception when others then
  return null;
end;
$function$;

revoke all on function public.push_local_hour(text) from public, anon, authenticated;

-- True when send-push would have something to send right now. It starts from
-- the few people with a live device and reads their last two days of alerts
-- through notifications_user_created_idx (user_id, created_at), so it needs no
-- index of its own. Keep in step
-- with supabase/functions/_shared/pushDelivery.js (PUSH_TYPES,
-- PUSH_LOOK_BACK_DAYS, PUSH_MAX_ATTEMPTS, pushBlocked, quiet hours 23 to 7)
-- and the mutes read in send-push/index.ts. It may answer yes when the
-- function then sends nothing; it must never answer no when the function
-- would send. apps/web/tests/unit/pushSendWaiting.test.js checks the numbers.
create or replace function public.push_send_waiting()
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select exists (
    select 1
      from public.notifications n
      join public.notification_preferences p on p.user_id = n.user_id
      join public.push_tokens t on t.user_id = n.user_id and t.disabled_at is null
      left join public.profiles pr on pr.id = n.user_id
      left join public.push_deliveries d on d.notification_id = n.id and d.token = t.token
     where n.type in ('new_episode', 'movie_release', 'streaming_arrival')
       and n.created_at >= now() - interval '2 days'
       and p.push_enabled
       and p.push_enabled_at is not null
       and n.created_at >= p.push_enabled_at
       and (n.type <> 'streaming_arrival' or p.streaming_alerts)
       and (n.type <> 'new_episode' or p.episode_push is distinct from false)
       and not (n.type = 'new_episode' and exists (
         select 1 from public.episode_alert_mutes m
          where m.user_id = n.user_id and m.tmdb_id = n.tmdb_id))
       and not (n.type = 'streaming_arrival' and exists (
         select 1 from public.movie_streaming_alert_mutes m
          where m.user_id = n.user_id and m.tmdb_id = n.tmdb_id))
       -- Quiet hours, 11 PM to 7 AM local. An unreadable zone counts as awake.
       and coalesce(public.push_local_hour(pr.timezone) between 7 and 22, true)
       -- Not sent yet, or a failed or abandoned try with attempts left.
       and (d.notification_id is null
            or (d.status in ('pending', 'failed') and d.attempts < 3))
  );
$function$;

revoke all on function public.push_send_waiting() from public, anon, authenticated;

comment on function public.push_send_waiting() is
  'True when send-push has a push alert to send now. Read by run_push_job so an idle hour makes no edge function call. Mirrors _shared/pushDelivery.js; never stricter than it.';

create or replace function public.run_push_job(p_name text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  bearer text;
  base_url text;
begin
  if p_name not in ('send-push', 'push-receipts') then
    raise exception 'invalid_push_job';
  end if;
  -- Nothing to send or check: skip the edge function round trip.
  if p_name = 'send-push' and not exists (
    select 1 from public.push_tokens t
      join public.notification_preferences p on p.user_id = t.user_id
     where t.disabled_at is null and p.push_enabled
  ) then
    return;
  end if;
  -- Devices exist, but is there an alert waiting for one of them?
  if p_name = 'send-push' and not public.push_send_waiting() then
    return;
  end if;
  if p_name = 'push-receipts' and not exists (
    select 1 from public.push_deliveries
     where status = 'sent' and receipted_at is null and provider_ref is not null
       and sent_at >= now() - interval '24 hours'
       -- Expo has no receipt for the first 15 minutes (RECEIPT_DELAY_MS).
       and sent_at <= now() - interval '15 minutes'
  ) then
    return;
  end if;
  select decrypted_secret into bearer from vault.decrypted_secrets where name = 'edge_webhook_bearer';
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'edge_webhook_base_url';
  if bearer is null or base_url is null then
    raise warning 'run_push_job: vault secrets missing; skipping';
    return;
  end if;
  perform net.http_post(
    url := base_url || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || bearer),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
end;
$function$;

-- ── Schedules ───────────────────────────────────────────────────────────────
-- Schedule only. cron.alter_job leaves each job's command and active flag
-- untouched, and a job that does not exist is skipped rather than created
-- (the pattern of 20261107120000). :11 and :41, :25 and :55 keep clear of the
-- daily jobs at 12:00, 21:00, 21:45 and 22:15.

do $do$
declare
  wanted constant jsonb := jsonb_build_object(
    'plot-import-worker', '11,41 * * * *',
    'send-push',          '25 * * * *',
    'push-receipts',      '55 */6 * * *'
  );
  job record;
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped the slower polling schedules';
    return;
  end if;

  for job in
    select jobid, jobname from cron.job where wanted ? jobname
  loop
    perform cron.alter_job(job_id := job.jobid, schedule := wanted ->> job.jobname);
    raise notice 'pg_cron job % now runs at %', job.jobname, wanted ->> job.jobname;
  end loop;
end
$do$;

set local lock_timeout to default;
