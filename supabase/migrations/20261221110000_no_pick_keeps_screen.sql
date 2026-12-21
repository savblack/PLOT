-- An account that has not picked keeps Movies and TV for free once its 14 days
-- are over, whenever it was created (Savannah, 21 Dec 2026: "if they haven't
-- selected their media type then always default to tv and movies and
-- everything else is read-only"; the rule applies "after the 14 days or if
-- their subscription is cancelled or doesn't renew").
--
-- Before this, only an account created BEFORE free_type_rule.starts_at had the
-- Screen default (20261218100000). An account created after it, with no pick,
-- could track nothing once its 14 days ended until it answered the question,
-- and a subscriber of such an account who cancelled fell into the same state.
--
-- Now free_type_default() answers 'screen' for every account while the rule is
-- on. Nothing else is redefined: can_user_track_type(), enforce_screen_tracking()
-- and my_free_plan() already ask free_type_default() and follow it:
--   * inside the 14 days, and with Premium: everything, as before;
--   * after them (or once Premium has lapsed) with a pick: that pick, as before;
--   * after them with no pick: Movies and TV in full, the rest read-only. NEW
--     for accounts created after the rule started.
-- my_free_plan() then reports 'screen' as the choice from day 15, so the apps
-- do not ask the question; the account may still pick something else with
-- choose_free_type() (no pick row yet, so no 30-day wait) or go Premium.
--
-- Nothing is written to any account. With no row in free_type_rule the answer
-- is still null, as before.
--
-- The question stays. At day 15 an account that has not answered is asked once,
-- "go Premium, or pick what to keep for free", and may dismiss it; dismissing
-- keeps the default. To tell "has not answered" from "answered Movies and TV",
-- my_free_plan() gains one key, `picked`: whether the account has a row of its
-- own. Nothing else in it changes.
--
-- Whole-body redefinitions (docs/ops/migrations.md):
--   * free_type_default from 20261218100000, its only definition. The one change:
--     the `where u.created_at < r.starts_at` condition is gone. Grants are
--     unchanged and restated.
--   * my_free_plan from 20261218100000, its newest. The one change: the `picked`
--     key, marked NEW. Grants are restated.
--
-- Undo: restore both bodies from 20261218100000.

-- redefines: free_type_default (every account defaults to Screen, not only those from before the rule; no ON CONFLICT involved)
create or replace function public.free_type_default(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select 'screen'
  from public.free_type_rule r
  join auth.users u on u.id = p_user;
$$;

revoke all on function public.free_type_default(uuid) from public, anon, authenticated;

-- redefines: my_free_plan (adds a 'picked' key: whether the account has answered; no ON CONFLICT involved)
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
    -- NEW (20261221110000): whether the account has answered, by a row of its own. A
    -- default is not an answer, so the apps can ask the question once.
    'picked', exists (select 1 from public.account_free_type f where f.user_id = u.id),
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
