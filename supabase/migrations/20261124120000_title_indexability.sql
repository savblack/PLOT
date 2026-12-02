-- Title-page indexability (Nov 2026 core-update cleanup).
--
-- Public title pages at /movie|tv/<slug> were all indexable and listed in
-- sitemap-titles.xml (~25,600 URLs). The Nov 2026 Google core update demoted
-- that thin long tail. This migration lets us noindex and drop from the
-- sitemap any title that has none of:
--   (a) an AU streaming option (TMDB watch providers, region AU, flatrate /
--       free / ads only);
--   (b) a Plot user tracking or reviewing it;
--   (c) currently trending (latest marketing_trending_snapshots row);
--   (d) a row in marketing_tracked_titles (always kept, per product).
--
-- Rent and buy are stored but do NOT make a title indexable. Almost every
-- commercial title is rent/buy on iTunes, Amazon or YouTube in AU, so
-- including them would not trim the thin pages the update is demoting. The
-- human-facing page still shows rent/buy as usual.
--
-- Pages stay 200 and reachable; this only drives robots/noindex and the
-- sitemap. Internal links are unchanged.
--
-- DO NOT apply this to production until Savannah gives a final merge OK
-- after Google marks the Nov 2026 core update complete
-- (status.search.google.com incident WLxcJyC6jMWMfryxsKMc). After apply,
-- run scripts/backfill-title-au-providers.mjs --apply so AU streaming flags
-- are populated before the first sitemap refresh. Until that backfill,
-- titles that only qualify under (a) are missing from the view.

create table if not exists public.title_au_providers (
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  has_au_streaming boolean not null default false,
  has_au_rent_buy boolean not null default false,
  checked_at timestamptz not null default now(),
  primary key (media_type, tmdb_id)
);

comment on table public.title_au_providers is
  'Cached TMDB AU watch-provider flags for title-page indexability. has_au_streaming is flatrate/free/ads only; has_au_rent_buy is recorded but is not an indexable reason.';

create index if not exists title_au_providers_streaming_idx
  on public.title_au_providers (media_type, tmdb_id)
  where has_au_streaming;

alter table public.title_au_providers enable row level security;
drop policy if exists "title_au_providers is server-only" on public.title_au_providers;
create policy "title_au_providers is server-only"
  on public.title_au_providers for select using (false);
revoke all on public.title_au_providers from anon, authenticated;

create or replace function public.record_title_au_providers(
  p_media_type text,
  p_tmdb_id integer,
  p_has_au_streaming boolean,
  p_has_au_rent_buy boolean
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.title_au_providers (
    media_type, tmdb_id, has_au_streaming, has_au_rent_buy, checked_at
  )
  values (
    case when p_media_type = 'tv' then 'tv' else 'movie' end,
    p_tmdb_id,
    coalesce(p_has_au_streaming, false),
    coalesce(p_has_au_rent_buy, false),
    now()
  )
  on conflict (media_type, tmdb_id) do update
    set has_au_streaming = excluded.has_au_streaming,
        has_au_rent_buy = excluded.has_au_rent_buy,
        checked_at = excluded.checked_at;
$$;

revoke all on function public.record_title_au_providers(text, integer, boolean, boolean)
  from public, anon, authenticated;

comment on function public.record_title_au_providers(text, integer, boolean, boolean) is
  'Service-role upsert of AU watch-provider flags used by title_indexable_titles.';

-- Plot-user library / watchlist / rating / review / progress / notes / tops /
-- feed posts. watching_progress has no media_type; those rows are TV progress.
create or replace view public.title_indexable_titles as
with user_rows as (
  select lower(media_type) as media_type, tmdb_id, nullif(btrim(title), '') as title
    from public.list_items
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.history
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select 'tv', tmdb_id, nullif(btrim(title), '')
    from public.watching_progress
    where tmdb_id is not null
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.user_favourites
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.user_custom_list_items
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.private_title_notes
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.user_top_lists
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  union all
  select lower(media_type), tmdb_id, nullif(btrim(title), '')
    from public.feed_posts
    where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
),
user_titles as (
  select distinct on (media_type, tmdb_id)
    media_type, tmdb_id, title
  from user_rows
  order by media_type, tmdb_id, title nulls last
),
tracked as (
  select distinct lower(media_type) as media_type, tmdb_id, nullif(btrim(title), '') as title
  from public.marketing_tracked_titles
  where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
),
trending as (
  select distinct
    lower(item->>'media_type') as media_type,
    (item->>'tmdb_id')::integer as tmdb_id,
    nullif(btrim(item->>'title'), '') as title
  from public.marketing_trending_snapshots,
    lateral jsonb_array_elements(items) as item
  where snapshot_date = (select max(snapshot_date) from public.marketing_trending_snapshots)
    and (item->>'tmdb_id') ~ '^[0-9]+$'
    and (item->>'tmdb_id')::integer > 0
    and lower(item->>'media_type') in ('movie', 'tv')
),
au as (
  select media_type, tmdb_id
  from public.title_au_providers
  where has_au_streaming
),
keys as (
  select media_type, tmdb_id from user_titles
  union
  select media_type, tmdb_id from tracked
  union
  select media_type, tmdb_id from trending
  union
  select media_type, tmdb_id from au
  union
  -- Index rows that already have an AU flag, so the sitemap keeps the
  -- verified canonical title spelling from title_page_index.
  select i.media_type, i.tmdb_id
  from public.title_page_index i
  join au using (media_type, tmdb_id)
),
named as (
  select
    k.media_type,
    k.tmdb_id,
    coalesce(i.title, t.title, u.title, tr.title, 'title') as title,
    (au.tmdb_id is not null) as has_au_streaming,
    (u.tmdb_id is not null) as has_user_activity,
    (t.tmdb_id is not null) as is_tracked,
    (tr.tmdb_id is not null) as is_trending
  from keys k
  left join public.title_page_index i using (media_type, tmdb_id)
  left join tracked t using (media_type, tmdb_id)
  left join user_titles u using (media_type, tmdb_id)
  left join trending tr using (media_type, tmdb_id)
  left join au using (media_type, tmdb_id)
)
select
  media_type,
  tmdb_id,
  title,
  has_au_streaming,
  has_user_activity,
  is_tracked,
  is_trending,
  true as is_indexable
from named;

comment on view public.title_indexable_titles is
  'Titles that should stay in sitemap-titles.xml and without noindex. A title is included if it has AU flatrate/free/ads, Plot user activity, the latest trending snapshot, or a marketing_tracked_titles row. Rent/buy is not a keep reason.';

revoke all on public.title_indexable_titles from anon, authenticated, public;

-- Compact allowlist for the Cloudflare title renderer: user activity,
-- tracked catalogue, and current trending. AU streaming is computed live
-- from the TMDB watch/providers payload, so it is not in this list.
create or replace function public.list_title_index_allowlist()
returns table (media_type text, tmdb_id integer)
language sql
stable
security definer
set search_path = public
as $$
  select media_type, tmdb_id
  from public.title_indexable_titles
  where has_user_activity or is_tracked or is_trending;
$$;

revoke all on function public.list_title_index_allowlist() from public, anon, authenticated;

comment on function public.list_title_index_allowlist() is
  'Service-role list of title keys that stay indexable even without AU streaming (user activity, tracked titles, current trending).';
