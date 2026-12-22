-- The staging runner rolls back all fixture changes.
begin;
delete from public.user_custom_lists where user_id = '6afcff23-4194-4724-af1b-08328ff81f48';
set local role authenticated;
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare candidate jsonb;
begin
  if public.is_premium() then raise exception 'Test needs a free fixture'; end if;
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
