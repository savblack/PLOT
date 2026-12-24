-- record_account_session after the account is gone. The staging runner rolls
-- back all changes.
begin;
set local role authenticated;
-- A signed-in caller whose profile no longer exists (a deleted account whose
-- sign-in is still open in the app). This id has no profile on Staging.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000d31e","role":"authenticated"}';
do $$
declare v_count integer;
begin
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Test id unexpectedly has a profile';
  end if;
  v_count := public.record_account_session('UTC');
  if v_count is not null then raise exception 'Expected null for a missing profile, got %', v_count; end if;
  raise notice 'PASS  A deleted account gets null, not an error';
end $$;
-- An ordinary signed-in fixture still gets a count.
set local request.jwt.claims = '{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}';
do $$
declare v_count integer;
begin
  v_count := public.record_account_session('UTC');
  if v_count is null or v_count < 1 then raise exception 'Expected a session count, got %', v_count; end if;
  raise notice 'PASS  A live account still gets its session count';
end $$;
rollback;
