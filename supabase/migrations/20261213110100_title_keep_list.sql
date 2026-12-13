-- Title keep-list: the single source of truth for which title pages Google sees.
--
-- Replaces #1836's AU-streaming indexability with a curated keep-list built from
-- frozen historical signals (GSC clicks/impressions, PostHog sessions, US Top 10
-- weeks) and DB-derivable rules (recent/upcoming US release, trending, Plot user
-- activity >= 3 distinct users). Every add and remove is logged.
--
-- Savannah approved this for production on 2026-12-13. It applies on merge.
--
-- The next migration (20261213110300_title_keep_list_seed.sql) loads the seed
-- rows in the same deploy, so the list is never empty while the code that
-- reads it is live. Nothing schedules refresh_title_keep_list() yet: run it
-- by hand only after checking what it would remove.

-- ═══════════════════════════════════════════════════════════════════════════════
-- 1. Drop #1836's AU-streaming objects, where a database still has them.
--    #1836's own migration never reached main, so on production these are no-ops.
-- ═══════════════════════════════════════════════════════════════════════════════

-- Drop the function that read the old view first, then the view, then the table.
drop function if exists public.list_title_index_allowlist();
drop view if exists public.title_indexable_titles;
drop function if exists public.record_title_au_providers(text, integer, boolean, boolean);
drop table if exists public.title_au_providers;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 2. title_keep_list — the curated allow-list.
-- ═══════════════════════════════════════════════════════════════════════════════

create table if not exists public.title_keep_list (
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  tier text not null default 'B' check (tier in ('A', 'B')),
  reasons text[] not null default '{}',
  signals jsonb not null default '{}'::jsonb,
  is_adult boolean not null default false,
  added_at timestamptz not null default now(),
  removed_at timestamptz,  -- null = active
  updated_at timestamptz not null default now(),
  primary key (media_type, tmdb_id)
);

comment on table public.title_keep_list is
  'Curated keep-list for title-page indexability. Active rows (removed_at IS NULL, is_adult = false) are the titles Google sees. signals holds google_clicks, google_impressions, plot_sessions, plot_users, us_top10_weeks, release_date, digital_date.';

create index if not exists title_keep_list_active_idx
  on public.title_keep_list (media_type, tmdb_id)
  where removed_at is null and not is_adult;

alter table public.title_keep_list enable row level security;
drop policy if exists "title_keep_list is server-only" on public.title_keep_list;
create policy "title_keep_list is server-only"
  on public.title_keep_list for select using (false);
revoke all on public.title_keep_list from anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 3. title_keep_list_log — audit trail for every add, remove, tier change.
-- ═══════════════════════════════════════════════════════════════════════════════

create table if not exists public.title_keep_list_log (
  id bigint generated always as identity primary key,
  run_id text,
  media_type text not null,
  tmdb_id integer not null,
  action text not null check (action in ('add', 'remove', 'tier_change')),
  reasons text[],
  tier text,
  at timestamptz not null default now(),
  source text
);

comment on table public.title_keep_list_log is
  'Audit log for title_keep_list changes. Every add, remove, and tier change is recorded with the run_id that caused it.';

alter table public.title_keep_list_log enable row level security;
drop policy if exists "title_keep_list_log is server-only" on public.title_keep_list_log;
create policy "title_keep_list_log is server-only"
  on public.title_keep_list_log for select using (false);
revoke all on public.title_keep_list_log from anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════════════════
-- 4. import_title_keep_signals — seed/update from CSV-sourced historical data.
-- ═══════════════════════════════════════════════════════════════════════════════

