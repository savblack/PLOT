-- Prove the describe-search allowance (20261221180000): 5 a day on iPhone and
-- 3 on web for a Free account, counted apart and by the account's own day;
-- no limit for Premium or inside the 14 days; a request that was not
-- understood is kept and does not count; rows are written only by the
-- function and read only by their owner.
--
--   pnpm run staging:test -- search-requests
--
-- Three viewpoints: A (Free), B (another account) and an anonymous caller.
-- Everything is in one transaction ending in rollback, so Staging is unchanged
-- whether this passes or dies.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set B '''e4e955fb-19f0-4e7d-b234-29c8eafa88fb'''
begin;

delete from public.search_requests where user_id in (:A, :B);
delete from public.billing_customers where user_id in (:A, :B);
-- Rule on for 60 days and accounts just as old: the 14 days are over for both
-- unless a section says otherwise.
delete from public.free_type_rule;
insert into public.free_type_rule (starts_at) values (now() - interval '60 days');
update auth.users set created_at = now() - interval '60 days' where id in (:A, :B);
update public.profiles set timezone = 'UTC' where id in (:A, :B);

\echo ''
\echo '=== who may call and read ==='
select case when not has_function_privilege('anon', 'public.record_search_request(text, text, boolean, jsonb, boolean, uuid)', 'execute')
                  and has_function_privilege('authenticated', 'public.record_search_request(text, text, boolean, jsonb, boolean, uuid)', 'execute')
                  and not has_function_privilege('anon', 'public.search_allowance(text)', 'execute')
                  and has_function_privilege('authenticated', 'public.search_allowance(text)', 'execute')
            then 'PASS' else 'FAIL' end || '  signed-in callers only';
select case when not has_function_privilege('anon', 'public.search_request_limit(text)', 'execute')
                  and not has_function_privilege('authenticated', 'public.search_request_day(uuid, text)', 'execute')
                  and not has_function_privilege('anon', 'public.search_request_day(uuid, text)', 'execute')
            then 'PASS' else 'FAIL' end || '  the day helper is internal';
select case when not has_table_privilege('anon', 'public.search_requests', 'select')
                  and has_table_privilege('authenticated', 'public.search_requests', 'select')
                  and not has_table_privilege('authenticated', 'public.search_requests', 'insert')
                  and not has_table_privilege('authenticated', 'public.search_requests', 'update')
                  and not has_table_privilege('authenticated', 'public.search_requests', 'delete')
            then 'PASS' else 'FAIL' end || '  clients read the table and never write it';

\echo ''
\echo '=== Free on web: 3 a day ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when public.search_allowance('web') = '{"used": 0, "limit": 3, "unlimited": false}'::jsonb
            then 'PASS' else 'FAIL' end || '  a Free account starts the day with 0 of 3 used';
select case when count(*) filter (where (r ->> 'allowed')::boolean) = 3
                  and count(*) filter (where not (r ->> 'allowed')::boolean) = 1
            then 'PASS' else 'FAIL' end || '  the 4th understood request on web is refused'
from (
  select public.record_search_request('web', 'something tense under 2 hours', true, '{"mood":"tense"}'::jsonb) as r
  from generate_series(1, 4)
) attempts;
select case when (select count(*) from public.search_requests) = 3
            then 'PASS' else 'FAIL' end || '  a refused request writes nothing';
-- Its own statement: the checks below must run after the row is written.
select (public.record_search_request('web', 'what is the weather', false, '{"x":1}'::jsonb) ->> 'allowed')::boolean as missed_allowed \gset
select case when :'missed_allowed'::boolean
                  and (public.search_allowance('web') ->> 'used')::integer = 3
                  and (select count(*) from public.search_requests where not understood and options is null) = 1
            then 'PASS' else 'FAIL' end || '  a request that was not understood is kept and does not count';

\echo ''
\echo '=== iPhone is counted apart: 5 a day ==='
select case when public.search_allowance('ios') = '{"used": 0, "limit": 5, "unlimited": false}'::jsonb
            then 'PASS' else 'FAIL' end || '  web searches do not use the iPhone allowance';
select case when count(*) filter (where (r ->> 'allowed')::boolean) = 5
                  and count(*) filter (where not (r ->> 'allowed')::boolean) = 1
            then 'PASS' else 'FAIL' end || '  the 6th understood request on iPhone is refused'
from (
  select public.record_search_request('ios', 'a scary show from the 90s', true, '{}'::jsonb, true) as r
  from generate_series(1, 6)
) attempts;

