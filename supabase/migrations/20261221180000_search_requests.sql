-- Describe search: count typed requests per account, per day, on the server,
-- and keep what was typed.
--
-- Why: the typed request ("something tense under 2 hours") is becoming the
-- way in, with a free daily allowance (5 on iPhone, 3 on web; Savannah,
-- 21 Dec 2026). Until now the only allowance was one pick a day, remembered on
-- the device (plot.pickForMe.freePick.* in tonightPicker.js), so clearing site
-- data or picking up a second device reset it. Savannah also wants to read
-- what people ask for, as product feedback, and Premium keeps its history.
--
-- Additive: one new table and four new functions, plus one more statement on
-- the existing nightly cron-history-purge job (see the end of this file). The
-- client is packages/core/searchRequests.js, called from the web Search page
-- and the iPhone Home describe bar (packages/core/useDescribeSearch.js).
--
-- Rules. They hold against clearing site data or picking up another device,
-- which is what the device-only count could not do. They do not hold against
-- someone calling the API by hand: the request is read on the device, so
-- `p_understood` is the client's word. Reading it on the server is a separate
-- change; the flat ceiling below bounds what that can cost.
--   * Premium, or an account inside its 14 days of everything, is not limited.
--   * Everyone else: 5 understood requests a day from the iPhone app, 3 from
--     the web app. The two are counted apart, so the iPhone app really does
--     add searches for a web user.
--   * A request Plot could not understand is kept (it is the most useful kind
--     to read) but never uses the allowance.
--   * "A day" is the account's own calendar day (profiles.timezone), falling
--     back to UTC. Counting by UTC alone would hand a US evening its new
--     allowance at 4pm. The day never moves backwards, so changing timezone
--     cannot open a second allowance.
--   * With the 14-day rule switched off nobody is limited, as everywhere else
--     (free_trial_over, 20261216100000).
--   * Nobody, Premium included, may record more than 200 requests in 24 hours,
--     and what a request was read as is capped at 2 KB, so the table cannot be
--     filled from one account.
--   * Rows are written only by record_search_request(). A client may read its
--     own rows and nobody else's. The list of past searches on screen is a
--     Premium feature and is gated in the app; the rows are the person's own
--     data, and the data export (export-user-data) reads them under this
--     policy, so a Free account's export is complete too.
--   * What was typed is kept for 90 days. Three things hold that: the read
--     policy hides anything older, each recorded search deletes the caller's
--     own expired rows, and the nightly cron-history-purge job deletes the
--     rest (accounts that stopped searching). No new scheduled job.
--   * Deleting the account deletes its rows (the foreign key cascades).

set lock_timeout = '5s';

create table if not exists public.search_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  platform     text not null check (platform in ('ios', 'web')),
  -- The follow-ups of one conversation share a thread.
  thread_id    uuid not null default gen_random_uuid(),
  request_text text not null check (char_length(request_text) between 1 and 160),
  understood   boolean not null,
  -- What the request was read as (the picker's options), when it was understood.
  options      jsonb check (options is null or (jsonb_typeof(options) = 'object' and pg_column_size(options) <= 2048)),
  -- True when the phone's own model read it, false when the fixed rules did.
  used_model   boolean not null default false,
  -- The account's calendar day this request counts against.
  day          date not null,
  created_at   timestamptz not null default now()
);

create index if not exists search_requests_user_day_idx
  on public.search_requests (user_id, platform, day);
create index if not exists search_requests_user_created_idx
  on public.search_requests (user_id, created_at desc);

alter table public.search_requests enable row level security;
revoke all on public.search_requests from public, anon, authenticated;
grant select on public.search_requests to authenticated;

-- Own rows only, and nothing older than the 90 days Plot keeps.
drop policy if exists search_requests_select on public.search_requests;
create policy search_requests_select on public.search_requests
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and created_at > now() - interval '90 days'
  );

