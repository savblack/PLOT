-- Stage D/E catalog foundation: one catalog table for books, audiobooks and
-- games, plus a small extension table per kind (Notion: "Strategy: Plot pivot
-- to core loop + books, audiobooks & games", section "Catalog").
--
-- Additive only: four new tables, nothing existing is touched. Movies and TV
-- keep using tmdb_id on every user table; nothing reads these tables yet, and
-- the app feature switch for them is off.
--
-- Access: the catalog is public reference data. Anyone may read it. Nobody
-- but the service role writes it (the catalog edge function caches provider
-- hits here), so there are no insert/update/delete policies and the
-- privileges are revoked as well.

create table if not exists public.media_items (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('book', 'audiobook', 'game')),
  grp            text not null check (grp in ('books', 'games')),
  source         text not null,
  source_id      text not null,
  title          text not null,
  release_date   date,
  year           integer,
  cover_url      text,
  description    text,
  genres         text[] not null default '{}',
  creators       jsonb not null default '[]'::jsonb,
  -- A book and its audiobook share one work_id so "Also as" can link them.
  work_id        uuid,
  external_ids   jsonb not null default '{}'::jsonb,
  source_updated_at timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists media_items_kind_title_idx on public.media_items (kind, lower(title));
create index if not exists media_items_work_idx on public.media_items (work_id) where work_id is not null;

create table if not exists public.media_book (
  media_item_id  uuid primary key references public.media_items (id) on delete cascade,
  page_count     integer,
  isbn13         text[] not null default '{}',
  publisher      text,
  series_name    text,
  series_position numeric
);

create table if not exists public.media_audiobook (
  media_item_id  uuid primary key references public.media_items (id) on delete cascade,
  narrators      text[] not null default '{}',
  length_min     integer,
  asin           text,
  abridged       boolean
);

create table if not exists public.media_game (
  media_item_id  uuid primary key references public.media_items (id) on delete cascade,
  platforms      text[] not null default '{}',
  developers     text[] not null default '{}',
  publishers     text[] not null default '{}',
  time_to_beat_main_min integer
);

alter table public.media_items enable row level security;
alter table public.media_book enable row level security;
alter table public.media_audiobook enable row level security;
alter table public.media_game enable row level security;

create policy media_items_read on public.media_items for select to anon, authenticated using (true);
create policy media_book_read on public.media_book for select to anon, authenticated using (true);
create policy media_audiobook_read on public.media_audiobook for select to anon, authenticated using (true);
create policy media_game_read on public.media_game for select to anon, authenticated using (true);

revoke all on public.media_items, public.media_book, public.media_audiobook, public.media_game from anon, authenticated;
grant select on public.media_items, public.media_book, public.media_audiobook, public.media_game to anon, authenticated;
