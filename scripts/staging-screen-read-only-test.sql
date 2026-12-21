-- Prove "movies and TV are read-only for an account that keeps another type"
-- (20261207100000), and above all that nothing changes for anyone else.
--
--   pnpm run staging:test -- screen-read-only
--
-- Viewpoints: A (keeps Games, then goes Premium), B (never chooses), C (keeps
-- Screen), the service role working for an account, and a migration or
-- restore with no caller at all. The title is one Staging
-- already holds in somebody's history: no TMDB id is written here.
-- Everything is in one transaction ending in rollback.
\set ON_ERROR_STOP on
begin;

-- Judged by picks in everything below until the last section, which turns the
-- 14 days on. Whatever Staging holds, this transaction starts with the rule off.
delete from public.free_type_rule;
delete from public.account_free_type
  where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');
delete from public.billing_customers
  where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');

-- One real history row to copy from, and room for the copies.
create temporary table screen_fixture as select h.* from public.history h limit 1;
grant select on screen_fixture to authenticated;
do $$ begin
  if not exists (select 1 from screen_fixture) then
    raise exception 'Staging needs an existing watched title for this proof';
  end if;
end $$;
delete from public.history h using screen_fixture f
  where h.tmdb_id = f.tmdb_id and h.media_type = f.media_type
    and h.user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '6afcff23-4194-4724-af1b-08328ff81f48');

-- Add the fixture title to an account's history, as whoever the JWT says.
create function pg_temp.add_watched(p_owner uuid) returns void language plpgsql as $$
declare v_cols text; v_vals text;
begin
  -- Every column but the row's own id, with the owner swapped.
  select string_agg(quote_ident(column_name), ', '),
         string_agg(case when column_name = 'user_id' then quote_literal(p_owner) || '::uuid' else quote_ident(column_name) end, ', ')
    into v_cols, v_vals
  from information_schema.columns
  where table_schema = 'public' and table_name = 'history' and column_name <> 'id' and is_generated = 'NEVER';
  execute format('insert into public.history (%s) select %s from screen_fixture', v_cols, v_vals);
end $$;

\echo ''
\echo '=== the triggers are in place on all ten tables ==='
select case when count(*) = 20 then 'PASS' else 'FAIL' end
  || '  ' || count(*) || ' of 20 screen_read_only triggers exist'
from pg_trigger
where tgname in ('screen_read_only_insert', 'screen_read_only_update') and not tgisinternal;
select case when not has_function_privilege('authenticated', 'public.enforce_screen_tracking()', 'execute')
                  and not has_function_privilege('anon', 'public.enforce_screen_tracking()', 'execute')
            then 'PASS' else 'FAIL' end || '  the trigger function cannot be called directly';

\echo ''
\echo '=== B never chose: movies and TV work as before ==='
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  update public.history set note = 'screen read-only test' where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and note is distinct from 'screen read-only test';
  raise notice 'PASS  B adds a watched title and changes history';
end $$;

