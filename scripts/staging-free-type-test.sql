-- Prove "one type is free" (20261206150000, and the 14 days in
-- 20261213100000): a person's choice of free type is theirs alone, it can be changed
-- only once every 30 days, and the library accepts new and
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
-- Both test accounts are treated as NEW accounts (created 20 days ago, after
-- every rule start used below that is 30 days back), so the sections up to the
-- last one test an account that gets 14 days and then the question. The last
-- section makes B an account that existed before the rule started
-- (20261218100000). The change is rolled back with everything else.
update auth.users set created_at = now() - interval '20 days'
  where id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
insert into public.media_items (id, kind, grp, source, source_id, title) values
  ('20000000-0000-0000-0000-0000000000f1', 'book', 'books', '__free_type_test', '1', 'Free type test book'),
  ('20000000-0000-0000-0000-0000000000f2', 'game', 'games', '__free_type_test', '2', 'Free type test game'),
  ('20000000-0000-0000-0000-0000000000f3', 'game', 'games', '__free_type_test', '3', 'Free type test game two'),
  ('20000000-0000-0000-0000-0000000000f4', 'anime', 'anime', '__free_type_test', '4', 'Free type test anime'),
  ('20000000-0000-0000-0000-0000000000f5', 'manga', 'anime', '__free_type_test', '5', 'Free type test manga');
insert into public.media_anime (media_item_id, format, episodes, duration_min, studios)
  values ('20000000-0000-0000-0000-0000000000f4', 'TV', 12, 24, '{Test Studio}');
insert into public.media_manga (media_item_id, format, chapters, volumes)
  values ('20000000-0000-0000-0000-0000000000f5', 'MANGA', 40, 4);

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
\echo '=== the 14 days (20261213100000) ==='
select case when not has_table_privilege('anon', 'public.free_type_rule', 'select')
                  and not has_table_privilege('authenticated', 'public.free_type_rule', 'select')
                  and not has_function_privilege('anon', 'public.my_free_plan()', 'execute')
                  and has_function_privilege('authenticated', 'public.my_free_plan()', 'execute')
            then 'PASS' else 'FAIL' end || '  the start is service-only; a signed-in person reads their own plan';
delete from public.free_type_rule;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.my_free_plan() = '{"free_type": null, "premium": false, "picked": false, "trial_ends_at": null, "trial_ended": false, "can_change": false, "can_change_at": null, "trial_starts_at": null, "trial_started": false}'::jsonb
            then 'PASS' else 'FAIL' end || '  with the rule off there is no trial end and no choice';
select case when public.can_track_type('screen') and public.can_track_type('books') and public.can_track_type('games')
                  and public.can_track_type('anime')
            then 'PASS' else 'FAIL' end || '  with the rule off every type is open for an account that has not picked (20261216100000)';
select case when (public.get_my_billing_status() ->> 'cardTrial')::boolean
                  and public.get_my_billing_status() ? 'isPremium' and public.get_my_billing_status() ? 'canManage'
                  and public.get_my_billing_status() ? 'status' and public.get_my_billing_status() ? 'cancelAtPeriodEnd'
                  and public.get_my_billing_status() ? 'periodEnd'
            then 'PASS' else 'FAIL' end || '  with the rule off the card trial is still offered, and billing status keeps its fields (20261213120000)';
do $$
begin
  perform public.choose_free_type('books');
  raise notice 'FAIL  a choice was accepted while the rule is off';
exception when raise_exception then
  if sqlerrm = 'free_type_too_early' then raise notice 'PASS  no choice while the rule is off';
  else raise notice 'FAIL  refused for another reason: %', sqlerrm; end if;
