-- Reading list (news_saves, 20261229200000): a person reads, adds and removes
-- only their own saved stories, only a published story can be saved, the
-- age-out keeps a saved story, and a story taken down leaves every list.
--
--   pnpm run staging:test -- news-saves
--
-- Staging only, one transaction ending in rollback. The stories are made up
-- (example.com); the title on the published ones is copied from a story the
-- job already matched, so no TMDB id is guessed here.
\set ON_ERROR_STOP on
begin;
select id as owner from auth.users order by id limit 1 \gset
select id as other from auth.users where id <> :'owner' order by id limit 1 \gset

do $$ begin
  if not exists (select 1 from public.news_posts where status = 'published') then
    raise exception 'no published story on Staging to copy a title from: run news-refresh once';
  end if;
end $$;

-- Two published stories (one old, saved below; one old, not saved), one new
-- published story, and one the job chose not to show.
insert into public.news_posts (source_id, source_name, url, headline, published_at, status, tmdb_id, media_type, media_title)
select 'example', 'Example Trade', 'https://example.com/__reading_list_test/' || n.tag, 'Reading list test ' || n.tag, n.at, 'published', p.tmdb_id, p.media_type, p.media_title
from (select tmdb_id, media_type, media_title from public.news_posts where status = 'published' order by id limit 1) p,
     (values ('old-saved', now() - interval '90 days'), ('old-unsaved', now() - interval '90 days'), ('new', now())) as n(tag, at);
insert into public.news_posts (source_id, source_name, url, headline, published_at, status)
values ('example', 'Example Trade', 'https://example.com/__reading_list_test/hidden', 'Reading list test hidden', now(), 'unmatched');

select set_config('plot.t_owner', :'owner', true);
select set_config('plot.t_other', :'other', true);
select set_config('plot.t_old_saved', (select id::text from public.news_posts where url like '%__reading_list_test/old-saved'), true);
select set_config('plot.t_old_unsaved', (select id::text from public.news_posts where url like '%__reading_list_test/old-unsaved'), true);
select set_config('plot.t_new', (select id::text from public.news_posts where url like '%__reading_list_test/new'), true);
select set_config('plot.t_hidden', (select id::text from public.news_posts where url like '%__reading_list_test/hidden'), true);

-- ── The owner ──
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare n integer; begin
  insert into public.news_saves (user_id, post_id) values (auth.uid(), current_setting('plot.t_old_saved')::bigint);
  insert into public.news_saves (user_id, post_id) values (auth.uid(), current_setting('plot.t_new')::bigint);
  select count(*) into n from public.news_saves where post_id in (current_setting('plot.t_old_saved')::bigint, current_setting('plot.t_new')::bigint);
  if n <> 2 then raise exception 'owner cannot read own saves (% rows)', n; end if;
  raise notice 'PASS owner saves and reads own stories';

  begin
    insert into public.news_saves (user_id, post_id) values (current_setting('plot.t_other')::uuid, current_setting('plot.t_new')::bigint);
    raise exception 'forged owner accepted';
  exception when insufficient_privilege then raise notice 'PASS a save for another account is refused'; end;

  begin
    insert into public.news_saves (user_id, post_id) values (auth.uid(), current_setting('plot.t_hidden')::bigint);
    raise exception 'unshown story saved';
  exception when insufficient_privilege then raise notice 'PASS a story that is not shown cannot be saved'; end;

  -- The same refusal as a hidden story, so an id cannot be probed for existence.
  begin
    insert into public.news_saves (user_id, post_id) values (auth.uid(), -1);
    raise exception 'a story that does not exist was saved';
  exception when insufficient_privilege then raise notice 'PASS a story that does not exist is refused the same way'; end;

  begin
    update public.news_saves set created_at = now() where user_id = auth.uid();
    raise exception 'update accepted';
  exception when insufficient_privilege then raise notice 'PASS a saved row cannot be edited'; end;

  begin
    perform public.prune_news_posts(now());
    raise exception 'a signed-in person ran the age-out';
  exception when insufficient_privilege then raise notice 'PASS the age-out is not callable by a signed-in person'; end;
end $$;
reset role;

-- ── Another account ──
select set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare affected integer; begin
  if exists (select 1 from public.news_saves where user_id = current_setting('plot.t_owner')::uuid) then raise exception 'cross-account read'; end if;
  delete from public.news_saves where user_id = current_setting('plot.t_owner')::uuid;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'cross-account delete'; end if;
  raise notice 'PASS another account cannot read or remove the saves';
end $$;
reset role;

-- ── Signed out ──
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
do $$ begin
  begin
    perform * from public.news_saves;
    raise exception 'anonymous read accepted';
  exception when insufficient_privilege then raise notice 'PASS anonymous read denied'; end;
  begin
    insert into public.news_saves (user_id, post_id) values (current_setting('plot.t_owner')::uuid, current_setting('plot.t_new')::bigint);
    raise exception 'anonymous save accepted';
  exception when insufficient_privilege then raise notice 'PASS anonymous save denied'; end;
  begin
    perform public.prune_news_posts(now());
    raise exception 'anonymous age-out accepted';
  exception when insufficient_privilege then raise notice 'PASS anonymous age-out denied'; end;
end $$;
reset role;

-- ── The job's age-out (as the job's own role), and a takedown ──
set local role service_role;
do $$ declare n integer; begin
  perform public.prune_news_posts(now() - interval '30 days');
  if not exists (select 1 from public.news_posts where id = current_setting('plot.t_old_saved')::bigint) then raise exception 'age-out deleted a saved story'; end if;
  if exists (select 1 from public.news_posts where id = current_setting('plot.t_old_unsaved')::bigint) then raise exception 'age-out kept an old story nobody saved'; end if;
  if not exists (select 1 from public.news_posts where id = current_setting('plot.t_new')::bigint) then raise exception 'age-out deleted a new story'; end if;
  raise notice 'PASS the age-out keeps a saved story and removes an old unsaved one';

  delete from public.news_posts where id = current_setting('plot.t_old_saved')::bigint;
  select count(*) into n from public.news_saves where post_id = current_setting('plot.t_old_saved')::bigint;
  if n <> 0 then raise exception 'a story taken down is still on a reading list'; end if;
  raise notice 'PASS a story taken down leaves every reading list';
end $$;
reset role;

-- ── The owner removes their own ──
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare affected integer; begin
  delete from public.news_saves where user_id = auth.uid() and post_id = current_setting('plot.t_new')::bigint;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'owner could not remove own save'; end if;
  raise notice 'PASS owner removes own save';
end $$;
reset role;

rollback;
\echo 'rolled back: Staging is unchanged'
