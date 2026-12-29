-- Screening of profile text (20261228140000_screen_profile_text.sql).
-- A signed-in person cannot save a username, display name, bio or link that
-- matches a screened term; everything else about their row still saves.
-- The staging runner rolls back all fixture changes.
begin;

create function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when sqlstate 'PLT01' then
  return true;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';

do $$
declare
  me constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  w text := format('where id = %L', '467ce784-39eb-480e-8593-4632667fc9c3');
  n int;
begin
  raise notice '=== ordinary text still saves ===';
  update public.profiles set display_name = 'Mina Hitchcock', bio = 'Peacock, popcorn and Scunthorpe United.',
    links = '{"instagram":"mina.watches","website":"example.com"}'::jsonb where id = me;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  a clean name, bio and links did not save'; end if;
  raise notice 'PASS  a clean name, bio and links save';

  if pg_temp.refused('update public.profiles set display_name = ''Siriporn the Film Therapist'', username = ''movie-therapist-a1'' ' || w)
     or pg_temp.refused('update public.profiles set bio = ''Only fans of Nolan welcome. Kike recommends. kkk'', links = null ' || w) then
    raise exception 'FAIL  an ordinary name or bio was refused (therapist, Siriporn, only fans, Kike)';
  end if;
  raise notice 'PASS  therapist, Siriporn, "only fans" and Kike are not caught';

  if pg_temp.refused('update public.profiles set bio = ''Horror, torture porn and films about Nazis. Cum laude in film studies.'' ' || w) then
    raise exception 'FAIL  a bio was refused for a word only screened in names';
  end if;
  raise notice 'PASS  a bio may use words that only a name may not';

  raise notice '=== names ===';
  if not pg_temp.refused('update public.profiles set username = ''plot-support'' ' || w) then
    raise exception 'FAIL  a username pretending to be Plot was saved';
  end if;
  raise notice 'PASS  a username pretending to be Plot is refused';

  if not pg_temp.refused('update public.profiles set username = ''f-4-g-g-0-t-99'' ' || w) then
    raise exception 'FAIL  hyphens and look-alike digits hid a term in a username';
  end if;
  raise notice 'PASS  hyphens and look-alike digits do not hide a term';

  if not pg_temp.refused('update public.profiles set display_name = ''Admin'' ' || w) then
    raise exception 'FAIL  the display name Admin was saved';
  end if;
  if not pg_temp.refused('update public.profiles set display_name = ''P0RN queen'' ' || w) then
    raise exception 'FAIL  a sexual display name was saved';
  end if;
  if not pg_temp.refused('update public.profiles set display_name = ''admin1'' ' || w)
     or not pg_temp.refused('update public.profiles set display_name = ''Moderator!'' ' || w)
     or not pg_temp.refused('update public.profiles set display_name = ''adm1n'' ' || w) then
    raise exception 'FAIL  a digit or punctuation beside or inside a word hid it';
  end if;
  raise notice 'PASS  a screened display name is refused, with a digit or punctuation beside or inside it';

  begin
    update public.profiles set bio = 'dm me, onlyfans.com/x' where id = me;
    raise exception 'FAIL  expected a refusal';
  exception when sqlstate 'PLT01' then
    get stacked diagnostics w = pg_exception_detail;
    if w <> 'bio' then raise exception 'FAIL  the refusal names % and not bio', w; end if;
    w := format('where id = %L', me);
  end;
  raise notice 'PASS  the refusal says which field';

  raise notice '=== bio and links ===';
  if not pg_temp.refused('update public.profiles set bio = ''dm me for my OnlyFans'' ' || w) then
    raise exception 'FAIL  a soliciting bio was saved';
  end if;
  if not pg_temp.refused('update public.profiles set bio = ''Kill. Your. Self.'' ' || w) then
    raise exception 'FAIL  punctuation hid a term in a bio';
  end if;
  raise notice 'PASS  a screened bio is refused';

  if not pg_temp.refused('update public.profiles set links = ''{"website":"onlyfans.com/someone"}''::jsonb ' || w) then
    raise exception 'FAIL  a screened link was saved';
  end if;
  raise notice 'PASS  a screened link is refused';

  select display_name into strict w from public.profiles where id = me;
  if w <> 'Siriporn the Film Therapist' then raise exception 'FAIL  a refused save changed the row (%).', w; end if;
  raise notice 'PASS  a refused save leaves the row as it was';

  raise notice '=== the terms are not readable ===';
  begin
    perform 1 from private.screened_terms limit 1;
    raise exception 'FAIL  a signed-in person can read the screened terms';
  exception when insufficient_privilege then
    raise notice 'PASS  a signed-in person cannot read the screened terms';
  end;
end $$;

-- A name saved before screening existed (or by sign-up, with nobody signed in).
reset role;
set local request.jwt.claims = '';
update public.profiles set display_name = 'Admin', bio = 'my onlyfans', username = 'plot-support-a1',
  links = '{"website":"onlyfans.com/x"}'::jsonb where id = '467ce784-39eb-480e-8593-4632667fc9c3';

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';
do $$
declare
  me constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  v text;
begin
  raise notice '=== an account that already has a screened name ===';
  select display_name into strict v from public.profiles where id = me;
  if v <> 'Admin' then raise exception 'FAIL  a write with nobody signed in was screened'; end if;
  raise notice 'PASS  a write with nobody signed in is not screened';

  update public.profiles set timezone = 'Australia/Sydney' where id = me;
  update public.profiles set display_name = 'Admin', bio = 'my onlyfans', username = 'plot-support-a1',
    links = '{"website":"onlyfans.com/x"}'::jsonb, is_public = true where id = me;
  update public.profiles set bio = 'Clean again.' where id = me;
  raise notice 'PASS  its other saves still work, resending the same four fields is not a change, and one can be cleaned up alone';

  if not pg_temp.refused(format('update public.profiles set display_name = ''Moderator'' where id = %L', me)) then
    raise exception 'FAIL  it could change to another screened name';
  end if;
  raise notice 'PASS  it cannot change to another screened name';
end $$;

rollback;