create or replace function public.import_title_keep_signals(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  row_count integer := 0;
  r record;
begin
  -- `select value as elem`, not `select * ... as elem`: the function's own
  -- column is called `value`, and `r.elem` raised on every call.
  for r in select value as elem from jsonb_array_elements(p_rows) loop
    insert into public.title_keep_list (
      media_type, tmdb_id, tier, reasons, signals, is_adult, added_at, updated_at
    )
    values (
      case when (r.elem->>'media_type') = 'tv' then 'tv' else 'movie' end,
      (r.elem->>'tmdb_id')::integer,
      coalesce(r.elem->>'tier', 'B'),
      coalesce(
        (select array_agg(x.val) from jsonb_array_elements_text(r.elem->'reasons') as x(val)),
        '{}'::text[]
      ),
      coalesce(r.elem->'signals', '{}'::jsonb),
      coalesce((r.elem->>'is_adult')::boolean, false),
      now(),
      now()
    )
    on conflict (media_type, tmdb_id) do update
      set tier = excluded.tier,
          reasons = excluded.reasons,
          signals = excluded.signals,
          -- A re-import never clears an adult flag that is already set.
          is_adult = title_keep_list.is_adult or excluded.is_adult,
          removed_at = null,
          updated_at = now();
    row_count := row_count + 1;
  end loop;
  return row_count;
end;
$$;

revoke all on function public.import_title_keep_signals(jsonb) from public, anon, authenticated;

comment on function public.import_title_keep_signals(jsonb) is
  'Service-role bulk upsert of keep-list rows from CSV-sourced historical signals (clicks, impressions, sessions, Top 10 weeks). Reactivates removed rows.';

-- ═══════════════════════════════════════════════════════════════════════════════
-- 5. refresh_title_keep_list — recompute DB-derivable rules and merge.
-- ═══════════════════════════════════════════════════════════════════════════════
-- DB-derivable rules:
--   (a) Recent/upcoming US release: marketing_tracked_titles with release_date
--       or digital_date within 180 days past or in future.
--   (b) Trending: latest marketing_trending_snapshots row.
--   (c) Saved/watched by >= 3 distinct Plot users across list_items, history,
--       watching_progress, user_favourites, user_custom_list_items.
--
-- Note: us_top10_weeks is an imported signal from the CSV (platform_charts
-- stores Netflix Top 10 data weekly but no pre-aggregated "weeks since Jun 1"
-- column; the aggregation is done offline). It is not recomputed here.

create or replace function public.refresh_title_keep_list(p_run_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id text := coalesce(p_run_id, 'refresh_' || to_char(now(), 'YYYYMMDD_HH24MISS'));
  v_added integer := 0;
  v_removed integer := 0;
  v_tier_changed integer := 0;
  r record;
begin
  -- Collect all DB-derivable qualifying titles into a temp table.
  create temporary table _keep_candidates (
    media_type text,
    tmdb_id integer,
    reasons text[],
    primary key (media_type, tmdb_id)
  ) on commit drop;

  -- (a) Recent/upcoming US release from marketing_tracked_titles.
  insert into _keep_candidates (media_type, tmdb_id, reasons)
  select distinct
    lower(media_type),
    tmdb_id,
    array['us_release_recent_or_upcoming']
  from public.marketing_tracked_titles
  where tmdb_id is not null
    and lower(media_type) in ('movie', 'tv')
    and (
      (release_date is not null and release_date >= (current_date - interval '180 days')::date)
      or (digital_date is not null and digital_date >= (current_date - interval '180 days')::date)
    )
  on conflict (media_type, tmdb_id) do update
    set reasons = _keep_candidates.reasons || excluded.reasons;

  -- (b) Trending now (latest marketing_trending_snapshots).
  insert into _keep_candidates (media_type, tmdb_id, reasons)
  -- `distinct`: one title listed twice in a snapshot would make the upsert
  -- touch the same row twice and fail the whole refresh. The cast sits inside
  -- a CASE so it can never run on a value the pattern has not cleared.
  select distinct t.media_type, t.tmdb_id, array['trending_now']
  from (
    select
      lower(item->>'media_type') as media_type,
      case when (item->>'tmdb_id') ~ '^[0-9]{1,9}$' then (item->>'tmdb_id')::integer end as tmdb_id
    from public.marketing_trending_snapshots,
      lateral jsonb_array_elements(items) as item
    where snapshot_date = (select max(snapshot_date) from public.marketing_trending_snapshots)
  ) t
  where t.tmdb_id > 0
    and t.media_type in ('movie', 'tv')
  on conflict (media_type, tmdb_id) do update
    set reasons = _keep_candidates.reasons || excluded.reasons;

  -- (c) Saved/watched by >= 3 distinct Plot users.
  with user_activity as (
    select lower(media_type) as media_type, tmdb_id, user_id
      from public.list_items
      where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
    union
    select lower(media_type), tmdb_id, user_id
      from public.history
      where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
    union
    select 'tv', tmdb_id, user_id
      from public.watching_progress
      where tmdb_id is not null
    union
    select lower(media_type), tmdb_id, user_id
      from public.user_favourites
      where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
    union
    select lower(media_type), tmdb_id, user_id
      from public.user_custom_list_items
      where tmdb_id is not null and lower(media_type) in ('movie', 'tv')
  ),
  popular as (
    select media_type, tmdb_id
    from user_activity
    group by media_type, tmdb_id
    having count(distinct user_id) >= 3
  )
  insert into _keep_candidates (media_type, tmdb_id, reasons)
  select media_type, tmdb_id, array['plot_users_3plus']
  from popular
  on conflict (media_type, tmdb_id) do update
    set reasons = _keep_candidates.reasons || excluded.reasons;

  -- Now merge candidates into title_keep_list.

  -- Add new rows or reactivate removed ones.
  for r in
    select c.media_type, c.tmdb_id, c.reasons
    from _keep_candidates c
    left join public.title_keep_list k using (media_type, tmdb_id)
    where k.tmdb_id is null or k.removed_at is not null
  loop
    insert into public.title_keep_list (media_type, tmdb_id, tier, reasons, added_at, updated_at)
    values (r.media_type, r.tmdb_id, 'B', r.reasons, now(), now())
    on conflict (media_type, tmdb_id) do update
      set removed_at = null,
          reasons = array(select distinct unnest(title_keep_list.reasons || r.reasons)),
          updated_at = now();

    insert into public.title_keep_list_log (run_id, media_type, tmdb_id, action, reasons, tier, source)
    values (v_run_id, r.media_type, r.tmdb_id, 'add', r.reasons, 'B', 'refresh');
    v_added := v_added + 1;
  end loop;

  -- Update reasons on existing active rows from candidates.
  update public.title_keep_list k
  set reasons = array(select distinct unnest(k.reasons || c.reasons)),
      updated_at = now()
  from _keep_candidates c
  where k.media_type = c.media_type
    and k.tmdb_id = c.tmdb_id
    and k.removed_at is null;

  -- Remove active rows that have no imported signals AND are not in candidates.
  -- A row is import-only if it has at least one imported signal reason
  -- (google_clicks, google_impressions_10plus, plot_visits_3plus, us_top10).
  -- We only remove rows whose reasons are entirely DB-derivable and that no
  -- longer qualify. Imported-signal rows are never auto-removed.
  for r in
    select k.media_type, k.tmdb_id, k.reasons, k.tier
    from public.title_keep_list k
    left join _keep_candidates c using (media_type, tmdb_id)
    where k.removed_at is null
      and c.tmdb_id is null
      -- Only auto-remove if all reasons are DB-derivable.
      and not (k.reasons && array[
        'google_clicks', 'google_impressions_10plus', 'plot_visits_3plus',
        -- The seed CSV spells these two this way; without them the first
        -- refresh removed 114 seeded rows.
        'us_streaming_top10', 'tracked_title',
        'us_top10', 'manual'
      ])
  loop
    update public.title_keep_list
    set removed_at = now(), updated_at = now()
    where media_type = r.media_type and tmdb_id = r.tmdb_id;

    insert into public.title_keep_list_log (run_id, media_type, tmdb_id, action, reasons, tier, source)
    values (v_run_id, r.media_type, r.tmdb_id, 'remove', r.reasons, r.tier, 'refresh');
    v_removed := v_removed + 1;
  end loop;

  return jsonb_build_object(
    'run_id', v_run_id,
    'added', v_added,
    'removed', v_removed,
    'tier_changed', v_tier_changed
  );
end;
$$;

revoke all on function public.refresh_title_keep_list(text) from public, anon, authenticated;

comment on function public.refresh_title_keep_list(text) is
  'Recompute DB-derivable keep-list rules (recent US release, trending, >= 3 Plot users) and merge into title_keep_list. Imported-signal rows are never auto-removed. Logs every add/remove.';

-- ═══════════════════════════════════════════════════════════════════════════════
-- 6. The view every reader uses. (#1836's list_title_index_allowlist() is not
--    recreated: PostgREST caps a set-returning call at 1,000 rows, so the edge
--    function pages this view instead.)
-- ═══════════════════════════════════════════════════════════════════════════════

-- title_indexable_titles: active, non-adult keep-list rows. The title comes
-- from title_page_index (written when a title page renders) and is null until
-- that page has been seen; the sitemap builder fills the gaps from TMDB.
create or replace view public.title_indexable_titles as
select
  k.media_type,
  k.tmdb_id,
  nullif(btrim(p.title), '') as title
from public.title_keep_list k
left join public.title_page_index p
  on p.media_type = k.media_type and p.tmdb_id = k.tmdb_id
where k.removed_at is null
  and not k.is_adult;

comment on view public.title_indexable_titles is
  'Active, non-adult keep-list rows with the stored page title (null until the page has rendered once). The only source for title-page indexability and the titles sitemap.';

revoke all on public.title_indexable_titles from anon, authenticated, public;
