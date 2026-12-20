-- Prove 20261220100100: a signed-in person can read their own connection rows
-- on media_integrations and cannot write any column of them, while the
-- server-side paths (service role, security definer functions) still can.
--
--   pnpm run staging:test -- media-integrations-writes
--
-- A owns a row; B is another signed-in person; an anonymous caller is the
-- third viewpoint. One transaction ending in rollback. Failures raise.
\set ON_ERROR_STOP on
begin;

insert into public.media_integrations (id, user_id, provider, display_name, status)
  values ('20000000-0000-0000-0000-0000000000d1', '467ce784-39eb-480e-8593-4632667fc9c3', 'trakt', 'Writes test', 'active');

\echo ''
\echo '=== privileges ==='
do $$
begin
  if has_table_privilege('anon', 'public.media_integrations', 'select')
     or has_table_privilege('anon', 'public.media_integrations', 'insert')
     or has_table_privilege('anon', 'public.media_integrations', 'update')
     or has_table_privilege('anon', 'public.media_integrations', 'delete') then
    raise exception 'FAIL  anon holds a privilege on media_integrations';
  end if;
  if not has_table_privilege('authenticated', 'public.media_integrations', 'select') then
    raise exception 'FAIL  authenticated lost SELECT, so reads and the data export would break';
  end if;
  if has_table_privilege('authenticated', 'public.media_integrations', 'insert')
     or has_table_privilege('authenticated', 'public.media_integrations', 'update')
     or has_table_privilege('authenticated', 'public.media_integrations', 'delete')
     or has_table_privilege('authenticated', 'public.media_integrations', 'truncate') then
    raise exception 'FAIL  authenticated can still write media_integrations';
  end if;
  if exists (select 1 from information_schema.columns c
              where c.table_schema = 'public' and c.table_name = 'media_integrations'
                and (has_column_privilege('authenticated', 'public.media_integrations', c.column_name, 'insert')
                  or has_column_privilege('authenticated', 'public.media_integrations', c.column_name, 'update'))) then
    raise exception 'FAIL  a column of media_integrations is still writable by authenticated';
  end if;
  raise notice 'PASS  authenticated reads and writes nothing it should not; anon holds nothing';
end $$;

\echo ''
\echo '=== A, the owner ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.media_integrations where id = '20000000-0000-0000-0000-0000000000d1';
  if n <> 1 then raise exception 'FAIL  A cannot read their own connection (%)', n; end if;
  select count(*) into n from (select id, provider, display_name, status, last_sync_at, last_error, created_at,
                                      plex_account, plex_servers, selected_server
                                 from public.media_integrations) s;
  raise notice 'PASS  A reads their own connection with the columns the apps select';
end $$;
do $$
begin
  update public.media_integrations set status = 'disabled' where id = '20000000-0000-0000-0000-0000000000d1';
  raise exception 'FAIL  A updated status';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot update status';
end $$;
do $$
begin
  update public.media_integrations set selected_server = '{"uri":"http://example.invalid"}'::jsonb
   where id = '20000000-0000-0000-0000-0000000000d1';
  raise exception 'FAIL  A updated selected_server';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot update selected_server';
end $$;
do $$
begin
  update public.media_integrations set trakt_token_ciphertext = 'x' where id = '20000000-0000-0000-0000-0000000000d1';
  raise exception 'FAIL  A updated a token column';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot update a token column';
end $$;
do $$
begin
  insert into public.media_integrations (user_id, provider, display_name, status)
    values ('467ce784-39eb-480e-8593-4632667fc9c3', 'simkl', 'Self made', 'active');
  raise exception 'FAIL  A inserted a connection';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot insert a connection';
end $$;
do $$
begin
  delete from public.media_integrations where id = '20000000-0000-0000-0000-0000000000d1';
  raise exception 'FAIL  A deleted a connection';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot delete a connection';
end $$;

\echo ''
\echo '=== B, someone else ==='
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.media_integrations where id = '20000000-0000-0000-0000-0000000000d1';
  if n <> 0 then raise exception 'FAIL  B can read A''s connection'; end if;
  raise notice 'PASS  B cannot read A''s connection';
end $$;

\echo ''
\echo '=== anonymous ==='
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
begin
  perform 1 from public.media_integrations;
  raise exception 'FAIL  anonymous read media_integrations';
exception when insufficient_privilege then
  raise notice 'PASS  an anonymous caller cannot read media_integrations';
end $$;

\echo ''
\echo '=== the server side still writes ==='
reset role;
set local role service_role;
do $$
declare n int;
begin
  update public.media_integrations set last_error = 'server write' where id = '20000000-0000-0000-0000-0000000000d1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  service_role could not update'; end if;
  raise notice 'PASS  service_role still updates';
end $$;

rollback;
