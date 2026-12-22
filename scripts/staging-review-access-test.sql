-- Proof that a review (history.note) is readable by its owner only, while
-- public profiles are switched off (20261222230000).
--
--   pnpm run staging:test -- review-access
--
-- WHY: before that migration, a PUBLIC profile's history rows, review text
-- included, were readable by anyone with the publishable key, and feed_posts
-- copied the same note under the same rule. The worst case is therefore a
-- public profile with an accepted follower, so that is the fixture. Four
-- viewpoints: the owner (A), an accepted follower (B), a signed-in stranger
-- (C) and an anonymous reader. B, C and anon catch a policy that is too BROAD;
-- the owner section catches one that is too NARROW, by running the reads and
-- writes the apps make on their own history.
--
-- Every check raises on failure, so a regression fails the runner rather than
-- printing a FAIL line nobody reads. Everything is in one transaction ending
-- in rollback. The title is copied from a row Staging already holds (it came
-- from TMDB); no TMDB id is written here.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set B '''e4e955fb-19f0-4e7d-b234-29c8eafa88fb'''
\set C '''6afcff23-4194-4724-af1b-08328ff81f48'''
\set A_CLAIMS '''{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}'''
\set B_CLAIMS '''{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}'''
\set C_CLAIMS '''{"sub":"6afcff23-4194-4724-af1b-08328ff81f48","role":"authenticated"}'''

begin;

-- ── fixtures (as postgres) ───────────────────────────────────────────────────
set local request.jwt.claims = '{"role":"service_role"}';

-- Movies and TV are writable for A whatever Staging's free-plan state is
-- (see staging-screen-read-only-test.sql).
delete from public.free_type_rule;
delete from public.account_free_type where user_id in (:A, :B, :C);

-- One real history row to copy from.
create temporary table review_fixture as select h.* from public.history h limit 1;
do $$ begin
  if not exists (select 1 from review_fixture) then
    raise exception 'Staging needs an existing watched title for this proof';
  end if;
end $$;
delete from public.history h using review_fixture f
  where h.tmdb_id = f.tmdb_id and h.media_type = f.media_type and h.user_id = :A;
update review_fixture set user_id = :A, note = 'review-access test: secret review', rating = 4;
do $$
declare v_cols text; v_vals text;
begin
  select string_agg(quote_ident(column_name), ', '), string_agg(quote_ident(column_name), ', ')
    into v_cols, v_vals
  from information_schema.columns
  where table_schema = 'public' and table_name = 'history' and column_name <> 'id' and is_generated = 'NEVER';
  execute format('insert into public.history (%s) select %s from review_fixture', v_cols, v_vals);
end $$;
select tmdb_id as t1, media_type as m1 from review_fixture
\gset

-- The history trigger (feed_post_from_history) may already have written this
-- post; either way A ends up with a feed post carrying the review.
insert into public.feed_posts (author_id, source_type, tmdb_id, media_type, note)
  values (:A, 'watch', :t1, :'m1', 'review-access test: secret review')
  on conflict (author_id, source_type, tmdb_id, media_type)
  do update set note = excluded.note;

-- A is PUBLIC and B follows A: can_view_profile(A) is true for B, C and anon,
-- which is exactly what used to open A's reviews to them.
update public.profiles set is_public = true where id = :A;
delete from public.user_blocks where (blocker_id, blocked_id) in ((:A, :B), (:B, :A), (:A, :C), (:C, :A));
delete from public.follows where (follower_id, following_id) in ((:B, :A), (:C, :A));
insert into public.follows (follower_id, following_id) values (:B, :A);
-- A follow of a public profile is accepted at once; approve it only if it waited.
update public.follows set status = 'accepted' where follower_id = :B and following_id = :A and status = 'pending';

do $$ begin
  if not exists (select 1 from public.follows where follower_id = 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb'
                   and following_id = '467ce784-39eb-480e-8593-4632667fc9c3' and status = 'accepted') then
    raise exception 'fixture broken: B should be an accepted follower of A';
  end if;
  if not public.can_view_profile('467ce784-39eb-480e-8593-4632667fc9c3') then
    raise exception 'fixture broken: A should pass can_view_profile (public profile)';
  end if;
end $$;

