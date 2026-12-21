-- STEP 2 of 2 (renamed from 20261221110000, a version another migration took first, so production skipped it): a custom list can now hold a movie and a show that share a TMDB number.
--
-- 20261221100100 added user_custom_list_items_list_media_tmdb_key, unique on
-- (list_id, media_type, tmdb_id), and moved every writer onto it. It kept the
-- old (list_id, tmdb_id) key only so installed clients that still upsert with
-- on_conflict=list_id,tmdb_id would not fail. The only iPhone build in anyone's
-- hands is the owner's own TestFlight build, and the web app has been sending the
-- new key since that merge, so the old key can go now. A browser tab opened
-- before that merge and never reloaded would fail an add to a custom list until
-- it reloads.
--
-- Nothing else uses it: the SQL writers use a bare `on conflict do nothing`,
-- and the other upserts on `list_id,tmdb_id` (media-sync, trakt-sync) write the
-- watchlist table list_items, not this one.
--
-- contracts: user_custom_list_items_list_id_tmdb_id_key (custom-list code uses the media_type key since #2049; the remaining list_id,tmdb_id upserts target list_items, a different table; no installed iPhone build other than the owner's)

set local lock_timeout = '5s';

alter table public.user_custom_list_items
  drop constraint if exists user_custom_list_items_list_id_tmdb_id_key;