end $$;
reset role;
-- The rule started yesterday: an older account gets a fresh 14 days from then.
insert into public.free_type_rule (starts_at) values (now() - interval '1 day');
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.my_free_plan() ->> 'trial_ends_at')::timestamptz
                   between now() + interval '12 days 23 hours' and now() + interval '13 days 1 hour'
                  and not (public.my_free_plan() ->> 'trial_ended')::boolean
            then 'PASS' else 'FAIL' end || '  an account older than the rule gets 14 days from its start';
select case when not (public.get_my_billing_status() ->> 'cardTrial')::boolean then 'PASS' else 'FAIL' end
  || '  with the rule on there is no card trial on top of the 14 days';
do $$
begin
  perform public.choose_free_type('books');
  raise notice 'FAIL  a choice was accepted inside the 14 days';
exception when raise_exception then
  if sqlerrm = 'free_type_too_early' then raise notice 'PASS  no choice inside the 14 days';
  else raise notice 'FAIL  refused for another reason: %', sqlerrm; end if;
end $$;
select case when (select count(*) from public.account_free_type) = 0 then 'PASS' else 'FAIL' end
  || '  a refused choice wrote nothing';
select case when public.can_track_type('screen') and public.can_track_type('books') and public.can_track_type('games')
                  and public.can_track_type('anime')
            then 'PASS' else 'FAIL' end || '  inside the 14 days an account that has not picked is not limited';
do $$
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f2', 'planned');
  raise notice 'PASS  a game saves inside the 14 days, before any pick';
end $$;
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  perform public.my_free_plan();
  raise notice 'FAIL  an anonymous caller read a plan';
exception when insufficient_privilege then
  raise notice 'PASS  an anonymous caller cannot read a plan';
end $$;
reset role;
-- For the rest of this test the 14 days are long over.
update public.free_type_rule set starts_at = now() - interval '30 days';

\echo ''
\echo '=== 14 days over, nothing picked: Movies and TV only (20261221110000) ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.can_track_type('screen') and not public.can_track_type('books') and not public.can_track_type('games')
                  and not public.can_track_type('anime') and not public.can_track_type('podcasts')
            then 'PASS' else 'FAIL' end || '  with no pick made after the 14 days, only Movies and TV can be tracked';
do $$
declare v_game uuid;
begin
  begin
    insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f1', 'planned');
    raise notice 'FAIL  a book was added without a pick';
  exception when insufficient_privilege then
    raise notice 'PASS  nothing new can be added before picking';
  end;
  select id into v_game from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000f2';
  if v_game is not null then raise notice 'PASS  the game saved inside the 14 days is still there to read';
  else raise notice 'FAIL  the saved game is gone'; end if;
  begin
    update public.media_library set status = 'finished', updated_at = now() where id = v_game;
    raise notice 'FAIL  the saved game was changed without a pick';
  exception when insufficient_privilege then
    raise notice 'PASS  and it cannot be changed before picking';
  end;
end $$;
-- Still signed in as A: the next section picks as A.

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
    if sqlerrm = 'free_type_already_chosen' then raise notice 'PASS  a different choice straight away is refused';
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
                  and not public.can_track_type('anime')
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
\echo '=== B: sees nothing of A, and has not picked either ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when (select count(*) from public.account_free_type) = 0 then 'PASS' else 'FAIL' end
  || '  B cannot read A''s choice';
select case when not public.can_track_type('games') and not public.can_track_type('books') and public.can_track_type('screen')
            then 'PASS' else 'FAIL' end || '  A''s pick does not open anything for B: B has not picked, so after the 14 days B keeps Movies and TV only';
reset role;

\echo ''
\echo '=== the background import asks about a named account ==='
set local role service_role;
select case when not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'games')
                  and public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'books')
                  and not public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'games')
                  and not public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'books')
                  and public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'screen')
                  and not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'screen')
                  and not public.can_user_track_type(null, 'books')
                  and not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'podcasts')
            then 'PASS' else 'FAIL' end || '  A keeps Books only, B has not picked so only Movies and TV are open, nobody is nobody';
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
\echo '=== changing the choice, once every 30 days ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when not (public.my_free_plan() ->> 'can_change')::boolean
                  and (public.my_free_plan() ->> 'can_change_at')::timestamptz
                      between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour'
            then 'PASS' else 'FAIL' end || '  a fresh choice can be changed in 30 days, not before';
