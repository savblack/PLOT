-- Prove 20261220100200: new share keys are long and random, and keys that were
-- already shared (12 characters) still resolve.
--
--   pnpm run staging:test -- invite-key-length
--
-- A owns a list that has an old 12 character invite key. One transaction ending
-- in rollback. Failures raise, so the runner exits non-zero.
\set ON_ERROR_STOP on
begin;

\echo ''
\echo '=== generation ==='
do $$
declare k1 text; k2 text;
begin
  k1 := public.new_watch_together_link_key();
  k2 := public.new_watch_together_link_key();
  if length(k1) < 24 or k1 !~ '^[0-9a-f]+$' then raise exception 'FAIL  key is too short or not hex: %', k1; end if;
  if k1 = k2 then raise exception 'FAIL  two keys were identical'; end if;
  raise notice 'PASS  new keys are % hex characters and differ', length(k1);
end $$;
do $$
begin
  if has_function_privilege('anon', 'public.new_watch_together_link_key()', 'execute')
     or has_function_privilege('authenticated', 'public.new_watch_together_link_key()', 'execute') then
    raise exception 'FAIL  clients can call the key generator';
  end if;
  raise notice 'PASS  the generator is still not callable by clients';
end $$;

\echo ''
\echo '=== an old key keeps working ==='
insert into public.user_custom_lists (id, user_id, name)
  values ('20000000-0000-0000-0000-0000000000c1', '467ce784-39eb-480e-8593-4632667fc9c3', 'Invite key test');
insert into public.user_custom_list_invites (list_id, invite_key, created_by)
  values ('20000000-0000-0000-0000-0000000000c1', 'abcdef012345', '467ce784-39eb-480e-8593-4632667fc9c3');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare n int;
begin
  select count(*) into n from public.list_invite_preview('abcdef012345');
  if n <> 1 then raise exception 'FAIL  an existing 12 character key no longer resolves (%)', n; end if;
  select count(*) into n from public.list_invite_preview('abcdef012346');
  if n <> 0 then raise exception 'FAIL  a wrong key resolved'; end if;
  raise notice 'PASS  a 12 character key shared before the change still resolves, a near miss does not';
end $$;
reset role;

\echo ''
\echo '=== reset gives a long key, and retires the old one ==='
set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
select set_config('test.new_key', public.reset_list_invite('20000000-0000-0000-0000-0000000000c1'), true);
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
do $$
declare k text; n int;
begin
  k := current_setting('test.new_key');
  if length(k) < 24 then raise exception 'FAIL  reset returned a short key: %', k; end if;
  select count(*) into n from public.list_invite_preview(k);
  if n <> 1 then raise exception 'FAIL  the new key does not resolve'; end if;
  select count(*) into n from public.list_invite_preview('abcdef012345');
  if n <> 0 then raise exception 'FAIL  the retired key still resolves'; end if;
  raise notice 'PASS  reset returns a % character key that resolves and retires the old one', length(k);
end $$;

rollback;
