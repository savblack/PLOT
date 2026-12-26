-- The staging runner rolls back all fixture changes.
begin;
delete from public.user_custom_lists where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
-- C is made by staging-test-fixtures.sql with created_at now(), so it is inside
-- its 14 days, when every Premium feature is on (20261226100000). Move it past
-- them so it is an ordinary free account here.
update auth.users set created_at = now() - interval '60 days' where id = '6afcff23-4194-4724-af1b-08328ff81f48';
-- And the rule's start too: the 14 days run from the later of the two
-- (on production the rule starts 1 Jan 2027, 20261226100000).
update public.free_type_rule set starts_at = now() - interval '60 days';
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare candidate jsonb;
begin
  if public.premium_extras_on() then raise exception 'Test needs a free fixture past its 14 days'; end if;
  insert into public.user_custom_lists(user_id, name)
    select auth.uid(), 'Ordinary ' || n from generate_series(1,3) n;
  insert into public.user_custom_lists(user_id, name, rules)
    select auth.uid(), 'Smart ' || n, '{"mediaType":"movie"}'::jsonb from generate_series(1,2) n;
  foreach candidate in array array[null::jsonb, '{}'::jsonb] loop
    begin
      insert into public.user_custom_lists(user_id, name, rules) values (auth.uid(), 'Sixth', candidate);
      raise exception 'Sixth list allowed';
    exception when raise_exception then
      if sqlerrm <> 'custom_list_limit_reached' then raise; end if;
    end;
  end loop;
  update public.user_custom_lists set rules = '{"mediaType":"tv"}' where user_id = auth.uid() and name = 'Smart 1';
  if not found then raise exception 'Could not edit at five'; end if;
  raise notice 'PASS  Three ordinary and two smart lists share a cap, edits remain available';
end $$;
rollback;
