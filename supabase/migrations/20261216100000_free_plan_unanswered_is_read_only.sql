-- After the 14 days, an account that has not subscribed and has not picked what
-- to keep for free can no longer add or change anything (Savannah, 16 Dec 2026:
-- "the user must be forced to pick one ... after the 14 days is up").
--
-- Until now the database limited only an account that had already picked
-- (20261206150000, 20261207100000, 20261207110000). One that was past its 14
-- days and had answered nothing was left open on purpose, so an iPhone build
-- from before the question existed would not just see every save refused. The
-- apps ask the question and cannot be used until it is answered, but that is
-- the apps' doing, and an old build or a direct call to the API went round it.
-- Now the database holds the same line.
--
-- The three types: 'screen' (movies and TV), 'books' (books and audiobooks),
-- 'games'. Account states, once the rule is on (a row in free_type_rule):
--   * Premium                          everything
--   * inside the 14 days, no pick      everything (unchanged)
--   * picked a type                    that type; the rest read-only (unchanged)
--   * 14 days over, no pick, not Premium   nothing new, nothing changed (NEW)
-- Reading and removing are never refused, so nothing a person saved is lost
-- and they can still see it all, which is what the question needs them to.
--
-- Nobody is affected the moment this merges: with no row in free_type_rule (the
-- rule is off, as it is today) nobody has a trial end, so free_trial_over() is
-- false for everybody and every function below answers as it did. It bites
-- 14 days after somebody writes the rule row, and only for accounts that have
-- neither paid nor picked by then.
--
-- Costs: for an account that has not picked, a write now also asks
-- free_trial_over(). With the rule off that is a read of an empty one-row
-- table; with it on, no account's trial can be over until 14 days after the
-- rule started, so the auth.users lookup is skipped until then. Premium is
-- only asked on the refusal path, as before.
--
-- Not changed here: choose_free_type() (a pick is allowed once the 14 days are
-- over, which is the only way out), my_free_plan(), and the triggers
-- themselves, so this takes no lock on any table. Both redefined functions
-- below are whole bodies, copied from the live definitions of 16 Dec 2026
-- (can_user_track_type from 20261206150000, enforce_screen_tracking from
-- 20261207110000) with only the lines marked NEW added or changed.
--
-- Undo: restore those two bodies and drop free_trial_over().

-- Whether this account's 14 days are over, by the database's clock. False while
-- the rule is off, for an unknown account, and for anybody still inside their
-- 14 days. The same arithmetic as my_free_plan()'s trial_ended. Internal: only
-- other security definer functions call it.
create or replace function public.free_trial_over(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.free_type_rule r
    -- Nobody's 14 days can end before the rule's start plus 14 days, so this
    -- stops the common case before auth.users is touched.
    where r.starts_at + interval '14 days' <= now()
      and exists (
        select 1 from auth.users u
        where u.id = p_user
          and greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
      )
  );
$$;

revoke all on function public.free_trial_over(uuid) from public, anon, authenticated;

-- redefines: can_user_track_type (an account with no pick whose 14 days are over is refused; no ON CONFLICT involved)
create or replace function public.can_user_track_type(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null
    and p_type in ('screen', 'books', 'games')
    and (
      public.is_premium(p_user)
      -- Picked this very type.
      or exists (
        select 1 from public.account_free_type
        where user_id = p_user and free_type = p_type
      )
      -- NEW: not picked anything, and still inside the 14 days (or the rule is
      -- off). One row per account, so "no row" is "has not picked".
      or (
        not exists (select 1 from public.account_free_type where user_id = p_user)
        and not public.free_trial_over(p_user)
      )
    );
$$;

-- redefines: enforce_screen_tracking (an account with no pick whose 14 days are over is refused; no ON CONFLICT involved)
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
  v_choice text;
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
    if v_who is null then
      continue;
    end if;
    -- NEW: what this account picked, if anything.
    select free_type into v_choice from public.account_free_type where user_id = v_who;
    -- The fast path: this account keeps Screen, or has not picked and is still
    -- inside its 14 days (always, while the rule is off). Before, "has not
    -- picked" was enough; now it is only enough until the 14 days are over.
    if v_choice = 'screen' or (v_choice is null and not public.free_trial_over(v_who)) then
      continue;
    end if;
    if public.is_premium(v_who) then
      continue;
    end if;
    raise exception 'screen_read_only'
      using errcode = '42501',
            hint = case when v_choice is null
              then 'The 14 days are over. Pick what to keep for free, or go Premium, to add or change movies and TV.'
              else 'This account keeps another type for free. Movies and TV are read-only without Premium.'
            end;
  end loop;

  if tg_level = 'ROW' then return new; end if;
  return null;
end;
$$;

revoke all on function public.enforce_screen_tracking() from public, anon, authenticated;
