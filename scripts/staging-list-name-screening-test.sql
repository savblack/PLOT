-- Screening of list names (20261229100000_screen_list_names.sql).
-- The staging runner rolls back all fixture changes.
begin;

create function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when sqlstate 'PLT01' then
  return true;
end $$;

delete from public.user_custom_lists where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
-- A list named before screening existed, or by a job with nobody signed in.
insert into public.user_custom_lists (user_id, name) values ('467ce784-39eb-480e-8593-4632667fc9c3', 'my onlyfans picks');

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';

do $$
declare
  me constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  v_id uuid;
  n int;
begin
  select count(*) into n from public.user_custom_lists where user_id = me and name = 'my onlyfans picks';
  if n <> 1 then raise exception 'FAIL  a write with nobody signed in was screened'; end if;
  raise notice 'PASS  a write with nobody signed in is not screened';

  insert into public.user_custom_lists (user_id, name) values (me, 'Films about Nazis, and torture porn') returning id into v_id;
  raise notice 'PASS  an ordinary film list name saves, including words only a profile name may not use';

  if not pg_temp.refused(format('insert into public.user_custom_lists (user_id, name) values (%L, %L)', me, 'f.a.g.g.0.t films')) then
    raise exception 'FAIL  a screened list name was created';
  end if;
  raise notice 'PASS  a screened name cannot be created';

  if not pg_temp.refused(format('update public.user_custom_lists set name = %L where id = %L', 'Kill yourself', v_id)) then
    raise exception 'FAIL  a list was renamed to a screened name';
  end if;
  select count(*) into n from public.user_custom_lists where id = v_id and name = 'Films about Nazis, and torture porn';
  if n <> 1 then raise exception 'FAIL  a refused rename changed the list'; end if;
  raise notice 'PASS  a list cannot be renamed to a screened name, and stays as it was';

  update public.user_custom_lists set visibility = 'public' where user_id = me and name = 'my onlyfans picks';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  an existing list could not change its visibility'; end if;
  update public.user_custom_lists set name = 'Weekend picks' where user_id = me and name = 'my onlyfans picks';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  an existing list could not be renamed to something clean'; end if;
  raise notice 'PASS  a list named before screening keeps working and can be renamed';
end $$;

rollback;