reset role;
update public.account_free_type set chosen_at = now() - interval '31 days'
  where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.my_free_plan() ->> 'can_change')::boolean then 'PASS' else 'FAIL' end
  || '  after 30 days the plan says it can be changed';
do $$
declare v boolean; n integer;
begin
  select count(*) into n from public.media_library;
  v := public.choose_free_type('games');
  if v then raise notice 'PASS  the change to Games is saved, and says it was made now'; else raise notice 'FAIL  change returned %', v; end if;
  if public.can_track_type('games') and not public.can_track_type('books') and not public.can_track_type('screen')
  then raise notice 'PASS  Games opens and Books becomes read-only at once';
  else raise notice 'FAIL  the change did not move what can be tracked'; end if;
  if (select count(*) from public.media_library) = n
  then raise notice 'PASS  nothing saved was removed by the change';
  else raise notice 'FAIL  rows went missing in the change'; end if;
  begin
    update public.media_library set status = 'finished' where media_item_id = '20000000-0000-0000-0000-0000000000f1';
    raise notice 'FAIL  a book was changed after moving to Games';
  exception when insufficient_privilege then
    raise notice 'PASS  the books they saved can no longer be changed';
  end;
  begin
    perform public.choose_free_type('books');
    raise notice 'FAIL  hopped straight back';
  exception when raise_exception then
    if sqlerrm = 'free_type_already_chosen' then raise notice 'PASS  changing straight back is refused';
    else raise notice 'FAIL  unexpected error %', sqlerrm; end if;
  end;
  if not (public.my_free_plan() ->> 'can_change')::boolean and public.my_free_plan() ->> 'free_type' = 'games'
  then raise notice 'PASS  the 30 days start again from the change';
  else raise notice 'FAIL  the plan after a change: %', public.my_free_plan(); end if;
end $$;
reset role;
-- Back to Books for the rest of this test, the same way a person would.
update public.account_free_type set chosen_at = now() - interval '31 days'
  where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.choose_free_type('books') then 'PASS' else 'FAIL' end
  || '  30 days on, they can move back';
-- Its own statement: can_track_type is stable, so it reads the choice as it
-- was when the statement began.
select case when public.can_track_type('books') and not public.can_track_type('games') then 'PASS' else 'FAIL' end
  || '  and their books open again';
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
select case when public.my_free_plan() ->> 'free_type' = 'books'
                  and (public.my_free_plan() ->> 'premium')::boolean
                  and (public.my_free_plan() ->> 'trial_ended')::boolean
                  and (public.my_free_plan() ->> 'trial_ends_at')::timestamptz < now()
            then 'PASS' else 'FAIL' end || '  the plan answers the choice, Premium and a trial end in the past';
reset role;

\echo ''
\echo '=== B: Premium, or a pick, opens the way back ==='
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'cus_free_type_test_b', 'sub_free_type_test_b', 'active', now() + interval '1 month', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when public.can_track_type('screen') and public.can_track_type('books') and public.can_track_type('games')
            then 'PASS' else 'FAIL' end || '  B subscribes after the 14 days and every type opens';
reset role;
delete from public.billing_customers where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when public.choose_free_type('games') then 'PASS' else 'FAIL' end || '  B picks Games instead';
-- Its own statement: can_track_type is stable, so it reads the pick as it was when the statement began.
select case when public.can_track_type('games') and not public.can_track_type('books') and not public.can_track_type('screen')
            then 'PASS' else 'FAIL' end || '  and only Games opens';
reset role;

