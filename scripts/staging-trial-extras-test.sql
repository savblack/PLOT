-- Prove every Premium feature is on during an account's 14 days, and off
-- again after them, with nothing deleted (20261226100000_trial_unlocks_premium_extras.sql).
--
--   pnpm run staging:test -- trial-extras
--
-- C (free, no billing row) is moved inside its 14 days, then past them. A is
-- made Premium. B is a bystander for the "ask about someone else" check. An
-- anonymous caller is the last viewpoint. One transaction ending in rollback,
-- so Staging is unchanged whether this passes or dies. Failures raise, so the
-- runner exits non-zero.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if not exists (select 1 from public.free_type_rule) then
    raise exception 'FAIL  this test needs the free-type rule on Staging (free_type_rule has no row)';
  end if;
end $$;

delete from public.person_alerts where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.user_artwork where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.user_custom_lists where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.imported_lists where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.account_free_type where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.billing_customers where user_id in ('6afcff23-4194-4724-af1b-08328ff81f48', '467ce784-39eb-480e-8593-4632667fc9c3');
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('467ce784-39eb-480e-8593-4632667fc9c3', 'cus_trial_extras_test', 'sub_trial_extras_test', 'active', now() + interval '1 month', now());
-- C inside its 14 days: made today, and the rule started before that.
update auth.users set created_at = now() where id = '6afcff23-4194-4724-af1b-08328ff81f48';
update public.free_type_rule set starts_at = least(starts_at, now() - interval '1 day');

\echo ''
\echo '=== who can run the new functions ==='
do $$
begin
  if has_function_privilege('anon', 'public.premium_extras_on(uuid)', 'execute') then
    raise exception 'FAIL  anon can run premium_extras_on';
  end if;
  if not has_function_privilege('authenticated', 'public.premium_extras_on(uuid)', 'execute') then
    raise exception 'FAIL  signed-in accounts cannot run premium_extras_on (the policies need it)';
  end if;
  if has_function_privilege('anon', 'public.premium_extras_user_ids(uuid[])', 'execute')
     or has_function_privilege('authenticated', 'public.premium_extras_user_ids(uuid[])', 'execute') then
    raise exception 'FAIL  a client can run premium_extras_user_ids';
  end if;
  if not has_function_privilege('service_role', 'public.premium_extras_user_ids(uuid[])', 'execute') then
    raise exception 'FAIL  the service role cannot run premium_extras_user_ids';
  end if;
  raise notice 'PASS  premium_extras_on is for signed-in accounts; premium_extras_user_ids is server only';
end $$;

\echo ''
\echo '=== C, inside the 14 days ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare result jsonb;
begin
  if public.is_premium() then raise exception 'FAIL  test needs C to be free'; end if;
  if not public.premium_extras_on() then raise exception 'FAIL  C is inside its 14 days but premium_extras_on() is false'; end if;
  insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), 980000001, 'Trial follow');
  raise notice 'PASS  following a person works in the 14 days';
  insert into public.user_artwork (user_id, subject_type, tmdb_id, season_number, kind, file_path)
    values (auth.uid(), 'movie', 980000001, -1, 'poster', '/trial-extras-test.jpg');
  update public.user_artwork set file_path = '/trial-extras-test-2.jpg' where user_id = auth.uid() and tmdb_id = 980000001;
  if not found then raise exception 'FAIL  C could not change its artwork in the 14 days'; end if;
  raise notice 'PASS  custom artwork can be saved and changed in the 14 days';
  insert into public.user_custom_lists (user_id, name) select auth.uid(), 'Trial list ' || n from generate_series(1, 6) n;
  if not public.can_create_custom_list() then raise exception 'FAIL  can_create_custom_list() refused a seventh list in the 14 days'; end if;
  result := public.import_saved_list('{"kind":"custom","key":"trial-extras:7","name":"Imported seventh"}', '[]');
  if result ? 'not_imported' then raise exception 'FAIL  import_saved_list stopped at five in the 14 days (%)', result; end if;
  if (select count(*) from public.user_custom_lists where user_id = auth.uid()) <> 7 then
    raise exception 'FAIL  C should have seven lists';
  end if;
  raise notice 'PASS  lists past the free five, made or imported, in the 14 days';
end $$;
reset role;

\echo ''
\echo '=== asking about someone else ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select set_config('request.path', '/rest/v1/rpc/premium_extras_on', true);
do $$
begin
  if public.premium_extras_on('6afcff23-4194-4724-af1b-08328ff81f48') then
    raise exception 'FAIL  B learned over the API that C has Premium''s extras';
  end if;
  raise notice 'PASS  an account asking the API about another account gets false';
end $$;
select set_config('request.path', '', true);
reset role;

