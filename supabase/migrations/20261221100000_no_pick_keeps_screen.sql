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
-- Whole-body redefinition (docs/ops/migrations.md) of free_type_default from
-- 20261218100000, its only definition. The one change: the
-- `where u.created_at < r.starts_at` condition is gone. Grants are unchanged
-- and restated.
--
-- Undo: restore the body from 20261218100000.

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
