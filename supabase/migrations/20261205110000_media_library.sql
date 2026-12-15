-- Stage D/E: a person's own relationship to a catalog item (books, audiobooks,
-- games). The movie/TV tables (history, list_items, watching_progress) are not
-- touched; they keep using tmdb_id. See 20261205100000_media_items_catalog.sql.
--
-- Additive: one new table. Owner-only through RLS.
--
-- Column-by-column grants, like profiles: a client can set only what the
-- action is allowed to change. user_id is never sent; it defaults to
-- auth.uid() and the policy checks it, so nobody can write another person's
-- row, and an upsert can never try to rewrite the row's owner.

create table if not exists public.media_library (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  media_item_id   uuid not null references public.media_items (id) on delete cascade,
  -- One internal scale for every kind: planned, in_progress, finished, paused, dropped.
  status          text not null default 'planned'
                  check (status in ('planned', 'in_progress', 'finished', 'paused', 'dropped')),
  -- percent for books, minutes for audiobooks, hours for games.
  progress_value  numeric check (progress_value is null or progress_value >= 0),
  progress_unit   text check (progress_unit is null or progress_unit in ('percent', 'minutes', 'hours')),
  rating          numeric(2,1) check (rating is null or (rating >= 0.5 and rating <= 5)),
  note            text,
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, media_item_id)
);

create index if not exists media_library_user_status_idx on public.media_library (user_id, status);

alter table public.media_library enable row level security;

create policy media_library_select on public.media_library for select to authenticated using (user_id = auth.uid());
create policy media_library_insert on public.media_library for insert to authenticated with check (user_id = auth.uid());
create policy media_library_update on public.media_library for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy media_library_delete on public.media_library for delete to authenticated using (user_id = auth.uid());

revoke all on public.media_library from anon, authenticated;
grant select, delete on public.media_library to authenticated;
grant insert (media_item_id, status, progress_value, progress_unit, rating, note, started_at, finished_at)
  on public.media_library to authenticated;
grant update (status, progress_value, progress_unit, rating, note, started_at, finished_at, updated_at)
  on public.media_library to authenticated;
