-- Prove the five policies rewritten in 20261220100000 still do their job and
-- no longer call auth.uid() bare.
--
--   pnpm run staging:test -- policy-initplan
--
-- A owns rows; B is another signed-in person; an anonymous caller is the third
-- viewpoint. One transaction ending in rollback, so Staging is unchanged
-- whether this passes or dies. Failures raise, so the runner exits non-zero.
\set ON_ERROR_STOP on
begin;

-- With no rule row every type is open, so the can_track_media_item() check in
-- the media_library policies passes and only the owner check is under test.
delete from public.free_type_rule;
insert into public.media_items (id, kind, grp, source, source_id, title) values
  ('20000000-0000-0000-0000-0000000000e1', 'book', 'books', '__initplan_test', '1', 'Initplan test book'),
  ('20000000-0000-0000-0000-0000000000e3', 'book', 'books', '__initplan_test', '2', 'Initplan test book two');
insert into public.media_library (user_id, media_item_id, status)
  values ('467ce784-39eb-480e-8593-4632667fc9c3', '20000000-0000-0000-0000-0000000000e1', 'planned');
insert into public.import_jobs (id, user_id, kind, source)
  values ('20000000-0000-0000-0000-0000000000e2', '467ce784-39eb-480e-8593-4632667fc9c3', 'connection', 'trakt');

\echo ''
\echo '=== no bare auth.uid() is left ==='
do $$
declare bad text;
begin
  select string_agg(tablename || '.' || policyname, ', ') into bad
    from pg_policies
   where schemaname = 'public'
     and tablename in ('media_library', 'import_jobs')
     and ((coalesce(qual, '') ~ 'auth\.uid\(\)' and coalesce(qual, '') !~* 'select auth\.uid\(\)')
       or (coalesce(with_check, '') ~ 'auth\.uid\(\)' and coalesce(with_check, '') !~* 'select auth\.uid\(\)'));
  if bad is not null then raise exception 'FAIL  bare auth.uid() in: %', bad; end if;
  raise notice 'PASS  media_library and import_jobs policies wrap auth.uid()';
end $$;
do $$
begin
  if not exists (select 1 from pg_policies where policyname = 'media_library_insert'
                   and with_check ilike '%can_track_media_item%')
     or not exists (select 1 from pg_policies where policyname = 'media_library_update'
                   and with_check ilike '%can_track_media_item%') then
    raise exception 'FAIL  the can_track_media_item check was lost';
  end if;
  raise notice 'PASS  the can_track_media_item check is still in the insert and update policies';
end $$;

\echo ''
\echo '=== A, the owner ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000e1';
  if n <> 1 then raise exception 'FAIL  A cannot read their own library row (%)', n; end if;
  select count(*) into n from public.import_jobs where id = '20000000-0000-0000-0000-0000000000e2';
  if n <> 1 then raise exception 'FAIL  A cannot read their own import job (%)', n; end if;
  update public.media_library set status = 'in_progress' where media_item_id = '20000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  A cannot update their own row'; end if;
  raise notice 'PASS  A reads and updates their own rows';
end $$;
do $$
begin
  insert into public.media_library (media_item_id, status) values ('20000000-0000-0000-0000-0000000000e3', 'planned');
  raise notice 'PASS  A inserts a row for themselves';
end $$;
do $$
begin
  insert into public.media_library (user_id, media_item_id, status)
    values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '20000000-0000-0000-0000-0000000000e1', 'planned');
  raise exception 'FAIL  A wrote a row owned by B';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot write a row owned by B';
end $$;
do $$
declare n int;
begin
  delete from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000e3';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  A cannot delete their own row'; end if;
  raise notice 'PASS  A deletes their own row';
end $$;

\echo ''
\echo '=== B, someone else ==='
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000e1';
  if n <> 0 then raise exception 'FAIL  B can read A''s library row'; end if;
  select count(*) into n from public.import_jobs where id = '20000000-0000-0000-0000-0000000000e2';
  if n <> 0 then raise exception 'FAIL  B can read A''s import job'; end if;
  update public.media_library set status = 'dropped' where media_item_id = '20000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL  B updated A''s row'; end if;
  delete from public.media_library where media_item_id = '20000000-0000-0000-0000-0000000000e1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL  B deleted A''s row'; end if;
  raise notice 'PASS  B cannot read, update or delete A''s rows';
end $$;
do $$
begin
  insert into public.media_library (user_id, media_item_id, status)
    values ('467ce784-39eb-480e-8593-4632667fc9c3', '20000000-0000-0000-0000-0000000000e3', 'planned');
  raise exception 'FAIL  B wrote a row owned by A';
exception when insufficient_privilege then
  raise notice 'PASS  B cannot write a row owned by A';
end $$;

\echo ''
\echo '=== anonymous ==='
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare n int;
begin
  begin
    select count(*) into n from public.media_library;
    if n <> 0 then raise exception 'FAIL  anonymous read media_library rows'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.import_jobs;
    if n <> 0 then raise exception 'FAIL  anonymous read import_jobs rows'; end if;
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS  an anonymous caller sees nothing';
end $$;

rollback;
