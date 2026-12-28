-- Proof that the watchlist's row is named 'Watchlist' and the old name cannot
-- come back (20261228100000).
--
--   pnpm run staging:test -- watchlist-name
--
-- Each check raises when it fails: the runner goes red only on an error.
-- It ends in rollback, so Staging is unchanged whether it passes or dies.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set A_CLAIMS '''{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}'''

begin;
set local request.jwt.claims = '{"role":"service_role"}';

do $$
declare
  a constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  named text;
begin
  if exists (select 1 from public.lists where name = 'My List') then
    raise exception 'a row is still named My List';
  end if;
  raise notice 'PASS  no row is still named My List';

  select string_agg(p.proname, ', ') into named
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosrc like '%My List%' and p.proname <> 'lists_keep_watchlist_name';
  if named is not null then
    raise exception 'these functions still name My List: %', named;
  end if;
  raise notice 'PASS  no function in public still reads My List';

  -- Someone with no list: older code creating 'My List' gets a 'Watchlist'.
  delete from public.lists where user_id = a;
end $$;

-- As the person, the way code that still creates 'My List' does it.
set local role authenticated; set local request.jwt.claims = :A_CLAIMS;
do $$
declare
  made text;
begin
  insert into public.lists (user_id, name, is_public) values (auth.uid(), 'My List', false) returning name into made;
  if made is distinct from 'Watchlist' then
    raise exception 'a new list written as My List was saved as %', made;
  end if;
  raise notice 'PASS  a new list written as My List is saved as Watchlist';

  -- Someone who has a watchlist: the same write is an ordinary conflict.
  begin
    insert into public.lists (user_id, name, is_public) values (auth.uid(), 'My List', false);
    raise exception 'a second list was created beside the watchlist';
  exception when unique_violation then
    raise notice 'PASS  a second list is refused with the ordinary unique-key conflict';
  end;

  if (select count(*) from public.lists where user_id = auth.uid()) <> 1 then
    raise exception 'the person does not have exactly one list';
  end if;
  raise notice 'PASS  the person has exactly one list, named Watchlist';
end $$;

rollback;
\echo ''
\echo 'rolled back'