-- The free allowance per platform. One place, so the two functions agree.
create or replace function public.search_request_limit(p_platform text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_platform when 'ios' then 5 when 'web' then 3 end;
$$;

revoke all on function public.search_request_limit(text) from public, anon;
grant execute on function public.search_request_limit(text) to authenticated, service_role;

-- The calendar day a request from this account counts against: today by the
-- account's own timezone, never earlier than a day it has already used on
-- this platform. Internal: called only by the two functions below.
create or replace function public.search_request_day(p_user uuid, p_platform text)
returns date
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_zone text;
  v_day date;
  v_last date;
begin
  select p.timezone into v_zone from public.profiles p where p.id = p_user;
  begin
    v_day := (now() at time zone coalesce(v_zone, 'UTC'))::date;
  exception when others then
    -- Not a zone Postgres knows: count by UTC instead of failing the search.
    v_day := (now() at time zone 'UTC')::date;
  end;
  select max(s.day) into v_last
  from public.search_requests s
  where s.user_id = p_user and s.platform = p_platform;
  return greatest(v_day, coalesce(v_last, v_day));
end;
$$;

revoke all on function public.search_request_day(uuid, text) from public, anon, authenticated;

-- Where the caller stands today: { used, limit, unlimited }.
-- `limit` is null when unlimited.
create or replace function public.search_allowance(p_platform text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_day date;
  v_unlimited boolean;
  v_used integer;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if public.search_request_limit(p_platform) is null then
    raise exception 'unknown_platform' using errcode = '22023';
  end if;

  v_day := public.search_request_day(v_user, p_platform);
  v_unlimited := public.is_premium() or not public.free_trial_over(v_user);

  select count(*) into v_used
  from public.search_requests s
  where s.user_id = v_user and s.platform = p_platform and s.day = v_day and s.understood;

  return jsonb_build_object(
    'used', v_used,
    'limit', case when v_unlimited then null else public.search_request_limit(p_platform) end,
    'unlimited', v_unlimited
  );
end;
$$;

revoke all on function public.search_allowance(text) from public, anon;
grant execute on function public.search_allowance(text) to authenticated;

-- Record one typed request and say whether it may run:
--   { allowed, id, thread_id, used, limit, unlimited }
-- Refused (allowed false, nothing written) when the day's allowance is spent.
-- Two requests from one account are taken one at a time, and the count is
-- made here after the lock, so two tabs cannot both take the last one.
create or replace function public.record_search_request(
  p_platform   text,
  p_text       text,
  p_understood boolean,
  p_options    jsonb default null,
  p_used_model boolean default false,
  p_thread_id  uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_text text := regexp_replace(coalesce(p_text, ''), '^\s+|\s+$', '', 'g');
  v_options jsonb := case when p_understood then p_options end;
  v_day date;
  v_unlimited boolean;
  v_used integer;
  v_limit integer;
  v_recent integer;
  v_id uuid;
  v_thread uuid := coalesce(p_thread_id, gen_random_uuid());
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if public.search_request_limit(p_platform) is null then
    raise exception 'unknown_platform' using errcode = '22023';
  end if;
  if char_length(v_text) < 1 or char_length(v_text) > 160 or p_understood is null
     or not (v_options is null or (jsonb_typeof(v_options) = 'object' and pg_column_size(v_options) <= 2048)) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  -- A follow-up may only join one of the caller's own threads.
  if p_thread_id is not null and not exists (
    select 1 from public.search_requests s where s.thread_id = p_thread_id and s.user_id = v_user
  ) then
    raise exception 'unknown_thread' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('search_requests:' || v_user::text, 0));

  -- Kept for 90 days: the caller's own expired rows go now. One range on
  -- search_requests_user_created_idx, almost always empty.
  delete from public.search_requests s
  where s.user_id = v_user and s.created_at < now() - interval '90 days';

  -- The flat ceiling, for everyone: understood or not, either platform.
  select count(*) into v_recent
  from public.search_requests s
  where s.user_id = v_user and s.created_at > now() - interval '24 hours';
  if v_recent >= 200 then
    raise exception 'search_rate_limited' using errcode = '53400';
  end if;

  v_day := public.search_request_day(v_user, p_platform);
  v_unlimited := public.is_premium() or not public.free_trial_over(v_user);
  v_limit := case when v_unlimited then null else public.search_request_limit(p_platform) end;

  select count(*) into v_used
  from public.search_requests s
  where s.user_id = v_user and s.platform = p_platform and s.day = v_day and s.understood;

  if p_understood and v_limit is not null and v_used >= v_limit then
    return jsonb_build_object('allowed', false, 'id', null, 'thread_id', p_thread_id,
                              'used', v_used, 'limit', v_limit, 'unlimited', false);
  end if;

  insert into public.search_requests (user_id, platform, thread_id, request_text, understood, options, used_model, day)
  values (v_user, p_platform, v_thread, v_text, p_understood, v_options, coalesce(p_used_model, false), v_day)
  returning id into v_id;

  return jsonb_build_object(
    'allowed', true,
    'id', v_id,
    'thread_id', v_thread,
    'used', v_used + case when p_understood then 1 else 0 end,
    'limit', v_limit,
    'unlimited', v_unlimited
  );
end;
$$;

revoke all on function public.record_search_request(text, text, boolean, jsonb, boolean, uuid) from public, anon;
grant execute on function public.record_search_request(text, text, boolean, jsonb, boolean, uuid) to authenticated;

-- The 90 days for accounts that stopped searching. No new job: the existing
-- nightly cron-history-purge (03:53 UTC, 20261110120000) gets one more
-- statement. alter_job changes only the command, so a job that is switched
-- off stays off and its schedule is untouched. The table is small (at most
-- 200 rows an account a day, 90 days), so one pass a night is cheap.
do $do$
begin
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped the search_requests purge';
    return;
  end if;
  perform cron.alter_job(
    job_id := j.jobid,
    command := $cron$delete from cron.job_run_details where end_time < now() - interval '7 days'; delete from public.search_requests where created_at < now() - interval '90 days'$cron$
  )
  from cron.job j
  where j.jobname = 'cron-history-purge';
end
$do$;