\echo ''
\echo '=== C keeps Screen: movies and TV work as before ==='
insert into public.account_free_type (user_id, free_type) values ('6afcff23-4194-4724-af1b-08328ff81f48', 'screen');
select set_config('request.jwt.claims', '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('6afcff23-4194-4724-af1b-08328ff81f48');
  update public.history set note = 'screen read-only test' where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
  raise notice 'PASS  C adds a watched title and changes history';
end $$;

\echo ''
\echo '=== A watches something, then keeps Games ==='
select set_config('request.jwt.claims', '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('467ce784-39eb-480e-8593-4632667fc9c3');
  raise notice 'PASS  before choosing, A adds a watched title';
end $$;
insert into public.account_free_type (user_id, free_type) values ('467ce784-39eb-480e-8593-4632667fc9c3', 'games');

set local role authenticated;
do $$
declare v_count integer;
begin
  select count(*) into v_count from public.history h, screen_fixture f
    where h.user_id = auth.uid() and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
  if v_count = 1 then raise notice 'PASS  A still reads what they watched';
  else raise notice 'FAIL  A reads % rows', v_count; end if;

  begin
    update public.history set note = 'changed' where user_id = auth.uid();
    raise notice 'FAIL  A changed history';
  exception when insufficient_privilege then
    if sqlerrm = 'screen_read_only' then raise notice 'PASS  A cannot change history (screen_read_only)';
    else raise notice 'FAIL  refused for another reason: %', sqlerrm; end if;
  end;
  begin
    update public.watching_progress set user_id = user_id where user_id = auth.uid();
    raise notice 'FAIL  A changed episode progress';
  exception when insufficient_privilege then
    raise notice 'PASS  A cannot change episode progress';
  end;
end $$;
reset role;

do $$
begin
  delete from public.history h using screen_fixture f
    where h.user_id = '467ce784-39eb-480e-8593-4632667fc9c3' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
  begin
    perform pg_temp.add_watched('467ce784-39eb-480e-8593-4632667fc9c3');
    raise notice 'FAIL  A added a watched title';
  exception when insufficient_privilege then
    raise notice 'PASS  A can remove a watched title but cannot add one';
  end;
  begin
    insert into public.user_favourites select (jsonb_populate_record(null::public.user_favourites,
      jsonb_build_object('user_id', '467ce784-39eb-480e-8593-4632667fc9c3', 'tmdb_id', f.tmdb_id, 'media_type', f.media_type, 'title', 'x'))).* from screen_fixture f;
    raise notice 'FAIL  A added a favourite';
  exception when insufficient_privilege then
    raise notice 'PASS  the same holds on another of the ten tables';
  end;
end $$;

\echo ''
\echo '=== C moves to Anime: movies and TV become read-only, like for any other pick ==='
update public.account_free_type set free_type = 'anime' where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
select set_config('request.jwt.claims', '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}', true) \gset
do $$
begin
  begin
    perform pg_temp.add_watched('6afcff23-4194-4724-af1b-08328ff81f48');
    raise notice 'FAIL  C added a watched title while keeping Anime';
  exception when insufficient_privilege then
    if sqlerrm = 'screen_read_only' then raise notice 'PASS  an account that keeps Anime cannot add movies or TV (screen_read_only)';
    else raise notice 'FAIL  refused for another reason: %', sqlerrm; end if;
  end;
end $$;
update public.account_free_type set free_type = 'screen' where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';

\echo ''
\echo '=== the service role, working for an account ==='
select set_config('request.jwt.claims', '{"role":"service_role"}', true) \gset
do $$
begin
  begin
    perform pg_temp.add_watched('467ce784-39eb-480e-8593-4632667fc9c3');
    raise notice 'FAIL  an import added a watched title to A''s history';
  exception when insufficient_privilege then
    raise notice 'PASS  an import cannot add to A''s history either';
  end;
  delete from public.history h using screen_fixture f
    where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  an import still adds to B''s history';
  update public.history set note = note where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
  update public.list_items set tmdb_id = tmdb_id where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
  raise notice 'PASS  a job that tidies existing rows is not blocked, even for A';
end $$;

\echo ''
\echo '=== a row added for somebody else (a shared list) ==='
-- B can track movies and TV; A (the owner here) cannot. And the other way round.
create temporary table screen_lists as
  select 'a'::text as whose, gen_random_uuid() as id union all select 'b', gen_random_uuid();
insert into public.user_custom_lists (id, user_id, name)
  select id, case whose when 'a' then '467ce784-39eb-480e-8593-4632667fc9c3'::uuid else 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb'::uuid end, 'Screen read-only test ' || whose
  from screen_lists;
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  begin
    insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title, added_by)
    select l.id, '467ce784-39eb-480e-8593-4632667fc9c3', f.tmdb_id, f.media_type, 'x', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb'
    from screen_fixture f, screen_lists l where l.whose = 'a';
    raise notice 'FAIL  B added a title to a list owned by A';
  exception when insufficient_privilege then
    raise notice 'PASS  B cannot add to a list whose owner keeps Games';
  end;
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title, added_by)
  select l.id, 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', f.tmdb_id, f.media_type, 'x', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb'
  from screen_fixture f, screen_lists l where l.whose = 'b';
  raise notice 'PASS  B still adds to their own list';
end $$;
select set_config('request.jwt.claims', '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}', true) \gset
do $$
begin
  begin
    insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title, added_by)
    select l.id, 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', f.tmdb_id + 0, f.media_type, 'y', '467ce784-39eb-480e-8593-4632667fc9c3'
    from screen_fixture f, screen_lists l where l.whose = 'b';
    raise notice 'FAIL  A added a title to a list owned by B';
  exception when insufficient_privilege then
    raise notice 'PASS  A cannot add to somebody else''s list either';
  end;
end $$;

