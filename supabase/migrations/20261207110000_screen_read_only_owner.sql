-- Follows 20261207100000 (movies and TV are read-only for an account that
-- keeps Books or Games). One gap closed: a row added FOR somebody else.
--
-- A shared list's items carry the list owner's user_id, and
-- add_shared_list_item lets a collaborator add them. Until now only the
-- person adding was judged, so a collaborator who can track movies and TV
-- could keep adding to a list whose owner cannot. Now a new row is judged
-- for the person adding it AND for the account it is written to; either
-- being read-only refuses it.
--
-- This is the whole function again, as create or replace requires. Against
-- 20261207100000 the only change is in how a new row picks who to judge:
-- before, the row's owner was looked at only when the service role was
-- writing; now it is looked at whenever there is a caller (a signed-in
-- person or the service role). Everything else is line for line the same:
-- the trigger-depth pass, the statement-level update rule, "no caller is
-- never judged", Premium, and the error. The triggers themselves are not
-- touched, so this takes no lock on any table.
--
-- Still nobody is affected today: it needs a row in account_free_type naming
-- another type, and no screen writes one yet.

create or replace function public.enforce_screen_tracking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_owner uuid;
  v_who uuid;
begin
  -- A write made by another trigger is part of a statement that has already
  -- been judged (or is a removal, which is always allowed). Removing a
  -- watched title, for one, makes a trigger refresh watching_progress; that
  -- refresh must not be what refuses the removal.
  if pg_trigger_depth() > 1 then
    if tg_level = 'ROW' then return new; end if;
    return null;
  end if;

  -- The account a new row is written to, when somebody is asking: a signed-in
  -- person or the service role. A migration, the SQL editor or a restore
  -- carries no caller and is never judged.
  if tg_level = 'ROW' and (v_user is not null or auth.role() = 'service_role') then
    v_owner := nullif(to_jsonb(new) ->> 'user_id', '')::uuid;
    -- The usual case: somebody saving their own row. Ask once, not twice.
    if v_owner = v_user then v_owner := null; end if;
  end if;

  foreach v_who in array array[v_user, v_owner] loop
    -- The fast path, and today the only path: this account keeps Screen, or
    -- has never chosen.
    if v_who is null or not exists (
      select 1 from public.account_free_type
      where user_id = v_who and free_type <> 'screen'
    ) then
      continue;
    end if;
    if public.is_premium(v_who) then
      continue;
    end if;
    raise exception 'screen_read_only'
      using errcode = '42501',
            hint = 'This account keeps another type for free. Movies and TV are read-only without Premium.';
  end loop;

  if tg_level = 'ROW' then return new; end if;
  return null;
end;
$$;

revoke all on function public.enforce_screen_tracking() from public, anon, authenticated;