\echo ''
\echo '=== Anime and manga: the fourth group (20261216110000) ==='
select case when has_table_privilege('anon', 'public.media_anime', 'select')
                  and has_table_privilege('authenticated', 'public.media_manga', 'select')
                  and not has_table_privilege('anon', 'public.media_anime', 'insert')
                  and not has_table_privilege('authenticated', 'public.media_anime', 'insert')
                  and not has_table_privilege('authenticated', 'public.media_anime', 'update')
                  and not has_table_privilege('authenticated', 'public.media_manga', 'insert')
                  and not has_table_privilege('authenticated', 'public.media_manga', 'delete')
            then 'PASS' else 'FAIL' end || '  anime and manga details are public to read and writable by nobody but the service role';
-- B moves from Games to Anime, 31 days on, the way a person would.
update public.account_free_type set chosen_at = now() - interval '31 days'
  where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when public.choose_free_type('anime') then 'PASS' else 'FAIL' end || '  B picks Anime';
-- Its own statement: can_track_type is stable, so it reads the pick as it was when the statement began.
select case when public.can_track_type('anime') and not public.can_track_type('games')
                  and not public.can_track_type('books') and not public.can_track_type('screen')
            then 'PASS' else 'FAIL' end || '  and only Anime opens: the pick refuses the other three';
select case when (select count(*) from public.media_anime) >= 1 and (select count(*) from public.media_manga) >= 1
            then 'PASS' else 'FAIL' end || '  a signed-in person reads the anime and manga details';
do $$
begin
  insert into public.media_library (media_item_id, status, progress_value, progress_unit)
    values ('20000000-0000-0000-0000-0000000000f4', 'in_progress', 5, 'episodes');
  raise notice 'PASS  an anime saves with progress counted in episodes';
  insert into public.media_library (media_item_id, status, progress_value, progress_unit)
    values ('20000000-0000-0000-0000-0000000000f5', 'in_progress', 12, 'chapters');
  raise notice 'PASS  a manga saves with progress counted in chapters';
  update public.media_library set status = 'finished' where media_item_id = '20000000-0000-0000-0000-0000000000f4';
  raise notice 'PASS  and they can be changed';
  begin
    insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f3', 'planned');
    raise notice 'FAIL  a game was added by an account that keeps Anime';
  exception when insufficient_privilege then
    raise notice 'PASS  a game cannot be added by an account that keeps Anime';
  end;
  begin
    insert into public.media_anime (media_item_id, format) values ('20000000-0000-0000-0000-0000000000f4', 'x');
    raise notice 'FAIL  a client wrote anime details';
  exception when insufficient_privilege then
    raise notice 'PASS  a client cannot write anime details';
  end;
end $$;
reset role;
do $$
begin
  begin
    update public.media_library set progress_unit = 'pages' where media_item_id = '20000000-0000-0000-0000-0000000000f4';
    raise notice 'FAIL  an unknown progress unit was accepted';
  exception when check_violation then
    raise notice 'PASS  an unknown progress unit is still refused';
  end;
end $$;
-- A keeps Books (Premium taken away again): anime is read-only for them.
delete from public.billing_customers where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.can_track_type('books') and not public.can_track_type('anime') then 'PASS' else 'FAIL' end
  || '  an account that keeps Books cannot track anime';
do $$
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000f4', 'planned');
  raise notice 'FAIL  an anime was added by an account that keeps Books';
exception when insufficient_privilege then
  raise notice 'PASS  an anime cannot be saved by an account that keeps Books';
end $$;
reset role;
set local role service_role;
select case when public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'anime')
                  and not public.can_user_track_type('467ce784-39eb-480e-8593-4632667fc9c3', 'anime')
            then 'PASS' else 'FAIL' end || '  the background import agrees: B may track anime, A (Books) may not';
reset role;