\echo ''
\echo '=== the alert sweeps (service role) ==='
-- As the server: the runner's own role, with service-role claims (auth.role()).
set local request.jwt.claims = '{"role":"service_role"}';
do $$
declare ids uuid[];
begin
  select array_agg(u) into ids from public.premium_extras_user_ids(array[
    '6afcff23-4194-4724-af1b-08328ff81f48', '467ce784-39eb-480e-8593-4632667fc9c3']::uuid[]) as u;
  if not ('6afcff23-4194-4724-af1b-08328ff81f48' = any(ids)) or not ('467ce784-39eb-480e-8593-4632667fc9c3' = any(ids)) then
    raise exception 'FAIL  the sweeps should reach both the trial account and the member (%)', ids;
  end if;
  if not public.premium_extras_on('6afcff23-4194-4724-af1b-08328ff81f48') then
    raise exception 'FAIL  the calendar feed (service role) would not serve C in its 14 days';
  end if;
  raise notice 'PASS  the sweeps and the calendar feed see the 14 days';
end $$;
reset role;

-- C's 14 days are over, with no pick and no Premium.
update auth.users set created_at = now() - interval '60 days' where id = '6afcff23-4194-4724-af1b-08328ff81f48';

\echo ''
\echo '=== C, after the 14 days ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare result jsonb;
begin
  if public.premium_extras_on() then raise exception 'FAIL  premium_extras_on() is still true after the 14 days'; end if;
  -- Nothing made in the 14 days is gone.
  if (select count(*) from public.person_alerts where user_id = auth.uid()) <> 1
     or (select count(*) from public.user_artwork where user_id = auth.uid()) <> 1
     or (select count(*) from public.user_custom_lists where user_id = auth.uid()) <> 7 then
    raise exception 'FAIL  something made in the 14 days was removed';
  end if;
  update public.user_custom_lists set name = 'Still editable' where user_id = auth.uid() and name = 'Trial list 6';
  if not found then raise exception 'FAIL  a list from the 14 days cannot be edited after them'; end if;
  raise notice 'PASS  follows, artwork and all seven lists stay, and the lists stay editable';
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), 980000002, 'Late follow');
    raise exception 'FAIL  a new follow was allowed after the 14 days';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_artwork (user_id, subject_type, tmdb_id, season_number, kind, file_path)
      values (auth.uid(), 'movie', 980000002, -1, 'poster', '/trial-extras-late.jpg');
    raise exception 'FAIL  new artwork was allowed after the 14 days';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_custom_lists (user_id, name) values (auth.uid(), 'Eighth');
    raise exception 'FAIL  an eighth list was allowed after the 14 days';
  exception
    when insufficient_privilege then null;
    when raise_exception then if sqlerrm <> 'custom_list_limit_reached' then raise; end if;
  end;
  if public.can_create_custom_list() then raise exception 'FAIL  can_create_custom_list() is true past five after the 14 days'; end if;
  result := public.import_saved_list('{"kind":"custom","key":"trial-extras:8","name":"Imported eighth"}', '[]');
  if result->>'not_imported' <> 'free_list_limit' then raise exception 'FAIL  import_saved_list made a list past five after the 14 days (%)', result; end if;
  raise notice 'PASS  new follows, artwork and lists past five are refused again';
  delete from public.user_artwork where user_id = auth.uid() and tmdb_id = 980000001;
  if not found then raise exception 'FAIL  a lapsed account cannot delete its own artwork'; end if;
  delete from public.person_alerts where user_id = auth.uid() and tmdb_person_id = 980000001;
  if not found then raise exception 'FAIL  a lapsed account cannot unfollow'; end if;
  raise notice 'PASS  a lapsed account can still remove its artwork and unfollow';
end $$;
reset role;

-- As the server: the runner's own role, with service-role claims (auth.role()).
set local request.jwt.claims = '{"role":"service_role"}';
do $$
begin
  if exists (select 1 from public.premium_extras_user_ids(array['6afcff23-4194-4724-af1b-08328ff81f48']::uuid[])) then
    raise exception 'FAIL  the sweeps still reach C after the 14 days';
  end if;
  if public.premium_extras_on('6afcff23-4194-4724-af1b-08328ff81f48') then
    raise exception 'FAIL  the calendar feed would still serve C after the 14 days';
  end if;
  if not public.premium_extras_on('467ce784-39eb-480e-8593-4632667fc9c3') then
    raise exception 'FAIL  the member lost Premium''s extras';
  end if;
  raise notice 'PASS  after the 14 days the sweeps and the calendar feed skip C, and a member is unaffected';
end $$;
reset role;

\echo ''
\echo '=== anonymous ==='
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  begin
    perform public.premium_extras_on();
    raise exception 'FAIL  anon ran premium_extras_on';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  anon cannot run premium_extras_on';
end $$;
reset role;

rollback;
