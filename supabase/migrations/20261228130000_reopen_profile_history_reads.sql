-- Let a visitor read a profile's history again, now that public profiles are back.
--
-- Owner decision (Savannah, 2026-12-28): public profiles and follows are
-- switched back on (PUBLIC_PROFILES_ENABLED and FOLLOWS_ENABLED in
-- packages/core/features.js), and she said yes to this change on the same day.
--
-- 20261222230000_close_cross_user_review_reads.sql made history and feed_posts
-- readable by their owner only, because profiles were off. With profiles on,
-- the profile page (packages/core/usePublicProfile.js), the server-rendered
-- page (functions/u/[username].js) and the share image (og-card) read history
-- as the visitor and got nothing: a watched count of 0, no recent titles, no
-- average rating.
--
-- This puts the two select policies back exactly as they were before
-- 20261222230000 (its "TO RESTORE" comment):
--
--   * history     owner OR (anon/authenticated AND can_view_profile(user_id))
--   * feed_posts  can_view_profile(author_id)
--
-- can_view_profile() is true for the owner, a public profile and an accepted
-- follower, and false across a block in either direction (not_blocked). A
-- private profile's history stays closed to everyone but its accepted
-- followers.
--
-- WHAT THIS REOPENS, on purpose: a row is readable whole, so a public
-- profile's review text (history.note, copied into feed_posts.note) and
-- ratings are readable through the REST API by anyone holding the publishable
-- key, as they were until 22 Dec 2026. That is what "public profile" has
-- always meant here; it is the reason this needed Savannah's yes.
--
-- Nothing else changes: history's insert, update and delete policies are
-- untouched, and no column, row or table is dropped. Safe to run twice.
--
-- TO CLOSE AGAIN: recreate the two owner-only policies from 20261222230000 in
-- a new migration and flip scripts/staging-review-access-test.sql back.

drop policy if exists "own history is readable" on public.history;
drop policy if exists "public profiles history is readable" on public.history;
create policy "public profiles history is readable"
  on public.history
  for select
  to public
  using (
    (select auth.uid()) = user_id
    or (
      (select current_user) in ('anon', 'authenticated')
      and can_view_profile(user_id)
    )
  );

drop policy if exists "own feed posts are readable" on public.feed_posts;
drop policy if exists "feed posts visible by profile visibility" on public.feed_posts;
create policy "feed posts visible by profile visibility"
  on public.feed_posts
  for select
  to anon, authenticated
  using (public.can_view_profile(author_id));