\echo ''
\echo '=== a migration or restore, with no caller at all ==='
select set_config('request.jwt.claims', '', true) \gset
do $$
begin
  delete from public.history h using screen_fixture f
    where h.user_id = '467ce784-39eb-480e-8593-4632667fc9c3' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
  perform pg_temp.add_watched('467ce784-39eb-480e-8593-4632667fc9c3');
  raise notice 'PASS  a backfill is not stopped by an account that keeps another type';
  delete from public.history h using screen_fixture f
    where h.user_id = '467ce784-39eb-480e-8593-4632667fc9c3' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
end $$;

\echo ''
\echo '=== A goes Premium: everything opens again ==='
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('467ce784-39eb-480e-8593-4632667fc9c3', 'cus_screen_ro_test', 'sub_screen_ro_test', 'active', now() + interval '1 month', now());
select set_config('request.jwt.claims', '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('467ce784-39eb-480e-8593-4632667fc9c3');
  update public.history set note = 'premium again' where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
  raise notice 'PASS  with Premium, A adds and changes history again';
end $$;

\echo ''
\echo '=== 14 days over, nothing picked: movies and TV stay open (20261221100000) ==='
-- B has never picked. Their 14 days are over, so B keeps Movies and TV: the
-- default for an account with no pick, whenever it was created.
select set_config('request.jwt.claims', '', true) \gset
delete from public.history h using screen_fixture f
  where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
insert into public.free_type_rule (starts_at) values (now() - interval '30 days');
-- B is a NEW account here: created 20 days ago, after the rule started. Before
-- 20261221100000 only an account from before the rule kept Screen, and this one
-- was refused with screen_read_only.
update auth.users set created_at = now() - interval '20 days' where id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  begin
    perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
    update public.history set note = 'x' where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
    raise notice 'PASS  B adds and changes movies and TV after the 14 days without a pick';
  exception when insufficient_privilege then
    raise notice 'FAIL  B was refused after the 14 days without a pick: %', sqlerrm;
  end;
end $$;
select set_config('request.jwt.claims', '', true) \gset
delete from public.history h using screen_fixture f
  where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
select set_config('request.jwt.claims', '{"role":"service_role"}', true) \gset
do $$
begin
  begin
    perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
    raise notice 'PASS  an import adds for B too';
  exception when insufficient_privilege then
    raise notice 'FAIL  an import was refused for B: %', sqlerrm;
  end;
end $$;
select set_config('request.jwt.claims', '', true) \gset
delete from public.history h using screen_fixture f
  where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
-- A migration or restore carries no caller and is still never judged.
select set_config('request.jwt.claims', '', true) \gset
do $$
begin
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  a backfill is not stopped by an account that has not picked';
  delete from public.history h using screen_fixture f
    where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
end $$;
-- Still inside the 14 days, the same account is open: the rule started yesterday.
update public.free_type_rule set starts_at = now() - interval '1 day';
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  inside the 14 days B adds a watched title';
  delete from public.history h using screen_fixture f
    where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
end $$;
-- And Premium opens it again once the 14 days are over.
update public.free_type_rule set starts_at = now() - interval '30 days';
select set_config('request.jwt.claims', '', true) \gset
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'cus_screen_ro_test_b', 'sub_screen_ro_test_b', 'active', now() + interval '1 month', now());
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  with Premium B adds again after the 14 days';
end $$;

\echo '=== an account that existed before the rule keeps movies and TV (20261218100000) ==='
select set_config('request.jwt.claims', '', true) \gset
delete from public.billing_customers where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
delete from public.history h using screen_fixture f
  where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
-- B existed 60 days ago, the rule started 30 days ago: B's 14 days are over and nothing was picked.
update auth.users set created_at = now() - interval '60 days' where id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
update public.free_type_rule set starts_at = now() - interval '30 days';
select set_config('request.jwt.claims', '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}', true) \gset
do $$
begin
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  B existed before the rule: after the 14 days movies and TV still work';
  update public.history set note = 'y' where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
  raise notice 'PASS  and history can be changed';
exception when insufficient_privilege then
  raise notice 'FAIL  an account from before the rule was refused movies and TV: %', sqlerrm;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true) \gset
do $$
begin
  delete from public.history h using screen_fixture f
    where h.user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb' and h.tmdb_id = f.tmdb_id and h.media_type = f.media_type;
  perform pg_temp.add_watched('e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
  raise notice 'PASS  an import for B is allowed too';
exception when insufficient_privilege then
  raise notice 'FAIL  an import for an account from before the rule was refused: %', sqlerrm;
end $$;

rollback;