\echo ''
\echo '=== accounts that existed before the rule keep Screen (20261218100000) ==='
delete from public.account_free_type where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
delete from public.billing_customers where user_id in ('467ce784-39eb-480e-8593-4632667fc9c3', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb');
-- B existed before the rule started (60 days ago, the rule 30 days ago); A is new (20 days ago).
update auth.users set created_at = now() - interval '60 days' where id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
update public.free_type_rule set starts_at = now() - interval '30 days';
select case when public.free_type_default('e4e955fb-19f0-4e7d-b234-29c8eafa88fb') = 'screen' and public.free_type_default('467ce784-39eb-480e-8593-4632667fc9c3') = 'screen'
            then 'PASS' else 'FAIL' end || '  an account from before the rule defaults to Screen, and so does a new one (20261221110000)';
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when (public.my_free_plan() ->> 'free_type') = 'screen'
                  and (public.my_free_plan() ->> 'trial_ended')::boolean
                  and (public.my_free_plan() ->> 'can_change')::boolean
            then 'PASS' else 'FAIL' end || '  B is told it keeps Screen, so the question is never shown, and may change it';
select case when public.can_track_type('screen') and not public.can_track_type('books')
                  and not public.can_track_type('games') and not public.can_track_type('anime')
            then 'PASS' else 'FAIL' end || '  after 14 days B keeps Screen and the rest is read-only';
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.my_free_plan() ->> 'free_type') = 'screen'
                  and (public.my_free_plan() ->> 'trial_ended')::boolean
                  and (public.my_free_plan() ->> 'can_change')::boolean
                  and public.can_track_type('screen') and not public.can_track_type('books')
                  and not public.can_track_type('games') and not public.can_track_type('anime')
            then 'PASS' else 'FAIL' end || '  a new account keeps Screen too: the rest is read-only, and it may change';
select case when (public.my_free_plan() ->> 'picked')::boolean is false
            then 'PASS' else 'FAIL' end || '  but it has not answered, so the apps can still ask the question once (picked is false)';
reset role;
set local role service_role;
select case when public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'screen') and not public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'games')
            then 'PASS' else 'FAIL' end || '  the background import agrees with B';
reset role;
-- Inside its fresh 14 days B has everything.
update public.free_type_rule set starts_at = now() - interval '1 day';
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when (public.my_free_plan() ->> 'free_type') is null
                  and not (public.my_free_plan() ->> 'trial_ended')::boolean
                  and not (public.my_free_plan() ->> 'can_change')::boolean
            then 'PASS' else 'FAIL' end || '  inside the fresh 14 days my_free_plan reports no choice, so the apps show everything';
reset role;
select case when public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'books') and public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'games')
                  and public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'anime') and public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'screen')
            then 'PASS' else 'FAIL' end || '  inside the fresh 14 days B can try everything';
update public.free_type_rule set starts_at = now() - interval '30 days';
-- Premium opens everything again.
insert into public.billing_customers (user_id, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, last_event_at)
values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'cus_free_type_test_b2', 'sub_free_type_test_b2', 'active', now() + interval '1 month', now());
select case when public.can_user_track_type('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 'games') then 'PASS' else 'FAIL' end || '  B with Premium tracks everything';
delete from public.billing_customers where user_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
-- B may pick something else straight away: no 30-day wait, there is no pick yet.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when public.choose_free_type('games') then 'PASS' else 'FAIL' end || '  B picks Games with no wait';
select case when public.can_track_type('games') and not public.can_track_type('screen')
            then 'PASS' else 'FAIL' end || '  and then only Games opens, as for anyone who picked';
select case when (public.my_free_plan() ->> 'picked')::boolean is true
            then 'PASS' else 'FAIL' end || '  and the plan now says B has answered (picked is true), so the question is not asked again';
reset role;
-- With the rule off the default is gone.
delete from public.free_type_rule;
select case when public.free_type_default('e4e955fb-19f0-4e7d-b234-29c8eafa88fb') is null then 'PASS' else 'FAIL' end || '  with the rule off there is no default';

rollback;