-- ── a check that raises ──────────────────────────────────────────────────────
create function pg_temp.expect(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if not p_ok then raise exception 'FAIL  %', p_label; end if;
  raise notice 'PASS  %', p_label;
end $$;
grant execute on function pg_temp.expect(boolean, text) to anon, authenticated;

\echo ''
\echo '=== the policies are owner-only ==='
select pg_temp.expect(
  (select string_agg(polname, ',' order by polname) from pg_policy where polrelid = 'public.history'::regclass and polcmd = 'r')
    = 'own history is readable',
  'history has one select policy, "own history is readable"');
select pg_temp.expect(
  (select string_agg(polname, ',' order by polname) from pg_policy where polrelid = 'public.feed_posts'::regclass and polcmd = 'r')
    = 'own feed posts are readable',
  'feed_posts has one select policy, "own feed posts are readable"');
select pg_temp.expect(
  (select count(*) from pg_policy where polrelid = 'public.history'::regclass and polcmd in ('a', 'w', 'd')) = 3,
  'history keeps its three owner write policies');

\echo ''
\echo '=== As B (accepted follower of public A) ==='
set local role authenticated;
set local request.jwt.claims = :B_CLAIMS;
select pg_temp.expect((select count(*) from public.history where user_id = :A) = 0,
  'follower cannot read A''s history');
select pg_temp.expect((select count(*) from public.history where note like 'review-access test%') = 0,
  'follower cannot find A''s review by its text');
select pg_temp.expect((select count(*) from public.feed_posts where author_id = :A) = 0,
  'follower cannot read A''s feed posts (they copy the review)');

\echo ''
\echo '=== As C (signed in, not following) ==='
set local request.jwt.claims = :C_CLAIMS;
select pg_temp.expect((select count(*) from public.history where user_id = :A) = 0,
  'stranger cannot read A''s history');
select pg_temp.expect((select count(*) from public.feed_posts where author_id = :A) = 0,
  'stranger cannot read A''s feed posts');
do $$
declare n int;
begin
  update public.history set note = 'tampered' where user_id = '467ce784-39eb-480e-8593-4632667fc9c3';
  get diagnostics n = row_count;
  perform pg_temp.expect(n = 0, 'stranger cannot change A''s review');
end $$;

\echo ''
\echo '=== As anon ==='
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select pg_temp.expect((select count(*) from public.history where user_id = :A) = 0,
  'anon cannot read A''s history');
select pg_temp.expect((select count(*) from public.history where note is not null) = 0,
  'anon cannot read any review at all');
select pg_temp.expect((select count(*) from public.feed_posts) = 0,
  'anon cannot read any feed post');

\echo ''
\echo '=== As A (owner): the app paths still work ==='
set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;
-- useHistory / userMedia: read the full row, review included.
select pg_temp.expect(
  (select count(*) from public.history where user_id = :A and tmdb_id = :t1 and media_type = :'m1'
     and note = 'review-access test: secret review' and rating = 4) = 1,
  'owner reads their own review');
-- usePublicProfile on the owner's own page: count and ratings.
select pg_temp.expect((select count(*) from public.history where user_id = :A) >= 1,
  'owner counts their own history');
select pg_temp.expect((select count(*) from public.history where user_id = :A and rating is not null) >= 1,
  'owner reads their own ratings');
select pg_temp.expect((select count(*) from public.feed_posts where author_id = :A) >= 1,
  'owner still reads their own feed posts');
do $$
declare n int;
begin
  update public.history set note = 'review-access test: edited'
   where user_id = '467ce784-39eb-480e-8593-4632667fc9c3'
     and note = 'review-access test: secret review';
  get diagnostics n = row_count;
  perform pg_temp.expect(n = 1, 'owner edits their own review');
end $$;
select pg_temp.expect(
  (select count(*) from public.history where user_id = :A and note = 'review-access test: edited') = 1,
  'owner reads the edited review back');
do $$
declare n int;
begin
  delete from public.history
   where user_id = '467ce784-39eb-480e-8593-4632667fc9c3'
     and note = 'review-access test: edited';
  get diagnostics n = row_count;
  perform pg_temp.expect(n = 1, 'owner deletes their own watched title');
end $$;

rollback;
