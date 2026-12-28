-- News on Home: headlines about movies and TV from a short list of
-- publications, each shown with Plot's own artwork for the title it is about
-- and a link straight to the publication's article.
--
-- The news-refresh Edge Function runs once a day. It reads each publication's
-- public RSS feed, works out which movie or show a headline is about, and
-- writes one row per story. Rules: supabase/functions/_shared/newsFeed.js,
-- unit-tested in apps/web/tests/unit/newsFeed.test.js.
--
-- What is stored from a publication: its headline and the link. Not its
-- description, body or images. Everything else on a row is Plot's (TMDB).
--
-- Nothing reads this table yet: the Home shelf is behind NEWS_ENABLED in
-- packages/core/features.js, which is off, so the first days of rows can be
-- judged before anyone sees them.
--
-- Additive only: one new table, one function, one scheduled job.

-- ── 1. Stories ──────────────────────────────────────────────────────────────

create table if not exists public.news_posts (
  id            bigint generated always as identity primary key,
  -- The publication, as listed in NEWS_SOURCES. The name is stored so a row
  -- still says where it came from if the list changes.
  source_id     text not null check (source_id ~ '^[a-z0-9_]{2,32}$'),
  source_name   text not null check (char_length(source_name) between 1 and 80),
  -- The publication's own article. One row per article.
  url           text not null unique check (url ~ '^https://' and char_length(url) <= 2000),
  -- The publication's headline, unedited.
  headline      text not null check (char_length(headline) between 1 and 300),
  published_at  timestamptz not null,
  -- 'published' is shown on Home. 'unmatched' (no title could be told from the
  -- headline) and 'skipped' (off topic, or an adult title) are kept only so the
  -- job does not look the same headline up again every day.
  status        text not null check (status in ('published', 'unmatched', 'skipped')),
  skip_reason   text check (skip_reason in ('off_topic', 'not_news', 'adult')),
  -- The title the story is about, from TMDB.
  tmdb_id       integer check (tmdb_id > 0),
  media_type    text check (media_type in ('movie', 'tv')),
  media_title   text check (char_length(media_title) between 1 and 300),
  poster_path   text,
  backdrop_path text,
  release_date  date,
  created_at    timestamptz not null default now(),
  check (status <> 'published' or (tmdb_id is not null and media_type is not null and media_title is not null))
);
create index if not exists news_posts_published_idx
  on public.news_posts (published_at desc) where status = 'published';
create index if not exists news_posts_source_idx on public.news_posts (source_id);

-- A signed-in person may read the published stories. Only the job (service
-- role) writes, and the rows it chose not to show stay server-side.
alter table public.news_posts enable row level security;
drop policy if exists "published news readable" on public.news_posts;
create policy "published news readable" on public.news_posts
  for select to authenticated using (status = 'published');
revoke all on public.news_posts from anon, authenticated;
grant select on public.news_posts to authenticated;

-- ── 2. Daily schedule ───────────────────────────────────────────────────────

-- Same shape as run_streaming_arrival_alerts() (20261004090000): the bearer and
-- base URL come from Vault, so no credential lands in the schema.
create or replace function public.run_news_refresh() returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  bearer   text;
  base_url text;
begin
  select decrypted_secret into bearer
    from vault.decrypted_secrets where name = 'edge_webhook_bearer';
  select decrypted_secret into base_url
    from vault.decrypted_secrets where name = 'edge_webhook_base_url';

  if bearer is null or base_url is null then
    raise warning 'run_news_refresh: vault secrets missing; skipping this run';
    return;
  end if;

  perform net.http_post(
    url := base_url || '/functions/v1/news-refresh',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || bearer
    ),
    body := '{}'::jsonb,
    -- The function stops looking titles up after about 80s and carries the
    -- rest to the next hour.
    timeout_milliseconds := 150000
  );
end;
$fn$;

revoke execute on function public.run_news_refresh() from public, anon, authenticated;

comment on function public.run_news_refresh() is
  'Calls the news-refresh Edge Function. Bearer and base URL come from Vault so no credential lands in the schema.';

create extension if not exists pg_cron;

do $do$
begin
  -- scripts/db-migration-test.sh has no cron schema. Skip out loud there.
  if to_regnamespace('cron') is null then
    raise notice '[sandbox] no cron schema: skipped scheduling news-refresh';
    return;
  end if;

  perform cron.unschedule('news-refresh')
    where exists (select 1 from cron.job where jobname = 'news-refresh');

  -- Once a day at 21:50 UTC (late afternoon in the US, so the shelf holds the
  -- day's stories by the evening). :50 is clear of send-push (every 15 minutes
  -- from :00) and push-receipts (:07, :22, :37, :52).
  perform cron.schedule(
    'news-refresh',
    '50 21 * * *',
    $cron$select public.run_news_refresh()$cron$
  );
end
$do$;
