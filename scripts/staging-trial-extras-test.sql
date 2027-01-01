-- Prove every Premium feature is on during an account's 14 days, and off
-- again after them, with nothing deleted (20261230090000_trial_unlocks_premium_extras.sql).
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

-- TMDB ids are never invented (AGENTS.md): every id below is one Staging
-- already holds from an earlier TMDB response. Two films from history for the
-- artwork rows. For follows, two people from Staging's own follows or feed;
-- when Staging has fewer than two, film ids from history fill the gap (so a
-- Staging where the only follow is one person still has two). The follow policy
-- never reads the id (it checks the owner, the plan and the count), and the
-- rows are rolled back, so no one is ever shown a title or person for them.
create temporary table trial_ids (kind text, n integer, id integer);
insert into trial_ids
  select 'movie', row_number() over (order by tmdb_id), tmdb_id
    from (select distinct tmdb_id from public.history where media_type = 'movie' order by tmdb_id limit 2) m;
insert into trial_ids
  select 'person', row_number() over (order by id), id
    from (
      select id from (
        select tmdb_person_id as id from public.person_alerts
        union select tmdb_person_id from public.people_feed
        union select person_tmdb_id from public.notifications where person_tmdb_id is not null
      ) p order by id limit 2
    ) q;
insert into trial_ids
  select 'person', have.n + row_number() over (order by m.id), m.id
    from (select count(*) as n from trial_ids where kind = 'person') have,
         lateral (
           select id from trial_ids
            where kind = 'movie' and id not in (select id from trial_ids where kind = 'person')
            order by id limit greatest(0, 2 - have.n)
         ) m;
do $$
begin
  if (select count(*) from trial_ids where kind = 'movie') <> 2 or (select count(*) from trial_ids where kind = 'person') <> 2 then
    raise exception 'FAIL  this test needs two films in Staging history to reuse their TMDB ids';
  end if;
end $$;
grant select on trial_ids to authenticated, anon;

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
-- The rule started a day ago (on production it is 1 Jan 2027, 20261230090000).
update public.free_type_rule set starts_at = now() - interval '1 day';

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
  m1 integer := (select id from trial_ids where kind = 'movie' and n = 1);
  p1 integer := (select id from trial_ids where kind = 'person' and n = 1);
begin
  if public.is_premium() then raise exception 'FAIL  test needs C to be free'; end if;
  if not public.premium_extras_on() then raise exception 'FAIL  C is inside its 14 days but premium_extras_on() is false'; end if;
  insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), p1, 'Trial follow');
  raise notice 'PASS  following a person works in the 14 days';
  insert into public.user_artwork (user_id, subject_type, tmdb_id, season_number, kind, file_path)
    values (auth.uid(), 'movie', m1, -1, 'poster', '/trial-extras-test.jpg');
  update public.user_artwork set file_path = '/trial-extras-test-2.jpg' where user_id = auth.uid() and tmdb_id = m1;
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
\echo '=== the 1000-list ceiling, inside the 14 days ==='
-- As the table owner: bring C to 999 lists (7 above plus 992).
reset role;
set local request.jwt.claims = '{"role":"service_role"}';
insert into public.user_custom_lists (user_id, name)
  select '6afcff23-4194-4724-af1b-08328ff81f48', 'Ceiling filler ' || n from generate_series(1, 992) n;
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
begin
  insert into public.user_custom_lists (user_id, name) values (auth.uid(), 'List 1000');
  begin
    insert into public.user_custom_lists (user_id, name) values (auth.uid(), 'List 1001');
    raise exception 'FAIL  a 1001st list was allowed';
  exception when raise_exception then
    if sqlerrm <> 'custom_list_ceiling_reached' then raise; end if;
  end;
  raise notice 'PASS  the 1000th list is allowed and the 1001st is refused (custom_list_ceiling_reached)';
end $$;
reset role;
delete from public.user_custom_lists
 where user_id = '6afcff23-4194-4724-af1b-08328ff81f48' and (name like 'Ceiling filler %' or name = 'List 1000');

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
update public.free_type_rule set starts_at = now() - interval '60 days';

\echo ''
\echo '=== C, after the 14 days ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare result jsonb;
  m1 integer := (select id from trial_ids where kind = 'movie' and n = 1);
  m2 integer := (select id from trial_ids where kind = 'movie' and n = 2);
  p1 integer := (select id from trial_ids where kind = 'person' and n = 1);
  p2 integer := (select id from trial_ids where kind = 'person' and n = 2);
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
    insert into public.person_alerts (user_id, tmdb_person_id, name) values (auth.uid(), p2, 'Late follow');
    raise exception 'FAIL  a new follow was allowed after the 14 days';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_artwork (user_id, subject_type, tmdb_id, season_number, kind, file_path)
      values (auth.uid(), 'movie', m2, -1, 'poster', '/trial-extras-late.jpg');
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
  delete from public.user_artwork where user_id = auth.uid() and tmdb_id = m1;
  if not found then raise exception 'FAIL  a lapsed account cannot delete its own artwork'; end if;
  delete from public.person_alerts where user_id = auth.uid() and tmdb_person_id = p1;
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
\echo '=== the window: greatest(signup, rule start) for 14 days, on each day that matters ==='
-- "Today" is fixed, so the rule's start is moved around it instead. C is an
-- account made long before the window (every existing account), no pick, no
-- Premium. Its follows and lists from above were removed, so only the window
-- is being judged.
reset role;
delete from public.person_alerts where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
delete from public.user_custom_lists where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
create temporary table window_case (label text, rule_start timestamptz, created timestamptz,
  extras boolean, started boolean, ended boolean, books boolean, screen boolean, free_type text);