\echo ''
\echo '=== bad input ==='
do $$
begin
  begin
    perform public.record_search_request('android', 'x', true);
    raise exception 'FAIL  an unknown platform was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  an unknown platform is refused';
  end;
  begin
    perform public.record_search_request('web', '   ', true);
    raise exception 'FAIL  an empty request was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  an empty request is refused';
  end;
  begin
    perform public.record_search_request('web', repeat('x', 161), true);
    raise exception 'FAIL  an over-long request was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  a request over 160 characters is refused';
  end;
  begin
    perform public.record_search_request('web', E' \n\t ', true);
    raise exception 'FAIL  a request of only line breaks was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  a request of only white space is refused';
  end;
  begin
    perform public.record_search_request('web', 'x', null);
    raise exception 'FAIL  a request with no understood flag was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  the understood flag is required';
  end;
  begin
    perform public.record_search_request('ios', 'x', true, jsonb_build_object('pad', repeat('x', 4000)));
    raise exception 'FAIL  oversized options were accepted';
  exception when sqlstate '22023' then raise notice 'PASS  options over 2 KB are refused';
  end;
  begin
    perform public.record_search_request('ios', 'x', true, '[1,2]'::jsonb);
    raise exception 'FAIL  options that are not an object were accepted';
  exception when sqlstate '22023' then raise notice 'PASS  options must be an object';
  end;
  begin
    perform public.record_search_request('web', 'follow up', false, null, false, gen_random_uuid());
    raise exception 'FAIL  a thread that is not the caller''s was accepted';
  exception when sqlstate '22023' then raise notice 'PASS  a follow-up cannot join an unknown thread';
  end;
end $$;

\echo ''
\echo '=== follow-ups share a thread ==='
reset role;
delete from public.search_requests where user_id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select public.record_search_request('web', 'something funny', true) ->> 'thread_id' as thread \gset
select case when public.record_search_request('web', 'shorter', true, null, false, :'thread'::uuid) ->> 'thread_id' = :'thread'
                  and (select count(distinct thread_id) from public.search_requests) = 1
            then 'PASS' else 'FAIL' end || '  a follow-up joins its own thread';

\echo ''
\echo '=== another account sees none of it ==='
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
select case when (select count(*) from public.search_requests) = 0
                  and public.search_allowance('web') = '{"used": 0, "limit": 3, "unlimited": false}'::jsonb
            then 'PASS' else 'FAIL' end || '  B reads no rows of A and has a full allowance';
do $$
declare v_thread uuid;
begin
  set local role postgres;
  select thread_id into v_thread from public.search_requests limit 1;
  set local role authenticated;
  begin
    perform public.record_search_request('web', 'join', true, null, false, v_thread);
    raise exception 'FAIL  B joined a thread of A';
  exception when sqlstate '22023' then raise notice 'PASS  B cannot join a thread of A';
  end;
end $$;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  begin
    perform public.search_allowance('web');
    raise exception 'FAIL  an anonymous caller got an allowance';
  exception when insufficient_privilege then raise notice 'PASS  an anonymous caller is refused';
  end;
end $$;

\echo ''
\echo '=== a new day, by the account''s own clock ==='
reset role;
-- Yesterday's rows no longer count.
update public.search_requests set day = day - 1 where user_id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.search_allowance('web') ->> 'used')::integer = 0
            then 'PASS' else 'FAIL' end || '  yesterday''s searches do not count today';
reset role;
-- Kiritimati is 14 hours ahead of UTC and Niue 11 behind, so their dates always differ.
-- Start clean: a row moved to yesterday above could share Niue's date.
delete from public.search_requests where user_id = :A;
update public.profiles set timezone = 'Pacific/Kiritimati' where id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select public.record_search_request('web', 'something funny', true) ->> 'id' as kid \gset
reset role;
select case when (select day from public.search_requests where id = :'kid'::uuid) = (now() at time zone 'Pacific/Kiritimati')::date
            then 'PASS' else 'FAIL' end || '  the day is the account''s own calendar day';
update public.profiles set timezone = 'Pacific/Niue' where id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.search_allowance('web') ->> 'used')::integer = 1
            then 'PASS' else 'FAIL' end || '  moving to a zone on an earlier date does not open a new allowance';
reset role;
update public.profiles set timezone = 'Not/AZone' where id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.record_search_request('web', 'something funny', true) ->> 'allowed')::boolean
            then 'PASS' else 'FAIL' end || '  an unknown timezone falls back to UTC instead of failing';

\echo ''
\echo '=== no limit inside the 14 days, or with Premium ==='
reset role;
delete from public.search_requests where user_id = :A;
update public.profiles set timezone = 'UTC' where id = :A;
update auth.users set created_at = now() - interval '3 days' where id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when count(*) filter (where (r ->> 'allowed')::boolean) = 6
                  and (public.search_allowance('web') ->> 'unlimited')::boolean
                  and public.search_allowance('web') -> 'limit' = 'null'::jsonb
            then 'PASS' else 'FAIL' end || '  inside the 14 days there is no limit'
from (select public.record_search_request('web', 'something funny', true) as r from generate_series(1, 6)) attempts;
select case when (select count(*) from public.search_requests where created_at > now() - interval '24 hours') = 6
                  and (select count(*) from public.search_requests) = 6
            then 'PASS' else 'FAIL' end || '  inside the 14 days an account reads its own rows';
