-- Prove the insert policies on person_alerts, season_ready_alerts and
-- movie_streaming_alert_mutes work (20261224120000_alert_cap_no_policy_recursion.sql).
-- Before it, every client insert raised 42P17 "infinite recursion detected in
-- policy", and the first check below failed.
--
--   pnpm run staging:test -- alert-cap
--
-- A is made Premium here; C is a free account; B is a bystander whose rows
-- must not count towards anyone else's cap. An anonymous caller is the last
-- viewpoint. One transaction ending in rollback, so Staging is unchanged
-- whether this passes or dies. Failures raise, so the runner exits non-zero.
\set ON_ERROR_STOP on
begin;

delete from public.person_alerts
 where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');
delete from public.season_ready_alerts
 where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');
delete from public.movie_streaming_alert_mutes
 where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');
delete from public.billing_customers
 where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', '6afcff23-4194-4724-af1b-08328ff81f48');
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('467ce784-39eb-480e-8593-4632667fc9c3', 'cus_alert_cap_test', 'sub_alert_cap_test', 'active', now() + interval '1 month', now());
-- C is made by staging-test-fixtures.sql with created_at now(), so it is inside
-- its 14 days, when every Premium feature is on (20261226100000). Move it past
-- them so it is an ordinary free account here.
update auth.users set created_at = now() - interval '60 days' where id = '6afcff23-4194-4724-af1b-08328ff81f48';
-- And the rule's start too: the 14 days run from the later of the two
-- (on production the rule starts 1 Jan 2027, 20261226100000).
update public.free_type_rule set starts_at = now() - interval '60 days';

\echo ''
\echo '=== the policies no longer read their own table ==='
do $$
declare bad text;
begin
  select string_agg(tablename || '.' || policyname, ', ') into bad
    from pg_policies
   where schemaname = 'public'
     and ((tablename = 'person_alerts' and coalesce(with_check, '') ~* 'from\s+(public\.)?person_alerts')
       or (tablename = 'season_ready_alerts' and coalesce(with_check, '') ~* 'from\s+(public\.)?season_ready_alerts')
       or (tablename = 'movie_streaming_alert_mutes' and coalesce(with_check, '') ~* 'from\s+(public\.)?movie_streaming_alert_mutes'));
  if bad is not null then raise exception 'FAIL  a policy still reads its own table: %', bad; end if;
  if (select count(*) from pg_policies where schemaname = 'public'
        and policyname in ('premium person alerts insertable', 'premium season alerts insertable')
        and cmd = 'INSERT' and roles = '{authenticated}'
        and with_check ~ 'auth\.uid\(\)[^=]*= user_id'
        and with_check ilike '%premium_extras_on()%' and with_check ~ '< 500') <> 2
     or not exists (select 1 from pg_policies where schemaname = 'public'
        and policyname = 'own streaming mutes insertable'
        and cmd = 'INSERT' and roles = '{authenticated}'
        and with_check ~ 'auth\.uid\(\)[^=]*= user_id' and with_check ~ '< 2000') then
    raise exception 'FAIL  an insert policy lost its role, own-row check, Premium extras check or cap';
  end if;
  raise notice 'PASS  the three insert policies keep own-row, Premium and their caps without self-reference';
end $$;

