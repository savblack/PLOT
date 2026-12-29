-- Reading list: the news stories a person has saved from Home's news shelf
-- (Savannah, 2026-12-29: a save on a story goes to a reading list, not the
-- watchlist).
--
-- A row is only WHO saved WHICH story and WHEN. Nothing of the publication's
-- is copied: the headline and link stay on news_posts, where
-- docs/features/news.md keeps them. So the takedown rules there still hold
-- with no extra step. Deleting a story from news_posts, or taking a
-- publication out of NEWS_SOURCES, removes it from every reading list too
-- (on delete cascade).
--
-- The daily job used to delete every story older than 30 days. A saved story
-- would then vanish from its saver's list, so the job now calls
-- prune_news_posts() below, which keeps a story for as long as someone has it
-- saved. Home is unaffected: it reads the newest few stories only.
--
-- Additive only: one new table and one new function. Nothing existing is
-- changed, dropped or recreated.

create table if not exists public.news_saves (
  user_id    uuid not null references auth.users(id) on delete cascade,
  post_id    bigint not null references public.news_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- Deleting a story cascades from post_id; the prune below asks "is this story
-- saved by anyone" for each old story.
create index if not exists news_saves_post_idx on public.news_saves (post_id);

comment on table public.news_saves is
  'Reading list: which published news_posts a person saved, and when. No copy of the headline or link.';

-- A signed-in person reads, adds and removes their own rows and nobody
-- else's. There is nothing to edit on a row, so no update. A story that is
-- not shown (unmatched, skipped) cannot be saved by guessing its id.
alter table public.news_saves enable row level security;

drop policy if exists "own reading list readable" on public.news_saves;
create policy "own reading list readable" on public.news_saves
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "own reading list insertable" on public.news_saves;
create policy "own reading list insertable" on public.news_saves
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.news_posts p
       where p.id = post_id and p.status = 'published'
    )
  );

drop policy if exists "own reading list removable" on public.news_saves;
create policy "own reading list removable" on public.news_saves
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.news_saves from public, anon, authenticated;
grant select, insert, delete on table public.news_saves to authenticated;

-- The news-refresh job's age-out. Stories published before p_cutoff go,
-- except one someone has saved. Returns how many were deleted.
create or replace function public.prune_news_posts(p_cutoff timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  removed integer;
begin
  delete from public.news_posts p
   where p.published_at < p_cutoff
     and not exists (select 1 from public.news_saves s where s.post_id = p.id);
  get diagnostics removed = row_count;
  return removed;
end;
$fn$;

revoke execute on function public.prune_news_posts(timestamptz) from public, anon, authenticated;
grant execute on function public.prune_news_posts(timestamptz) to service_role;

comment on function public.prune_news_posts(timestamptz) is
  'Deletes news_posts published before the cutoff unless a reading list holds them. Called by the news-refresh Edge Function (service role only).';
