-- Close outside access to reviews until public profiles come back.
--
-- Owner decision (Savannah, 2026-12-22): public profiles and follows are
-- switched off in both apps (PUBLIC_PROFILES_ENABLED and FOLLOWS_ENABLED in
-- packages/core/features.js), but two select policies still let anyone the
-- old profile rule allowed read another person's review text (history.note)
-- straight from the REST API:
--
--   * history     "public profiles history is readable"
--                 owner OR (anon/authenticated AND can_view_profile(user_id))
--                 (20261013120000_rls_initplan.sql)
--   * feed_posts  "feed posts visible by profile visibility"
--                 can_view_profile(author_id), which copies rating and note
--                 from history (20260926090000_unified_profile_visibility.sql)
--
-- can_view_profile() is true for a public profile and for an accepted
-- follower, so a public account's reviews were readable by anyone holding the
-- publishable key. After this migration each table's select policy is the
-- owner only. Nothing else changes:
--
--   * history's insert, update and delete policies ("Users can ... their own
--     journal") are untouched, and the owner's own reads keep working through
--     the replacement select policy, which is the owner term of the old one.
--   * No column, row or table is dropped. Security definer functions and the
--     service role bypass RLS and are unaffected (feed_post_from_history
--     still writes feed_posts; list_notifications and suggested_users read
--     feed_posts as definer and return no note text).
--   * Other tables under the same rule (list_items, user_favourites,
--     user_top_lists, watching_progress) carry no review or note text and are
--     left as they are.
--
-- No live surface reads another person's history or feed_posts: the public
-- profile pages (web /u/:username, mobile u/[username] for anyone but the
-- owner, the Pages Function and sitemap) are all behind
-- PUBLIC_PROFILES_ENABLED = false, and nothing in either app reads feed_posts.
-- The og-card Edge Function's profile and post cards read both tables with the
-- publishable key; no live page links to them while profiles are off, and they
-- now fall back to the plain card.
--
-- TO RESTORE when public profiles come back, recreate the two policies as they
-- were (a new migration, not an edit to this one):
--
--   drop policy if exists "own history is readable" on public.history;
--   create policy "public profiles history is readable"
--     on public.history for select to public
--     using (
--       (select auth.uid()) = user_id
--       or (
--         (select current_user) in ('anon', 'authenticated')
--         and can_view_profile(user_id)
--       )
--     );
--
--   drop policy if exists "own feed posts are readable" on public.feed_posts;
--   create policy "feed posts visible by profile visibility" on public.feed_posts
--     for select to anon, authenticated
--     using (public.can_view_profile(author_id));
--
-- and flip the expectations in scripts/staging-review-access-test.sql and
-- scripts/staging-visibility-test.sql back.

drop policy if exists "public profiles history is readable" on public.history;
drop policy if exists "own history is readable" on public.history;
create policy "own history is readable"
  on public.history
  for select
  to public
  using ((select auth.uid()) = user_id);

drop policy if exists "feed posts visible by profile visibility" on public.feed_posts;
drop policy if exists "own feed posts are readable" on public.feed_posts;
create policy "own feed posts are readable"
  on public.feed_posts
  for select
  to authenticated
  using ((select auth.uid()) = author_id);
