-- Prove 20261221100000: a signed-in person can read the non-secret columns of
-- their own media_integrations row, is refused (permission denied) on every
-- secret column and on select *, and the service role still reads everything.
--
--   pnpm run staging:test -- media-integrations-read
--
-- A owns a row; B is another signed-in person; an anonymous caller is the
-- third viewpoint. One transaction ending in rollback. Failures raise.
\set ON_ERROR_STOP on
begin;

insert into public.media_integrations (id, user_id, provider, display_name, status, trakt_token_ciphertext, trakt_token_iv, auth_pin_code)
  values ('20000000-0000-0000-0000-0000000000e1', '467ce784-39eb-480e-8593-4632667fc9c3', 'trakt', 'Read test', 'active', 'cipher', 'iv', '1234');

\echo ''
\echo '=== privileges ==='
do $$
declare c text;
begin
  if has_table_privilege('anon', 'public.media_integrations', 'select') then
    raise exception 'FAIL  anon can select media_integrations';
  end if;
  if has_table_privilege('authenticated', 'public.media_integrations', 'select') then
    raise exception 'FAIL  authenticated still holds table-wide SELECT';
  end if;
  foreach c in array array['id','user_id','provider','display_name','status','last_sync_at','last_error','created_at','selected_server','plex_account'] loop
    if not has_column_privilege('authenticated', 'public.media_integrations', c, 'select') then
      raise exception 'FAIL  authenticated cannot read %, the apps need it', c;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns k
              where k.table_schema = 'public' and k.table_name = 'media_integrations'
                and k.column_name ~ '(token_ciphertext|token_iv|refresh_|pkce|auth_pin|device_token_hash)'
                and has_column_privilege('authenticated', 'public.media_integrations', k.column_name, 'select')) then
    raise exception 'FAIL  authenticated can read a secret column';
  end if;
  raise notice 'PASS  authenticated reads only the non-secret columns; anon holds nothing';
end $$;

\echo ''
\echo '=== A, the owner ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from (select id, user_id, provider, display_name, status, last_sync_at, last_error, created_at,
                                      plex_account, plex_servers, selected_server
                                 from public.media_integrations
                                where id = '20000000-0000-0000-0000-0000000000e1') s;
  if n <> 1 then raise exception 'FAIL  A cannot read their own connection (%)', n; end if;
  raise notice 'PASS  A reads their own connection with the columns the apps select';
end $$;
do $$
begin
  perform trakt_token_ciphertext from public.media_integrations;
  raise exception 'FAIL  A read the Trakt token ciphertext';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot read trakt_token_ciphertext';
end $$;
do $$
begin
  perform trakt_token_iv from public.media_integrations;
  raise exception 'FAIL  A read the Trakt token iv';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot read trakt_token_iv';
end $$;
do $$
begin
  perform auth_pin_code from public.media_integrations;
  raise exception 'FAIL  A read the login PIN';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot read auth_pin_code';
end $$;
do $$
begin
  perform simkl_token_ciphertext, plex_token_ciphertext, device_token_hash from public.media_integrations;
  raise exception 'FAIL  A read another secret column';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot read simkl, plex or device token columns';
end $$;
do $$
begin
  perform * from public.media_integrations;
  raise exception 'FAIL  A ran select * on media_integrations';
exception when insufficient_privilege then
  raise notice 'PASS  A cannot select *';
end $$;

\echo ''
\echo '=== B, someone else ==='
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.media_integrations where id = '20000000-0000-0000-0000-0000000000e1';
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
  perform id from public.media_integrations;
  raise exception 'FAIL  anonymous read media_integrations';
exception when insufficient_privilege then
  raise notice 'PASS  an anonymous caller cannot read media_integrations';
end $$;

\echo ''
\echo '=== the server side still reads everything ==='
reset role;
set local role service_role;
do $$
declare t text; p text;
begin
  select trakt_token_ciphertext, auth_pin_code into t, p from public.media_integrations
   where id = '20000000-0000-0000-0000-0000000000e1';
  if t is distinct from 'cipher' or p is distinct from '1234' then
    raise exception 'FAIL  service_role could not read the secret columns';
  end if;
  perform * from public.media_integrations where id = '20000000-0000-0000-0000-0000000000e1';
  raise notice 'PASS  service_role still reads every column';
end $$;

rollback;
