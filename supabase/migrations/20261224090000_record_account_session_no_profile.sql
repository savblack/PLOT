-- record_account_session counts a signed-in visit. After someone deletes their
-- account, the app can still be holding their sign-in for a moment (the page
-- that called delete-account is still open, or a second tab is). Its next
-- visit check then reached a profile that no longer exists and raised
-- profile_not_found, which the browser shows as a failed request (QA pass of
-- 22 Dec 2026, docs/qa/test-pass-2026-12-22-web.md item 19).
--
-- There is nothing to count for an account that is gone, so the function now
-- returns null instead of raising, for no profile and for no signed-in caller.
-- packages/core/accountSession.js already treats null as "no count".
--
-- Whole body from production's live definition (pg_get_functiondef on
-- 24 Dec 2026, identical to 20261116120000). The only change is the two
-- raise lines becoming return null. Grants are unchanged: create or replace
-- keeps them (authenticated only; anon revoked in 20261117090000).
create or replace function public.record_account_session(p_timezone text default 'UTC')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := now();
  v_timezone text := 'UTC';
  v_count integer;
  v_last timestamptz;
begin
  if auth.uid() is null then return null; end if;
  if exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    v_timezone := p_timezone;
  end if;
  select session_count, last_session_at into v_count, v_last
    from public.profiles where id = auth.uid() for update;
  if not found then return null; end if;
  if v_last is null or v_now - v_last >= interval '30 minutes'
    or (v_last at time zone v_timezone)::date <> (v_now at time zone v_timezone)::date then
    v_count := v_count + 1;
    update public.profiles set session_count = v_count, last_session_at = v_now where id = auth.uid();
  end if;
  return v_count;
end;
$$;
