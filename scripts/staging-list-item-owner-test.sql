-- Rollback-only proof for 20261214100000_list_items_parent_owner.sql and
-- 20261214100100_is_premium_no_probing.sql, asserted against the live Staging
-- schema under a real auth.uid(). Staging is unchanged even when a check fails.
--
--   pnpm run staging:test -- list-item-owner
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set B '''e4e955fb-19f0-4e7d-b234-29c8eafa88fb'''
\set A_CLAIMS '''{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}'''
\set B_CLAIMS '''{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}'''

begin;
set local request.jwt.claims = '{"role":"service_role"}';
delete from public.list_items where list_id in (
  select id from public.lists where name like '__list_item_owner_test_%'
);
delete from public.lists where name like '__list_item_owner_test_%';
insert into public.lists (id, user_id, name)
values
  ('20000000-0000-0000-0000-000000000001', :A, '__list_item_owner_test_a'),
  ('20000000-0000-0000-0000-000000000002', :B, '__list_item_owner_test_b');

\echo '=== WATCHLIST OWNERSHIP ==='
set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;

-- The hole: A's own user_id, B's list.
do $$
begin
  insert into public.list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('20000000-0000-0000-0000-000000000002', '467ce784-39eb-480e-8593-4632667fc9c3', 999981, 'movie', 'planted');
  raise notice 'FAIL  a title was saved into another account''s watchlist';
exception when insufficient_privilege then
  raise notice 'PASS  saving into another account''s watchlist is rejected';
end $$;

-- The ordinary save must still work, or the fix broke the watchlist.
do $$
begin
  insert into public.list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('20000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999982, 'movie', 'owned');
  raise notice 'PASS  an account can still save to its own watchlist';
exception when others then
  raise notice 'FAIL  an account can no longer save to its own watchlist: %', sqlerrm;
end $$;

-- An own row cannot be moved into B's list afterwards.
do $$
begin
  update public.list_items set list_id = '20000000-0000-0000-0000-000000000002'
  where list_id = '20000000-0000-0000-0000-000000000001' and tmdb_id = 999982;
  raise notice 'FAIL  a saved title was moved into another account''s watchlist';
exception when insufficient_privilege then
  raise notice 'PASS  moving a saved title into another account''s watchlist is rejected';
end $$;

-- An ordinary edit of an own row still works.
do $$
declare n int;
begin
  update public.list_items set title = 'owned, renamed'
  where list_id = '20000000-0000-0000-0000-000000000001' and tmdb_id = 999982;
  get diagnostics n = row_count;
  if n = 1 then raise notice 'PASS  an account can still edit its own saved title';
  else raise notice 'FAIL  editing an own saved title touched % rows', n; end if;
exception when others then
  raise notice 'FAIL  an account can no longer edit its own saved title: %', sqlerrm;
end $$;

-- Claiming B's user_id was already refused; it must stay refused.
do $$
begin
  insert into public.list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('20000000-0000-0000-0000-000000000002', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 999983, 'movie', 'forged owner');
  raise notice 'FAIL  a row was written under another account''s user_id';
exception when insufficient_privilege then
  raise notice 'PASS  writing under another account''s user_id is still rejected';
end $$;

-- The service role (import worker) is not subject to the policy.
reset role;
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
do $$
begin
  insert into public.list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('20000000-0000-0000-0000-000000000002', 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb', 999984, 'movie', 'imported');
  raise notice 'PASS  the service role can still write saved titles';
exception when others then
  raise notice 'FAIL  the service role can no longer write saved titles: %', sqlerrm;
end $$;
reset role;

\echo '=== PREMIUM PROBING ==='
-- Make B Premium for the length of this transaction.
set local request.jwt.claims = '{"role":"service_role"}';
delete from public.billing_customers where user_id in (:A, :B);
insert into public.billing_customers (user_id, stripe_customer_id, subscription_status, current_period_end)
values (:B, 'cus_list_item_owner_test_b', 'active', now() + interval '20 days');

set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;

-- A asks about B directly over REST: the probe. Must not reveal B's state.
set local request.path = '/rpc/is_premium';
select case when public.is_premium(:B) = false then 'PASS' else 'FAIL' end
  || '  a direct call cannot read another account''s Premium state';
-- The same question through GraphQL, which serves functions as query fields.
set local request.path = '/rpc/graphql';
select case when public.is_premium(:B) = false then 'PASS' else 'FAIL' end
  || '  a GraphQL call cannot read another account''s Premium state';
set local request.path = '/rpc/is_premium';
-- A asks about itself, both ways the apps can.
select case when public.is_premium() = false and public.is_premium(:A) = false then 'PASS' else 'FAIL' end
  || '  a free account still reads its own state as free';

set local request.jwt.claims = :B_CLAIMS;
select case when public.is_premium() and public.is_premium(:B) then 'PASS' else 'FAIL' end
  || '  a Premium account still reads its own state as Premium';

-- Nested use (a policy, a gate, list_host_is_premium) runs under some other
-- route and must keep seeing the truth about another account.
set local request.jwt.claims = :A_CLAIMS;
set local request.path = '/rpc/list_host_is_premium';
select case when public.is_premium(:B) then 'PASS' else 'FAIL' end
  || '  a nested call still sees another account''s Premium state';

-- The service role over REST (trakt-sync, media-sync, calendar-feed).
reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
set local request.path = '/rpc/is_premium';
select case when public.is_premium(:B) then 'PASS' else 'FAIL' end
  || '  the service role can still check any account';

-- Cron: no route, empty claims. Must neither raise nor change its answer.
reset role;
set local request.path = '';
set local request.jwt.claims = '';
do $$
begin
  if public.is_premium('e4e955fb-19f0-4e7d-b234-29c8eafa88fb') then
    raise notice 'PASS  a cron-shaped call with empty claims still works';
  else
    raise notice 'FAIL  a cron-shaped call lost the Premium state';
  end if;
exception when others then
  raise notice 'FAIL  a cron-shaped call with empty claims raised: %', sqlerrm;
end $$;

rollback;
