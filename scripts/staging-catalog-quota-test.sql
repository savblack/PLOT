-- Prove admit_catalog_search_request (20261205120000) is service-only, enforces
-- both of its limits, and that the media_library column grants hold for the
-- writes the Goodreads / StoryGraph import and the library update send.
--
--   pnpm run staging:test -- catalog-quota
--
-- Everything is in one transaction ending in rollback, so Staging is unchanged
-- whether this passes or dies.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
begin;

\echo ''
\echo '=== who may call it ==='
select case when not has_function_privilege('anon', 'public.admit_catalog_search_request(uuid)', 'execute')
                  and not has_function_privilege('authenticated', 'public.admit_catalog_search_request(uuid)', 'execute')
                  and has_function_privilege('service_role', 'public.admit_catalog_search_request(uuid)', 'execute')
            then 'PASS' else 'FAIL' end || '  catalog quota is service-only';
select case when not has_table_privilege('anon', 'public.catalog_search_quota', 'select')
                  and not has_table_privilege('authenticated', 'public.catalog_search_quota', 'select, insert, update, delete')
            then 'PASS' else 'FAIL' end || '  the quota table is closed to clients';

\echo ''
\echo '=== the shared per-minute limit ==='
delete from public.catalog_search_quota;
set local role service_role;
-- 121 different accounts, one request each: only the shared limit can refuse.
select case when count(*) filter (where allowed) = 120
                  and count(*) filter (where not allowed) = 1
            then 'PASS' else 'FAIL' end || '  the 121st request in a minute is refused'
from (
  select public.admit_catalog_search_request(gen_random_uuid()) as allowed
  from generate_series(1, 121)
) attempts;
reset role;

-- A minute later the shared window has rolled over.
update public.catalog_search_quota set window_start = now() - interval '61 seconds' where bucket = 'global';
set local role service_role;
select case when public.admit_catalog_search_request(:A)
            then 'PASS' else 'FAIL' end || '  the shared limit resets after a minute';
reset role;

\echo ''
\echo '=== the per-account minute limit ==='
update public.catalog_search_quota set request_count = 0 where bucket = 'global';
set local role service_role;
-- One account, 41 requests: its own minute refuses the last, well short of the shared 120.
select case when count(*) filter (where allowed) = 39
                  and count(*) filter (where not allowed) = 2
            then 'PASS' else 'FAIL' end || '  one account is held to 40 a minute'
from (
  select public.admit_catalog_search_request(:A) as allowed
  from generate_series(1, 41)
) attempts;
reset role;
select case when request_count = 40 then 'PASS' else 'FAIL' end
       || '  a refused burst does not use up the hour (' || request_count || ')'
from public.catalog_search_quota where bucket = 'user:' || :A;
update public.catalog_search_quota set window_start = now() - interval '61 seconds' where bucket = 'burst:' || :A;

\echo ''
\echo '=== the per-account hourly limit ==='
update public.catalog_search_quota set request_count = 600 where bucket = 'user:' || :A;
update public.catalog_search_quota set request_count = 0 where bucket = 'global';
set local role service_role;
select case when not public.admit_catalog_search_request(:A)
            then 'PASS' else 'FAIL' end || '  an account past 600 in an hour is refused';
select case when public.admit_catalog_search_request(gen_random_uuid())
            then 'PASS' else 'FAIL' end || '  another account is still served';
reset role;
select case when request_count = 1 then 'PASS' else 'FAIL' end
       || '  a refused account does not spend the shared budget (' || request_count || ')'
from public.catalog_search_quota where bucket = 'global';

update public.catalog_search_quota set window_start = now() - interval '61 minutes' where bucket = 'user:' || :A;
set local role service_role;
select case when public.admit_catalog_search_request(:A)
            then 'PASS' else 'FAIL' end || '  the account limit resets after an hour';
do $$
begin
  perform public.admit_catalog_search_request(null);
  raise notice 'FAIL  a null caller was admitted';
exception when invalid_parameter_value then
  raise notice 'PASS  a null caller is rejected';
end $$;
reset role;

\echo ''
\echo '=== library writes under the column grants ==='
insert into public.media_items (id, kind, grp, source, source_id, title)
values ('20000000-0000-0000-0000-0000000000c1', 'book', 'books', '__catalog_quota_test', '1', 'Quota test book');

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
declare v_id uuid;
begin
  -- The exact columns bookImport.js's bookLibraryRow sends.
  insert into public.media_library (media_item_id, status, progress_unit, rating, note, started_at, finished_at)
  values ('20000000-0000-0000-0000-0000000000c1', 'finished', 'percent', 4.5, 'note', now(), now())
  returning id into v_id;
  raise notice 'PASS  an import row inserts without naming the owner';

  -- The columns updateMediaItem sends.
  update public.media_library
    set progress_value = 55, rating = 3, note = null, updated_at = now()
    where id = v_id;
  raise notice 'PASS  progress, rating and note update';

  begin
    insert into public.media_library (media_item_id, status)
    values ('20000000-0000-0000-0000-0000000000c1', 'planned');
    raise notice 'FAIL  the same book was saved twice';
  exception when unique_violation then
    raise notice 'PASS  a second save of the same book is a duplicate (23505)';
  end;

  begin
    update public.media_library set user_id = gen_random_uuid() where id = v_id;
    raise notice 'FAIL  a client changed a row''s owner';
  exception when insufficient_privilege then
    raise notice 'PASS  the owner column is not client-writable';
  end;

  delete from public.media_library where id = v_id;
  raise notice 'PASS  the owner can remove the row';
end $$;
reset role;

\echo ''
\echo '=== "Also as" links (20261206130000) ==='
select case when not has_table_privilege('anon', 'public.media_also_as', 'select')
                  and not has_table_privilege('authenticated', 'public.media_also_as', 'select, insert, update, delete')
                  and (select relrowsecurity from pg_class where oid = 'public.media_also_as'::regclass)
            then 'PASS' else 'FAIL' end || '  the links table is closed to clients';
set local role service_role;
do $$
begin
  -- Placeholder subjects: the shape of an id, not a real title.
  insert into public.media_also_as (subject, links) values
    ('openlibrary:OL1W', '[]'), ('tmdb:movie:1', '[{"kind":"book"}]'), ('tmdb:tv:1', '[]');
  update public.media_also_as set links = '[]', fetched_at = now() where subject = 'tmdb:movie:1';
  raise notice 'PASS  the service role stores and refreshes links';
  begin
    insert into public.media_also_as (subject) values ('tmdb:person:1');
    raise notice 'FAIL  an unknown kind of subject was stored';
  exception when check_violation then
    raise notice 'PASS  only a book, movie or show can be a subject';
  end;
  begin
    insert into public.media_also_as (subject, links) values ('tmdb:tv:2', '{}');
    raise notice 'FAIL  links that are not a list were stored';
  exception when check_violation then
    raise notice 'PASS  links must be a list';
  end;
end $$;
reset role;

rollback;
