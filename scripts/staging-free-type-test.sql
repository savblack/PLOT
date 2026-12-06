-- Prove "one type is free" (20261206150000): a person's choice of free type
-- is theirs alone, the first choice stands, and the library accepts new and
-- changed rows only for a type they may track.
--
--   pnpm run staging:test -- free-type
--
-- Three viewpoints: A (chooses Books), B (never chooses) and an anonymous
-- caller. Everything is in one transaction ending in rollback, so Staging is
-- unchanged whether this passes or dies.
\set ON_ERROR_STOP on
begin;

delete from public.account_free_type
  where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
delete from public.billing_customers
  where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
insert into public.media_items (id, kind, grp, source, source_id, title) values
  ('20000000-0000-0000-0000-0000000000f1', 'book', 'books', '__free_type_test', '1', 'Free type test book'),
  ('20000000-0000-0000-0000-0000000000f2', 'game', 'games', '__free_type_test', '2', 'Free type test game'),
  ('20000000-0000-0000-0000-0000000000f3', 'game', 'games', '__free_type_test', '3', 'Free type test game two');

\echo ''
\echo '=== who may do what ==='
select case when not has_table_privilege('anon', 'public.account_free_type', 'select')
                  and has_table_privilege('authenticated', 'public.account_free_type', 'select')
                  and not has_table_privilege('authenticated', 'public.account_free_type', 'insert')
                  and not has_table_privilege('authenticated', 'public.account_free_type', 'update')
                  and not has_table_privilege('authenticated', 'public.account_free_type', 'delete')
            then 'PASS' else 'FAIL' end || '  a client can read the choice and write nothing';
select case when not has_function_privilege('anon', 'public.choose_free_type(text)', 'execute')
                  and has_function_privilege('authenticated', 'public.choose_free_type(text)', 'execute')
                  and not has_function_privilege('anon', 'public.can_track_type(text)', 'execute')
                  and not has_function_privilege('anon', 'public.can_track_media_item(uuid)', 'execute')
            then 'PASS' else 'FAIL' end || '  only a signed-in person can choose';
select case when not has_function_privilege('anon', 'public.can_user_track_type(uuid, text)', 'execute')
                  and not has_function_privilege('authenticated', 'public.can_user_track_type(uuid, text)', 'execute')
                  and has_function_privilege('service_role', 'public.can_user_track_type(uuid, text)', 'execute')
            then 'PASS' else 'FAIL' end || '  asking about a named account is service-only';

\echo ''
\echo '=== before any choice: nobody is limited ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.can_track_type('screen') and public.can_track_type('books') and public.can_track_type('games')
                  and not public.can_track_type('podcasts')
            then 'PASS' else 'FAIL' end || '  with no choice made, every real type is open';
do $$
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f2', 'planned');
  raise notice 'PASS  a game saves before any choice';
end $$;

\echo ''
\echo '=== A chooses Books ==='
do $$
declare v boolean;
begin
  begin
    perform public.choose_free_type('podcasts');
    raise notice 'FAIL  something that is not a type was accepted';
  exception when invalid_parameter_value then
    raise notice 'PASS  something that is not a type is refused';
  end;
  begin
    insert into public.account_free_type (user_id, free_type) values (auth.uid(), 'games');
    raise notice 'FAIL  a client wrote the choice directly';
  exception when insufficient_privilege then
    raise notice 'PASS  the choice cannot be written directly';
  end;

  v := public.choose_free_type('books');
  if v then raise notice 'PASS  the first choice is saved, and says it was made now'; else raise notice 'FAIL  first choice returned %', v; end if;
  v := public.choose_free_type('books');
  if v is false then raise notice 'PASS  the same choice again is fine, and is not a new choice'; else raise notice 'FAIL  repeat returned %', v; end if;
  begin
    perform public.choose_free_type('games');
    raise notice 'FAIL  a second, different choice was accepted';
  exception when raise_exception then
    if sqlerrm = 'free_type_already_chosen' then raise notice 'PASS  a different choice later is refused';
    else raise notice 'FAIL  unexpected error %', sqlerrm; end if;
  end;
  if (select count(*) = 1 and min(free_type) = 'books' from public.account_free_type) then
    raise notice 'PASS  A sees one row, their own, still Books';
  else
    raise notice 'FAIL  A sees % row(s)', (select count(*) from public.account_free_type);
  end if;
