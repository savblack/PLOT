-- Prove a custom list can hold a movie and a show that share a TMDB number
-- (20261221100100_list_items_unique_per_media_type.sql), and that a duplicate of
-- the SAME title is still refused.
--
--   pnpm run staging:test -- list-items-media-type
--
-- The migration is step 1 of two: it adds the (list_id, media_type, tmdb_id)
-- key and keeps the old (list_id, tmdb_id) key so installed clients that still
-- upsert on it keep working. Part 1 proves that interim state. Part 2 drops the
-- old key INSIDE this transaction, which is what the follow-up migration does,
-- and proves the movie and the show then sit on one list. Everything is in one
-- transaction ending in rollback, so Staging keeps its old key.
--
-- 999991 and 999992 are arbitrary placeholders for "the same number", not TMDB
-- ids: nothing here resolves them to a title.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set A_CLAIMS '''{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}'''

begin;
set local request.jwt.claims = '{"role":"service_role"}';
delete from public.user_custom_lists where name like '__list_items_media_type_test_%';
insert into public.user_custom_lists (id, user_id, name)
values ('30000000-0000-0000-0000-000000000001', :A, '__list_items_media_type_test_a');

create function pg_temp.n(p_tmdb int, p_type text default null) returns bigint language sql as $$
  select count(*) from public.user_custom_list_items
   where list_id = '30000000-0000-0000-0000-000000000001' and tmdb_id = p_tmdb
     and (p_type is null or media_type = p_type)
$$;
grant execute on function pg_temp.n(int, text) to authenticated;

\echo '=== PART 1: as shipped (both keys present) ==='
select case when exists (select 1 from pg_constraint
    where conrelid = 'public.user_custom_list_items'::regclass
      and conname = 'user_custom_list_items_list_media_tmdb_key'
      and pg_get_constraintdef(oid) = 'UNIQUE (list_id, media_type, tmdb_id)')
  then 'PASS' else 'FAIL' end || '  the key that includes media_type exists';
select case when exists (select 1 from pg_constraint
    where conrelid = 'public.user_custom_list_items'::regclass
      and conname = 'user_custom_list_items_list_id_tmdb_id_key')
  then 'PASS' else 'FAIL' end || '  the old key is still there for installed clients';

set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;

-- The shared-list RPC works for the owner, and a repeat is a quiet no-op.
select public.add_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'movie', 'placeholder movie');
select public.add_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'movie', 'placeholder movie');
select case when pg_temp.n(999991, 'movie') = 1 then 'PASS' else 'FAIL' end
  || '  adding the same title twice leaves one row';

-- Same number, other type: skipped quietly by the RPC while the old key stands
-- (not an error, and not a replacement of the movie).
select public.add_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'tv', 'placeholder show');
select case when pg_temp.n(999991, 'movie') = 1 and pg_temp.n(999991, 'tv') = 0 then 'PASS' else 'FAIL' end
  || '  while the old key stands the RPC skips the other type and keeps the movie';

-- A direct duplicate of the same title is rejected.
do $$
begin
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('30000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999991, 'movie', 'again');
  raise notice 'FAIL  a duplicate of the same title was accepted';
exception when unique_violation then
  raise notice 'PASS  a duplicate of the same title is rejected';
end $$;

\echo ''
\echo '=== PART 2: the old key dropped (what the follow-up migration does) ==='
reset role;
set local request.jwt.claims = '{"role":"service_role"}';
alter table public.user_custom_list_items drop constraint user_custom_list_items_list_id_tmdb_id_key;
set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;

select public.add_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'tv', 'placeholder show');
select public.add_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'tv', 'placeholder show');
select case when pg_temp.n(999991, 'movie') = 1 and pg_temp.n(999991, 'tv') = 1 then 'PASS' else 'FAIL' end
  || '  a movie and a show with the same number are both on the list, once each';

-- The client's upsert (PostgREST on_conflict=list_id,media_type,tmdb_id).
do $$
begin
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('30000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999992, 'tv', 'second show')
  on conflict (list_id, media_type, tmdb_id) do update set title = excluded.title;
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('30000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999992, 'movie', 'second movie')
  on conflict (list_id, media_type, tmdb_id) do update set title = excluded.title;
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('30000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999992, 'movie', 'second movie, renamed')
  on conflict (list_id, media_type, tmdb_id) do update set title = excluded.title;
  if pg_temp.n(999992) = 2 and (select title from public.user_custom_list_items
       where list_id = '30000000-0000-0000-0000-000000000001' and tmdb_id = 999992 and media_type = 'movie') = 'second movie, renamed' then
    raise notice 'PASS  the client upsert adds each type once and updates the right one';
  else
    raise notice 'FAIL  the client upsert did not behave per type';
  end if;
exception when others then
  raise notice 'FAIL  the client upsert errored: %', sqlerrm;
end $$;

do $$
begin
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title)
  values ('30000000-0000-0000-0000-000000000001', '467ce784-39eb-480e-8593-4632667fc9c3', 999991, 'tv', 'again');
  raise notice 'FAIL  a duplicate of the same title was accepted';
exception when unique_violation then
  raise notice 'PASS  a duplicate of the same title is still rejected';
end $$;

-- Removing the show takes only the show; the old two-argument form still works.
select public.remove_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'tv');
select case when pg_temp.n(999991, 'movie') = 1 and pg_temp.n(999991, 'tv') = 0 then 'PASS' else 'FAIL' end
  || '  removing the show by (number, type) leaves the movie';
select public.remove_shared_list_item('30000000-0000-0000-0000-000000000001', 999992);
select case when pg_temp.n(999992) = 0 then 'PASS' else 'FAIL' end
  || '  the old two-argument remove still works for clients that send it';

-- Someone else cannot remove from the list.
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
do $$
begin
  perform public.remove_shared_list_item('30000000-0000-0000-0000-000000000001', 999991, 'movie');
  raise notice 'FAIL  a stranger removed a title from the list';
exception when others then
  if sqlerrm = 'not_allowed' then raise notice 'PASS  a stranger cannot remove a title';
  else raise notice 'FAIL  unexpected error: %', sqlerrm; end if;
end $$;

reset role;
rollback;
