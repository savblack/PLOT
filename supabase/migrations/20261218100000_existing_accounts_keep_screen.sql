-- Accounts that exist when the free-plan rule starts keep Movies and TV for free
-- (Savannah, 18 Dec 2026: "give existing users access to movies and tv like
-- that's their free choice").
--
-- Before this, every account with no pick would meet the question after its 14
-- days. Now an account created BEFORE free_type_rule.starts_at is treated as
-- having already picked Screen (movies and TV):
--   * during its 14 days (a fresh 14 from the start, as before) everything is
--     open, so it can try books, games and anime;
--   * after them Screen stays free and the rest is read-only, and it is never
--     asked the question, because my_free_plan() reports 'screen' as its choice
--     (from day 15 only: during the 14 days it reports no choice and the apps
--     show everything, as for anyone on trial);
--   * it can still go Premium, or pick something else with choose_free_type()
--     (no pick row yet, so no 30-day wait; the 14 days must be over, as ever).
-- An account created after the rule starts is unchanged: 14 days, then the
-- question.
--
-- Nothing is written to any account. The default is worked out on read from
-- auth.users.created_at and the rule's start, so there is nothing to
-- backfill, nothing to undo, and an old iPhone build that cannot ask the
-- question still works for every existing account.
--
-- Inert while free_type_rule has no row (production today): free_type_default()
-- answers null and every redefined function behaves exactly as before.
--
-- Whole-body redefinitions (docs/ops/migrations.md): can_user_track_type (from
-- 20261216110000), enforce_screen_tracking (from 20261216100000) and
-- my_free_plan (from 20261213100000). Each change is marked NEW. No table,
-- constraint or ON CONFLICT target is touched.
--
-- Undo: restore those three bodies and drop free_type_default().

-- What an account is treated as having picked when it has picked nothing:
-- 'screen' for one that existed before the rule started, otherwise null. Null
-- while the rule is off. Internal: only other security definer functions call it.
create or replace function public.free_type_default(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select 'screen'
  from public.free_type_rule r
  join auth.users u on u.id = p_user
  where u.created_at < r.starts_at;
$$;

revoke all on function public.free_type_default(uuid) from public, anon, authenticated;

-- redefines: can_user_track_type (an account that existed before the rule keeps Screen after its 14 days; no ON CONFLICT involved)
create or replace function public.can_user_track_type(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null
    and p_type in ('screen', 'books', 'games', 'anime')
    and (
      public.is_premium(p_user)
      -- Picked this very type.
      or exists (
        select 1 from public.account_free_type
        where user_id = p_user and free_type = p_type
      )
      -- Not picked anything: inside the 14 days (or the rule is off), or past
      -- them with the Screen default of an account that existed before the
      -- rule (NEW). One row per account, so "no row" is "has not picked".
      or (
        not exists (select 1 from public.account_free_type where user_id = p_user)
        and (
          not public.free_trial_over(p_user)
          -- NEW. coalesce: no default is "not equal", not "unknown", or the whole
          -- answer would be null and `not can_track_type()` would be null too.
          or coalesce(public.free_type_default(p_user) = p_type, false)
        )
      )
    );
$$;

revoke all on function public.can_user_track_type(uuid, text) from public, anon, authenticated;
grant execute on function public.can_user_track_type(uuid, text) to service_role;

-- redefines: enforce_screen_tracking (an account that existed before the rule keeps Screen after its 14 days; no ON CONFLICT involved)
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
    -- What this account picked, if anything.
    select free_type into v_choice from public.account_free_type where user_id = v_who;
    -- The fast path: this account keeps Screen, or has not picked and is still
    -- inside its 14 days (always, while the rule is off).
    if v_choice = 'screen' or (v_choice is null and not public.free_trial_over(v_who)) then
      continue;
    end if;
    -- NEW: past the 14 days with nothing picked, an account that existed before
    -- the rule keeps Screen. Only reached once the 14 days are over, so
    -- auth.users is read at most once more, by primary key.
    if v_choice is null and public.free_type_default(v_who) = 'screen' then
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

-- redefines: my_free_plan (reports Screen as the choice of an account that existed before the rule; no ON CONFLICT involved)
create or replace function public.my_free_plan()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    -- NEW: the Screen default for an account that existed before the rule, so
    -- the apps never ask it the question. The row, when there is one, wins.
    -- Only once the 14 days are over: the apps read a set free_type as "this
    -- is all they keep" and would lock books, games and anime during the 14 days.
    'free_type', coalesce(
      (select f.free_type from public.account_free_type f where f.user_id = u.id),
      (
        select public.free_type_default(u.id)
        from public.free_type_rule r
        where greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
      )
    ),
    'premium', public.is_premium(u.id),
    -- When the choice may next be changed (30 days after it was made), and
    -- whether that moment has come, by this clock. NEW: with no pick, the
    -- Screen default may be changed once the 14 days are over.
    'can_change_at', coalesce(
      (select f.chosen_at + interval '30 days' from public.account_free_type f where f.user_id = u.id),
      case when public.free_type_default(u.id) is not null
        then (select greatest(u.created_at, r.starts_at) + interval '14 days' from public.free_type_rule r)
      end
    ),
    -- Never while the rule is off: choose_free_type() would refuse it.
    'can_change', coalesce(
      (
        select f.chosen_at + interval '30 days' <= now() and exists (select 1 from public.free_type_rule)
        from public.account_free_type f where f.user_id = u.id
      ),
      -- NEW: no pick yet, so no 30-day wait; only the 14 days.
      public.free_type_default(u.id) is not null and coalesce((
        select greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
        from public.free_type_rule r
      ), false),
      false
    ),
    'trial_ends_at', (
      select greatest(u.created_at, r.starts_at) + interval '14 days'
      from public.free_type_rule r
    ),
    -- Judged here, by this clock: a phone whose own clock is wrong must not
    -- ask early (every answer would be refused) or late.
    'trial_ended', coalesce((
      select greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
      from public.free_type_rule r
    ), false)
  )
  from auth.users u
  where u.id = auth.uid();
$$;

revoke all on function public.my_free_plan() from public, anon;
grant execute on function public.my_free_plan() to authenticated;