grant select on window_case to authenticated;
insert into window_case values
  -- Six days before 1 Jan: media as now (every media), Premium extras locked.
  ('before 1 Jan', now() + interval '6 days', now() - interval '200 days', false, false, false, true, true, null),
  -- An hour into 1 Jan.
  ('on 1 Jan', now() - interval '1 hour', now() - interval '200 days', true, true, false, true, true, null),
  -- An hour before the end of 14 Jan.
  ('on 14 Jan', now() - interval '14 days' + interval '1 hour', now() - interval '200 days', true, true, false, true, true, null),
  -- An hour into 15 Jan: no pick keeps Movies and TV (PR #2052), the rest read-only.
  ('on 15 Jan', now() - interval '14 days' - interval '1 hour', now() - interval '200 days', false, true, true, false, true, 'screen'),
  -- Signed up on 3 Jan: their 14 days run from signing up, 3 to 17 Jan.
  -- Seen on 10 Jan (seven days after signup, nine after the window opened).
  ('sign-up on 3 Jan, seen on 10 Jan', now() - interval '9 days', now() - interval '7 days', true, true, false, true, true, null),
  -- The same sign-up seen on 16 Jan: 13 days in, still inside, though an old account is over.
  ('sign-up on 3 Jan, seen on 16 Jan', now() - interval '15 days', now() - interval '13 days', true, true, false, true, true, null),
  -- And on 18 Jan, a day past its 14.
  ('sign-up on 3 Jan, seen on 18 Jan', now() - interval '17 days', now() - interval '15 days', false, true, true, false, true, 'screen');

do $$
declare c record; plan jsonb; ok boolean;
begin
  for c in select * from window_case loop
    update public.free_type_rule set starts_at = c.rule_start;
    update auth.users set created_at = c.created where id = '6afcff23-4194-4724-af1b-08328ff81f48';
    perform set_config('request.jwt.claims', '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}', true);
    set local role authenticated;
    plan := public.my_free_plan();
    if public.premium_extras_on() is distinct from c.extras then
      raise exception 'FAIL  %: premium_extras_on() should be %', c.label, c.extras;
    end if;
    if (plan->>'trial_started')::boolean is distinct from c.started or (plan->>'trial_ended')::boolean is distinct from c.ended then
      raise exception 'FAIL  %: my_free_plan says started %, ended % (expected %, %)', c.label, plan->>'trial_started', plan->>'trial_ended', c.started, c.ended;
    end if;
    if (plan->>'trial_ends_at')::timestamptz <> greatest(c.created, c.rule_start) + interval '14 days'
       or (plan->>'trial_starts_at')::timestamptz <> greatest(c.created, c.rule_start) then
      raise exception 'FAIL  %: the window is not greatest(signup, start) for 14 days (%)', c.label, plan;
    end if;
    if (plan->>'free_type') is distinct from c.free_type then
      raise exception 'FAIL  %: free_type % (expected %)', c.label, plan->>'free_type', c.free_type;
    end if;
    -- The person's own question to the plan uses the caller; ask as owner for tracking.
    reset role;
    if public.can_user_track_type('6afcff23-4194-4724-af1b-08328ff81f48', 'books') is distinct from c.books
       or public.can_user_track_type('6afcff23-4194-4724-af1b-08328ff81f48', 'screen') is distinct from c.screen then
      raise exception 'FAIL  %: books %, screen % (expected %, %)', c.label,
        public.can_user_track_type('6afcff23-4194-4724-af1b-08328ff81f48', 'books'),
        public.can_user_track_type('6afcff23-4194-4724-af1b-08328ff81f48', 'screen'), c.books, c.screen;
    end if;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    select exists (select 1 from public.premium_extras_user_ids(array['6afcff23-4194-4724-af1b-08328ff81f48']::uuid[])) into ok;
    if ok is distinct from c.extras then
      raise exception 'FAIL  %: the alert sweeps and calendar feed disagree with the apps', c.label;
    end if;
    raise notice 'PASS  %: extras %, every media %, Movies and TV %, the sweeps agree', c.label, c.extras, c.books, c.screen;
  end loop;
end $$;

-- Before 1 Jan nobody can pick yet: the question waits for 15 Jan.
update public.free_type_rule set starts_at = now() + interval '6 days';
update auth.users set created_at = now() - interval '200 days' where id = '6afcff23-4194-4724-af1b-08328ff81f48';
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
begin
  begin
    perform public.choose_free_type('books');
    raise exception 'FAIL  a pick was accepted before the window';
  exception when others then
    if sqlerrm <> 'free_type_too_early' then raise; end if;
  end;
  begin
    insert into public.person_alerts (user_id, tmdb_person_id, name)
      values (auth.uid(), (select id from trial_ids where kind = 'person' and n = 1), 'Too early');
    raise exception 'FAIL  a free account followed someone before the window';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  before 1 Jan: no pick yet, and following is still Premium only';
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