reset role;
update auth.users set created_at = now() - interval '60 days' where id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when not (public.record_search_request('web', 'something funny', true) ->> 'allowed')::boolean
            then 'PASS' else 'FAIL' end || '  once the 14 days are over the limit applies';
reset role;
-- An account older than the rule gets its 14 days from the rule's start.
update public.free_type_rule set starts_at = now() - interval '3 days';
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.search_allowance('web') ->> 'unlimited')::boolean
            then 'PASS' else 'FAIL' end || '  an account older than the rule is not limited for the rule''s first 14 days';
reset role;
delete from public.free_type_rule;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.search_allowance('web') ->> 'unlimited')::boolean
            then 'PASS' else 'FAIL' end || '  with the rule off nobody is limited';
reset role;
insert into public.free_type_rule (starts_at) values (now() - interval '60 days');
reset role;
insert into public.billing_customers (user_id, stripe_customer_id, subscription_status, current_period_end)
values (:A, 'cus_search_requests_test', 'active', now() + interval '20 days');
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (public.record_search_request('web', 'something funny', true) ->> 'allowed')::boolean
                  and (public.search_allowance('web') ->> 'unlimited')::boolean
            then 'PASS' else 'FAIL' end || '  Premium has no limit';

\echo ''
\echo '=== the flat ceiling: 200 in 24 hours, Premium included ==='
reset role;
delete from public.search_requests where user_id = :A;
insert into public.search_requests (user_id, platform, request_text, understood, day)
select :A, 'web', 'filler', false, (now() at time zone 'UTC')::date from generate_series(1, 200);
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
begin
  begin
    perform public.record_search_request('web', 'one more', false);
    raise exception 'FAIL  the 201st request in a day was accepted';
  exception when sqlstate '53400' then raise notice 'PASS  the 201st request in 24 hours is refused';
  end;
end $$;
reset role;
delete from public.search_requests where user_id = :A and request_text = 'filler';
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select (public.record_search_request('web', 'kept for history', true) ->> 'allowed')::boolean as hist_ok \gset
select case when :'hist_ok'::boolean then 'PASS' else 'FAIL' end || '  a search is recorded again once the filler is gone';

\echo ''
\echo '=== kept for 90 days, then gone ==='
reset role;
update public.search_requests set created_at = now() - interval '3 days' where user_id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (select count(*) from public.search_requests) > 0
            then 'PASS' else 'FAIL' end || '  Premium reads searches from three days ago';
reset role;
delete from public.billing_customers where user_id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (select count(*) from public.search_requests) > 0
            then 'PASS' else 'FAIL' end || '  Free reads its own rows too, so its data export is complete';
reset role;
update public.search_requests set created_at = now() - interval '89 days' where user_id = :A;
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when (select count(*) from public.search_requests) > 0
            then 'PASS' else 'FAIL' end || '  a search from 89 days ago is still read';
reset role;
update public.search_requests set created_at = now() - interval '91 days', day = day - 91 where user_id = :A;
select count(*) as old_rows from public.search_requests where user_id = :A \gset
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when :old_rows > 0 and (select count(*) from public.search_requests) = 0
            then 'PASS' else 'FAIL' end || '  nobody reads a search older than 90 days';
select (public.record_search_request('web', 'a new one', false) ->> 'allowed')::boolean as fresh_ok \gset
reset role;
select case when :'fresh_ok'::boolean
                  and (select count(*) from public.search_requests where user_id = :A) = 1
            then 'PASS' else 'FAIL' end || '  the next search deletes the account''s rows older than 90 days';
-- The nightly job carries the statement wherever the job exists (a project
-- without cron-history-purge has nothing to alter, and the two checks above hold).
select case when not exists (select 1 from cron.job where jobname = 'cron-history-purge')
                  or exists (select 1 from cron.job where jobname = 'cron-history-purge'
                             and command like '%delete from cron.job_run_details%'
                             and command like '%delete from public.search_requests where created_at < now() - interval ''90 days''%')
            then 'PASS' else 'FAIL' end || '  cron-history-purge keeps its own purge and gains the 90-day delete';
-- The same statement, run here.
insert into public.search_requests (user_id, platform, request_text, understood, day, created_at)
values (:B, 'web', 'long ago', false, (now() - interval '120 days')::date, now() - interval '120 days');
delete from public.search_requests where created_at < now() - interval '90 days';
select case when (select count(*) from public.search_requests where user_id = :B) = 0
                  and (select count(*) from public.search_requests where user_id = :A) = 1
            then 'PASS' else 'FAIL' end || '  the nightly statement removes only what is older than 90 days';
select case when (select confdeltype from pg_constraint
                  where conrelid = 'public.search_requests'::regclass and contype = 'f') = 'c'
            then 'PASS' else 'FAIL' end || '  deleting the account deletes its searches';

rollback;
