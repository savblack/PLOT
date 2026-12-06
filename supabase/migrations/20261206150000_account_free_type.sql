-- Stage C/D: "one type is free, combining types is Premium" (Savannah, 5 and
-- 6 Dec 2026). When the 14-day trial ends a person is asked to subscribe to
-- keep every type; otherwise they pick the one type they want to keep
-- tracking and stay free. The other types become read-only. Nothing is ever
-- taken out of their library.
--
-- The three types: 'screen' (movies and TV), 'books' (books and audiobooks),
-- 'games'.
--
-- Additive, and nothing changes for anyone today:
--   * one new table, account_free_type, holding that one choice. It is its
--     own table, not a column on profiles, so no existing table, grant or
--     policy on live data is touched.
--   * choose_free_type(): the only way to write it. The first choice stands;
--     whether a person may change it later is not decided yet, so this does
--     not allow it (asking again for the same type is fine).
--   * can_track_type(): Premium tracks everything; a person who has chosen
--     tracks that type; a person who has NOT chosen is not restricted. That
--     last rule is what keeps today's accounts exactly as they are: nobody
--     has a trial end yet, so nobody has been asked. The trial-end flow will
--     tighten it when it ships.
--   * media_library (books, audiobooks, games; no screen reaches it yet): a
--     row can be added or changed only for a type the person may track. They
--     can always read and remove their own rows.
--
-- Not here, on purpose: the movie and TV tables (history, list_items,
-- watching_progress) are not restricted. Someone who keeps Books or Games
-- can still write to them until that is built and tested separately; those
-- tables carry every live user's data.

create table if not exists public.account_free_type (
  user_id    uuid not null references auth.users (id) on delete cascade,
  free_type  text not null check (free_type in ('screen', 'books', 'games')),
  chosen_at  timestamptz not null default now(),
  primary key (user_id)
);

alter table public.account_free_type enable row level security;

create policy account_free_type_select on public.account_free_type
  for select to authenticated using (user_id = (select auth.uid()));

-- Read your own row; write nothing. Writes go through choose_free_type().
revoke all on public.account_free_type from public, anon, authenticated;
grant select on public.account_free_type to authenticated;

create or replace function public.choose_free_type(p_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_type text;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if p_type is null or p_type not in ('screen', 'books', 'games') then
    raise exception 'invalid_free_type' using errcode = '22023';
  end if;

  insert into public.account_free_type (user_id, free_type)
  values (v_user, p_type)
  on conflict (user_id) do nothing;

  select free_type into v_type from public.account_free_type where user_id = v_user;
  if v_type is distinct from p_type then
    raise exception 'free_type_already_chosen' using errcode = 'P0001';
  end if;
  return v_type;
end;
$$;

revoke all on function public.choose_free_type(text) from public, anon;
grant execute on function public.choose_free_type(text) to authenticated;

create or replace function public.can_track_type(p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_type in ('screen', 'books', 'games')
    and (
      public.is_premium()
      or not exists (
        select 1 from public.account_free_type
        where user_id = auth.uid() and free_type <> p_type
      )
    );
$$;

revoke all on function public.can_track_type(text) from public, anon;
grant execute on function public.can_track_type(text) to authenticated, service_role;

-- The type a catalog item belongs to. media_items.grp is 'books' or 'games'.
create or replace function public.can_track_media_item(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.can_track_type(grp) from public.media_items where id = p_item),
    false
  );
$$;

revoke all on function public.can_track_media_item(uuid) from public, anon;
grant execute on function public.can_track_media_item(uuid) to authenticated, service_role;

-- media_library is new and tiny; fail fast rather than queue behind anything.
set lock_timeout = '5s';

alter policy media_library_insert on public.media_library
  with check (user_id = auth.uid() and public.can_track_media_item(media_item_id));

alter policy media_library_update on public.media_library
  with check (user_id = auth.uid() and public.can_track_media_item(media_item_id));
