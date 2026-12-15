-- Prove a Goodreads or StoryGraph import can be queued (20261206100000) and
-- that the import-worker, which is the service role and names the account,
-- can save a book for that account and no other way round.
--
--   pnpm run staging:test -- book-import-job
--
-- Everything is in one transaction ending in rollback, so Staging is unchanged
-- whether this passes or dies.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
begin;

\echo ''
\echo '=== sources a job may carry ==='
do $$
declare v_source text;
begin
  foreach v_source in array array['goodreads', 'storygraph', 'letterboxd', 'tmdb'] loop
    insert into public.import_jobs (user_id, kind, source)
    values ('467ce784-39eb-480e-8593-4632667fc9c3', 'file', v_source);
    raise notice 'PASS  a % job can be queued', v_source;
  end loop;
  begin
    insert into public.import_jobs (user_id, kind, source)
    values ('467ce784-39eb-480e-8593-4632667fc9c3', 'file', 'not-a-source');
    raise notice 'FAIL  an unknown source was accepted';
  exception when check_violation then
    raise notice 'PASS  an unknown source is still refused';
  end;
end $$;

\echo ''
\echo '=== the worker saves for the account it names ==='
insert into public.media_items (id, kind, grp, source, source_id, title)
values ('20000000-0000-0000-0000-0000000000d1', 'book', 'books', '__book_import_job_test', '1', 'Import job test book');

set local role service_role;
do $$
begin
  -- The exact columns bookLibraryRow sends when the worker names the owner.
  insert into public.media_library (user_id, media_item_id, status, progress_unit, rating, note, started_at, finished_at)
  values ('467ce784-39eb-480e-8593-4632667fc9c3', '20000000-0000-0000-0000-0000000000d1', 'finished', 'percent', 4, null, null, now());
  raise notice 'PASS  the worker saves a book for the job''s owner';
  begin
    insert into public.media_library (user_id, media_item_id, status, progress_unit)
    values ('467ce784-39eb-480e-8593-4632667fc9c3', '20000000-0000-0000-0000-0000000000d1', 'planned', 'percent');
    raise notice 'FAIL  the same book was saved twice';
  exception when unique_violation then
    raise notice 'PASS  a retried write is a duplicate (23505), never a second row';
  end;
  begin
    insert into public.media_library (media_item_id, status, progress_unit)
    values ('20000000-0000-0000-0000-0000000000d1', 'planned', 'percent');
    raise notice 'FAIL  a row with no owner was saved';
  exception when not_null_violation then
    raise notice 'PASS  a row with no owner is refused';
  end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select case when count(*) = 1 then 'PASS' else 'FAIL' end || '  the owner sees the imported book'
from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000d1';
do $$
begin
  insert into public.media_library (user_id, media_item_id, status)
  values (gen_random_uuid(), '20000000-0000-0000-0000-0000000000d1', 'planned');
  raise notice 'FAIL  a signed-in client named an owner';
exception when insufficient_privilege then
  raise notice 'PASS  a signed-in client still cannot name an owner';
end $$;
reset role;

rollback;