\echo ''
\echo '=== who can run the count functions ==='
do $$
declare fn regprocedure;
begin
  foreach fn in array array['public.person_alert_count_for_current_user()'::regprocedure,
                            'public.season_ready_alert_count_for_current_user()'::regprocedure,
                            'public.streaming_alert_mute_count_for_current_user()'::regprocedure] loop
    if has_function_privilege('anon', fn, 'execute') then
      raise exception 'FAIL  anon can execute %', fn;
    end if;
    if not has_function_privilege('authenticated', fn, 'execute') then
      raise exception 'FAIL  authenticated cannot execute %', fn;
    end if;
    if exists (select 1 from pg_proc p where p.oid = fn
                  and (not p.prosecdef or p.provolatile <> 'v' or p.pronargs <> 0
                       or coalesce(p.proconfig, '{}') <> array['search_path=""'])) then
      raise exception 'FAIL  % is not a no-argument volatile security definer with an empty search_path', fn;
    end if;
  end loop;
  raise notice 'PASS  only signed-in accounts run the count functions: definer, no argument, search_path ''''';
end $$;

-- B's rows exist so the counts can be shown to ignore them.
insert into public.person_alerts (user_id, tmdb_person_id, name)
  select 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 900000000 + n, 'Alert cap bystander ' || n from generate_series(1, 3) n;
insert into public.season_ready_alerts (user_id, tmdb_id, title)
  select 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 900000000 + n, 'Alert cap bystander ' || n from generate_series(1, 3) n;
insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title)
  select 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 900000000 + n, 'Alert cap bystander ' || n from generate_series(1, 3) n;

\echo ''
\echo '=== A, Premium ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
begin
  if not public.is_premium() then raise exception 'FAIL  test needs A to be Premium'; end if;
  insert into public.person_alerts (user_id, tmdb_person_id, name)
    values (auth.uid(), 910000001, 'Alert cap test person');
  insert into public.season_ready_alerts (user_id, tmdb_id, title)
    values (auth.uid(), 910000001, 'Alert cap test show');
  raise notice 'PASS  a Premium account follows a person and turns on a season alert (no 42P17)';
  if public.person_alert_count_for_current_user() <> 1 or public.season_ready_alert_count_for_current_user() <> 1 then
    raise exception 'FAIL  A''s counts include someone else''s rows (% / %)',
      public.person_alert_count_for_current_user(), public.season_ready_alert_count_for_current_user();
  end if;
  raise notice 'PASS  the count functions see only the caller''s rows';
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name)
      values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 910000002, 'Planted on B');
    raise exception 'FAIL  A inserted a follow for B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.season_ready_alerts (user_id, tmdb_id, title)
      values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 910000002, 'Planted on B');
    raise exception 'FAIL  A inserted a season alert for B';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  A cannot add rows for another account';
end $$;
reset role;

-- Bring A to 499 of each (the 1 above plus 498), as the table owner.
insert into public.person_alerts (user_id, tmdb_person_id, name)
  select '467ce784-39eb-480e-8593-4632667fc9c3', 920000000 + n, 'Alert cap filler ' || n from generate_series(1, 498) n;
insert into public.season_ready_alerts (user_id, tmdb_id, title)
  select '467ce784-39eb-480e-8593-4632667fc9c3', 920000000 + n, 'Alert cap filler ' || n from generate_series(1, 498) n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
-- One request with many rows must not get past the cap: at 499, two rows in
-- one statement are refused as a whole.
do $$
begin
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name)
      values (auth.uid(), 930000600, 'Bulk 1'), (auth.uid(), 930000601, 'Bulk 2');
    raise exception 'FAIL  a two-row request took person follows past 500';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.season_ready_alerts (user_id, tmdb_id, title)
      values (auth.uid(), 930000600, 'Bulk 1'), (auth.uid(), 930000601, 'Bulk 2');
    raise exception 'FAIL  a two-row request took season alerts past 500';
  exception when insufficient_privilege then null;
  end;
  if public.person_alert_count_for_current_user() <> 499 or public.season_ready_alert_count_for_current_user() <> 499 then
    raise exception 'FAIL  a refused request left rows behind';
  end if;
  raise notice 'PASS  one request with many rows cannot pass the 500 cap';
end $$;
do $$
begin
  insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), 930000500, 'Number 500');
  insert into public.season_ready_alerts (user_id, tmdb_id, title) values (auth.uid(), 930000500, 'Number 500');
  raise notice 'PASS  the 500th row is allowed';
end $$;
do $$
begin
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), 930000501, 'Number 501');
    raise exception 'FAIL  a 501st follow was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.season_ready_alerts (user_id, tmdb_id, title) values (auth.uid(), 930000501, 'Number 501');
    raise exception 'FAIL  a 501st season alert was allowed';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  the 501st row is refused';
end $$;
reset role;

\echo ''
\echo '=== C, free ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
begin
  if public.premium_extras_on() then raise exception 'FAIL  test needs C to be free and past its 14 days'; end if;
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), 940000001, 'Free follow');
    raise exception 'FAIL  a free account followed a person';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.season_ready_alerts (user_id, tmdb_id, title) values (auth.uid(), 940000001, 'Free alert');
    raise exception 'FAIL  a free account turned on a season alert';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  a free account is refused (42501, which the app shows as Premium required)';
end $$;
reset role;

\echo ''
\echo '=== streaming mutes: free and Premium alike, cap 2000 ==='
insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title)
  select '6afcff23-4194-4724-af1b-08328ff81f48', 960000000 + n, 'Mute filler ' || n from generate_series(1, 1997) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
begin
  insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title) values (auth.uid(), 970000001, 'Mute 1998');
  raise notice 'PASS  a free account mutes a film (no 42P17)';
  if public.streaming_alert_mute_count_for_current_user() <> 1998 then
    raise exception 'FAIL  the mute count is wrong or includes someone else''s rows (%)',
      public.streaming_alert_mute_count_for_current_user();
  end if;
  begin
    insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title)
      values (auth.uid(), 970000002, 'Mute 1999'), (auth.uid(), 970000003, 'Mute 2000'), (auth.uid(), 970000004, 'Mute 2001');
    raise exception 'FAIL  a three-row request took mutes past 2000';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title)
      values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 970000005, 'Planted on B');
    raise exception 'FAIL  C inserted a mute for B';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
begin
  insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title)
    values (auth.uid(), 970000002, 'Mute 1999'), (auth.uid(), 970000003, 'Mute 2000');
  begin
    insert into public.movie_streaming_alert_mutes (user_id, tmdb_id, title) values (auth.uid(), 970000004, 'Mute 2001');
    raise exception 'FAIL  a 2001st mute was allowed';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  mutes stop at 2000, for one row or many, and only for your own account';
end $$;
reset role;

\echo ''
\echo '=== anonymous ==='
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  begin
    perform public.person_alert_count_for_current_user();
    raise exception 'FAIL  anon ran the person count function';
  exception when insufficient_privilege then null;
  end;
  -- Refused by table privileges (anon has no insert grant), before any policy.
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name)
      values ('467ce784-39eb-480e-8593-4632667fc9c3', 950000001, 'Anon follow');
    raise exception 'FAIL  anon inserted a follow';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  anon can neither count nor insert';
end $$;
reset role;

rollback;
