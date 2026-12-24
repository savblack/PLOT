-- Following a person, turning on a whole-season-ready alert, and muting a
-- film's streaming alert all fail. Every client insert into person_alerts,
-- season_ready_alerts or movie_streaming_alert_mutes raises 42P17 "infinite
-- recursion detected in policy for relation ...". Production had 0 rows in
-- person_alerts on 24 Dec 2026.
--
-- Cause: each table's insert policy enforces a per-account cap with a subquery
-- that reads the same table (20260928120000_premium_alerts.sql,
-- 20261004090000_streaming_arrival_alerts.sql). That worked until
-- 20261013120000_rls_initplan.sql rewrote the tables' select policies to
-- (select auth.uid()) = user_id: the cap subquery now pulls in a select policy
-- that itself has a subquery, on a table Postgres is already expanding
-- policies for, and Postgres refuses that as recursion.
--
-- Fix: each count moves into a security definer function. It runs as the
-- table owner, which RLS does not apply to, so the policy no longer reads its
-- own table. Each function counts only the caller's rows (auth.uid(), no
-- argument), returns a number and nothing else, and only signed-in accounts
-- can execute it. The functions are volatile, not stable, so a multi-row
-- insert sees the rows the same statement has already written: with a stable
-- count every row of one request saw the starting count, and one request of
-- any size got past the cap. Two concurrent requests near the cap can still
-- each add a row; the cap bounds cost, it is not exact.
--
-- Rules are unchanged: own row; Premium (is_premium()) for person and season
-- alerts; fewer than 500, or 2000 for streaming mutes, already. The policies
-- are dropped and recreated with the same names, role (authenticated) and
-- command (insert). The read and delete policies on all three tables are
-- untouched. Additive otherwise: three new functions, nothing dropped that
-- code names.

-- Policy changes take a brief exclusive lock on each table. Give up rather
-- than queue every reader behind a long-running query; the deploy rolls back.
set local lock_timeout = '5s';

create or replace function public.person_alert_count_for_current_user()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.person_alerts a
   where a.user_id = (select auth.uid());
$$;

comment on function public.person_alert_count_for_current_user() is
  'How many people the signed-in caller follows. For the person_alerts insert policy''s 500 cap; definer so the policy does not read its own table (42P17), volatile so a multi-row insert counts its own earlier rows.';

revoke all on function public.person_alert_count_for_current_user() from public, anon;
grant execute on function public.person_alert_count_for_current_user() to authenticated;

create or replace function public.season_ready_alert_count_for_current_user()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.season_ready_alerts a
   where a.user_id = (select auth.uid());
$$;

comment on function public.season_ready_alert_count_for_current_user() is
  'How many season-ready alerts the signed-in caller has. For the season_ready_alerts insert policy''s 500 cap; definer so the policy does not read its own table (42P17), volatile so a multi-row insert counts its own earlier rows.';

revoke all on function public.season_ready_alert_count_for_current_user() from public, anon;
grant execute on function public.season_ready_alert_count_for_current_user() to authenticated;

create or replace function public.streaming_alert_mute_count_for_current_user()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.movie_streaming_alert_mutes m
   where m.user_id = (select auth.uid());
$$;

comment on function public.streaming_alert_mute_count_for_current_user() is
  'How many films the signed-in caller has muted for streaming alerts. For the movie_streaming_alert_mutes insert policy''s 2000 cap; definer so the policy does not read its own table (42P17), volatile so a multi-row insert counts its own earlier rows.';

revoke all on function public.streaming_alert_mute_count_for_current_user() from public, anon;
grant execute on function public.streaming_alert_mute_count_for_current_user() to authenticated;

drop policy if exists "premium person alerts insertable" on public.person_alerts;
create policy "premium person alerts insertable" on public.person_alerts
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.is_premium()
    and public.person_alert_count_for_current_user() < 500
  );

drop policy if exists "premium season alerts insertable" on public.season_ready_alerts;
create policy "premium season alerts insertable" on public.season_ready_alerts
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.is_premium()
    and public.season_ready_alert_count_for_current_user() < 500
  );

drop policy if exists "own streaming mutes insertable" on public.movie_streaming_alert_mutes;
create policy "own streaming mutes insertable" on public.movie_streaming_alert_mutes
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.streaming_alert_mute_count_for_current_user() < 2000
  );