end $$;

\echo ''
\echo '=== Books in full, Games read-only ==='
select case when public.can_track_type('books') and not public.can_track_type('games') and not public.can_track_type('screen')
            then 'PASS' else 'FAIL' end || '  only Books can be tracked';
do $$
declare v_game uuid;
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f1', 'planned');
  update public.media_library set status = 'finished', updated_at = now() where media_item_id = '20000000-0000-0000-0000-0000000000f1';
  raise notice 'PASS  a book can be added and changed';

  begin
    insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f3', 'planned');
    raise notice 'FAIL  a new game was added';
  exception when insufficient_privilege then
    raise notice 'PASS  a new game cannot be added';
  end;

  select id into v_game from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000f2';
  if v_game is not null then raise notice 'PASS  the game saved earlier is still there to read';
  else raise notice 'FAIL  the game saved earlier is gone'; end if;
  begin
    update public.media_library set status = 'finished', updated_at = now() where id = v_game;
    raise notice 'FAIL  the saved game was changed';
  exception when insufficient_privilege then
    raise notice 'PASS  the saved game cannot be changed';
  end;
  if (select status from public.media_library where id = v_game) = 'planned' then
    raise notice 'PASS  and it is exactly as it was';
  else
    raise notice 'FAIL  the saved game changed';
  end if;

  delete from public.media_library where id = v_game;
  if not exists (select 1 from public.media_library where id = v_game) then raise notice 'PASS  they can still remove it';
  else raise notice 'FAIL  the saved game could not be removed'; end if;
end $$;
reset role;

\echo ''
\echo '=== B: sees nothing of A, and is not limited ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when (select count(*) from public.account_free_type) = 0 then 'PASS' else 'FAIL' end
  || '  B cannot read A''s choice';
select case when public.can_track_type('games') and public.can_track_type('books') then 'PASS' else 'FAIL' end
  || '  A''s choice does not limit B';
reset role;

\echo ''
\echo '=== the background import asks about a named account ==='
set local role service_role;
select case when not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'games')
                  and public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'books')
                  and public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'games')
                  and not public.can_user_track_type(null, 'books')
                  and not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'podcasts')
            then 'PASS' else 'FAIL' end || '  A keeps Books only, B is open, nobody is nobody';
reset role;

\echo ''
\echo '=== anonymous ==='
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  begin
    perform public.choose_free_type('books');
    raise notice 'FAIL  an anonymous caller chose a type';
  exception when insufficient_privilege then
    raise notice 'PASS  an anonymous caller cannot choose';
  end;
  begin
    perform 1 from public.account_free_type;
    raise notice 'FAIL  an anonymous caller read the table';
  exception when insufficient_privilege then
    raise notice 'PASS  an anonymous caller cannot read the table';
  end;
end $$;
reset role;

\echo ''
\echo '=== Premium opens everything again ==='
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('467ce784-39eb-480e-8593-4632667fc9c3', 'cus_free_type_test', 'sub_free_type_test', 'active', now() + interval '1 month', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.can_track_type('games') and public.can_track_type('screen') and public.can_track_type('books')
            then 'PASS' else 'FAIL' end || '  with Premium every type can be tracked';
do $$
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f3', 'planned');
  raise notice 'PASS  a Premium account adds a game despite having chosen Books';
end $$;
select case when (select free_type from public.account_free_type) = 'books' then 'PASS' else 'FAIL' end
  || '  the earlier choice is kept for when Premium ends';
reset role;

rollback;
