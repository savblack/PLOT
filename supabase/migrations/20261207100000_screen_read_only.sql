-- "One type is free" for movies and TV (follows 20261206150000, which did
-- books, audiobooks and games). A person who did not subscribe and chose to
-- keep Books or Games for free can still read everything they saved under
-- movies and TV, and can still remove things, but can no longer add or change
-- anything there.
--
-- Who this affects today: nobody. It only ever applies to an account that has
-- a row in account_free_type naming another type, and no screen writes that
-- row yet. For every other account the check is one lookup in a table that is
-- currently empty, and the write goes ahead exactly as before.
--
-- How: one trigger function on the ten tables that hold a person's movie and
-- TV tracking. Triggers, not policies, because some of these tables are also
-- written by security definer functions (shared lists, saved-list import) and
-- by the service role (imports, connected-account pulls), and row security
-- applies to neither.
--
--   * Adding a row (before insert, each row): judged for the signed-in person,
--     or, when nobody is signed in (a background import working for someone),
--     for the row's owner. So a one-off import cannot be used to get round it.
--   * Changing a row (before update, once per statement): judged for the
--     signed-in person only. Background jobs that tidy existing rows are left
--     alone; they act for nobody.
--   * Removing a row is never blocked, and neither is anything another
--     trigger does as a result of a write that was itself allowed.
--   * Premium is never blocked, whatever was chosen earlier.
--
-- The function reads no column by name (it takes user_id out of the row as
-- JSON), so a later column rename or drop on one of these tables cannot make
-- it raise.
--
-- Undo: drop the ten pairs of triggers (they are all named screen_read_only_*).

create or replace function public.enforce_screen_tracking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  -- A write made by another trigger is part of a statement that has already
  -- been judged (or is a removal, which is always allowed). Removing a
  -- watched title, for one, makes a trigger refresh watching_progress; that
  -- refresh must not be what refuses the removal.
  if pg_trigger_depth() > 1 then
    if tg_level = 'ROW' then return new; end if;
    return null;
  end if;

  if v_user is null and tg_level = 'ROW' then
    v_user := nullif(to_jsonb(new) ->> 'user_id', '')::uuid;
  end if;

  -- The fast path, and today the only path: this account keeps Screen, or has
  -- never chosen.
  if v_user is null or not exists (
    select 1 from public.account_free_type
    where user_id = v_user and free_type <> 'screen'
  ) then
    if tg_level = 'ROW' then return new; end if;
    return null;
  end if;

  if public.is_premium(v_user) then
    if tg_level = 'ROW' then return new; end if;
    return null;
  end if;

  raise exception 'screen_read_only'
    using errcode = '42501',
          hint = 'This account keeps another type for free. Movies and TV are read-only without Premium.';
end;
$$;

revoke all on function public.enforce_screen_tracking() from public, anon, authenticated;

-- Creating a trigger briefly locks the table against writes. Fail fast rather
-- than queue behind a long write; the migration then rolls back as a whole.
set lock_timeout = '5s';

do $$
declare
  t text;
begin
  foreach t in array array[
    'history', 'list_items', 'watching_progress', 'watch_events', 'episode_watch_overrides',
    'user_custom_list_items', 'user_favourites', 'user_top_lists', 'private_title_notes', 'reminders'
  ] loop
    execute format('drop trigger if exists screen_read_only_insert on public.%I', t);
    execute format('drop trigger if exists screen_read_only_update on public.%I', t);
    execute format(
      'create trigger screen_read_only_insert before insert on public.%I '
      'for each row execute function public.enforce_screen_tracking()', t);
    execute format(
      'create trigger screen_read_only_update before update on public.%I '
      'for each statement execute function public.enforce_screen_tracking()', t);
  end loop;
end $$;
