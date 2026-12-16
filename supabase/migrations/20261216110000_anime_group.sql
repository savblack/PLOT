-- Anime (with manga) as a fourth group (Savannah, 16 Dec 2026).
--
-- Plot gets a group called 'anime' that holds two kinds, 'anime' and 'manga',
-- both from AniList. Movies and TV (anime that TMDB already has included) stay
-- in 'screen'. After the 14 days a person keeps one group free: screen, books,
-- games or anime.
--
-- Additive and inert for what exists: every existing row still satisfies the
-- widened checks, nothing is rewritten, and no account's access changes. The
-- apps do not offer the group until the feature switch is turned on.
--   * media_items.kind gains 'anime' and 'manga'; media_items.grp gains 'anime'.
--   * media_library.progress_unit gains 'episodes' and 'chapters'.
--   * account_free_type.free_type gains 'anime'.
--   * can_user_track_type() and choose_free_type() accept 'anime'.
--   * media_anime and media_manga: one extension row per catalog item, public
--     read, no client writes (the catalog edge function writes them with the
--     service role), the same as media_game.
--
-- Not changed: enforce_screen_tracking() only judges movies and TV, and
-- can_track_media_item() asks can_track_type(grp), so 'anime' flows through it.
--
-- Widening a check constraint means dropping and re-adding it, which scans the
-- table once under a brief lock. media_items and media_library hold only what
-- people have saved from the new catalog, account_free_type one row per account
-- that picked. lock_timeout makes this fail fast and roll back rather than
-- queue behind anything.
--
-- Undo: restore the older constraint lists and the two older function bodies
-- (20261213100000 choose_free_type, 20261216100000 can_user_track_type), and
-- drop media_anime and media_manga.

set lock_timeout = '5s';

-- The constraint names are Postgres's defaults for an inline column check:
-- <table>_<column>_check.
alter table public.media_items drop constraint if exists media_items_kind_check;
alter table public.media_items
  add constraint media_items_kind_check
  check (kind in ('book', 'audiobook', 'game', 'anime', 'manga'));

alter table public.media_items drop constraint if exists media_items_grp_check;
alter table public.media_items
  add constraint media_items_grp_check
  check (grp in ('books', 'games', 'anime'));

alter table public.media_library drop constraint if exists media_library_progress_unit_check;
alter table public.media_library
  add constraint media_library_progress_unit_check
  check (progress_unit is null or progress_unit in ('percent', 'minutes', 'hours', 'episodes', 'chapters'));

alter table public.account_free_type drop constraint if exists account_free_type_free_type_check;
alter table public.account_free_type
  add constraint account_free_type_free_type_check
  check (free_type in ('screen', 'books', 'games', 'anime'));

create table if not exists public.media_anime (
  media_item_id  uuid primary key references public.media_items (id) on delete cascade,
  format         text,
  episodes       integer,
  duration_min   integer,
  season         text,
  season_year    integer,
  studios        text[] not null default '{}',
  airing_status  text
);

create table if not exists public.media_manga (
  media_item_id     uuid primary key references public.media_items (id) on delete cascade,
  format            text,
  chapters          integer,
  volumes           integer,
  publishing_status text
);

alter table public.media_anime enable row level security;
alter table public.media_manga enable row level security;

create policy media_anime_read on public.media_anime for select to anon, authenticated using (true);
create policy media_manga_read on public.media_manga for select to anon, authenticated using (true);

revoke all on public.media_anime, public.media_manga from anon, authenticated;
grant select on public.media_anime, public.media_manga to anon, authenticated;

-- Whole body of 20261216100000's can_user_track_type, with only 'anime' added
-- to the list of groups (marked NEW).
-- redefines: can_user_track_type (adds 'anime' to the groups it accepts; no ON CONFLICT involved)
create or replace function public.can_user_track_type(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_user is not null
    and p_type in ('screen', 'books', 'games', 'anime') -- NEW: 'anime'
    and (
      public.is_premium(p_user)
      -- Picked this very type.
      or exists (
        select 1 from public.account_free_type
        where user_id = p_user and free_type = p_type
      )
      -- Not picked anything, and still inside the 14 days (or the rule is
      -- off). One row per account, so "no row" is "has not picked".
      or (
        not exists (select 1 from public.account_free_type where user_id = p_user)
        and not public.free_trial_over(p_user)
      )
    );
$$;

-- Grants are kept by create or replace; restated so this file is the whole
-- truth about who may call it.
revoke all on function public.can_user_track_type(uuid, text) from public, anon, authenticated;
grant execute on function public.can_user_track_type(uuid, text) to service_role;

-- Whole body of 20261213100000's choose_free_type, with only 'anime' added to
-- the accepted types (marked NEW).
-- redefines: choose_free_type (adds 'anime' to the types it accepts; the ON CONFLICT (user_id) target is unchanged)
create or replace function public.choose_free_type(p_type text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_type text;
  v_made integer;
  v_ends timestamptz;
  v_chosen timestamptz;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if p_type is null or p_type not in ('screen', 'books', 'games', 'anime') then -- NEW: 'anime'
    raise exception 'invalid_free_type' using errcode = '22023';
  end if;

  -- Not before the 14 days are over, and not at all while the rule is off.
  select greatest(u.created_at, r.starts_at) + interval '14 days' into v_ends
  from auth.users u, public.free_type_rule r
  where u.id = v_user;
  if v_ends is null or v_ends > now() then
    raise exception 'free_type_too_early' using errcode = 'P0001';
  end if;

  insert into public.account_free_type (user_id, free_type)
  values (v_user, p_type)
  on conflict (user_id) do nothing;
  get diagnostics v_made = row_count;

  select free_type, chosen_at into v_type, v_chosen
  from public.account_free_type where user_id = v_user;
  if v_type is distinct from p_type then
    if v_chosen > now() - interval '30 days' then
      raise exception 'free_type_already_chosen' using errcode = 'P0001';
    end if;
    -- Only if nobody changed it in the meantime (another tab, the other app).
    update public.account_free_type
    set free_type = p_type, chosen_at = now()
    where user_id = v_user and chosen_at = v_chosen;
    get diagnostics v_made = row_count;
    if v_made = 0 then
      raise exception 'free_type_already_chosen' using errcode = 'P0001';
    end if;
  end if;
  return v_made = 1;
end;
$$;

revoke all on function public.choose_free_type(text) from public, anon;
grant execute on function public.choose_free_type(text) to authenticated;
