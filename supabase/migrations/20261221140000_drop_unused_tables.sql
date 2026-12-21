-- Drop eleven tables nothing uses any more.
--
-- Savannah, 21 Dec 2026: delete them. Checked on production the same day:
-- no function, view, cron job or app code reads or writes any of them, and the
-- only foreign keys point from the six operator_* child tables to operator_posts.
-- None holds user data. Row counts: operator_posts 3, operator_post_channel_variants 6,
-- operator_publish_attempts 3, operator_sync_links 2, operator_approval_decisions 1
-- (the shelved operator desk, docs/ops/operator-desk-shelved.md), tvmaze_show_links 82
-- (a cache from the removed exact episode times), and 0 in the rest.
-- The nightly database dump keeps a copy for as long as it is retained.
--
-- profiles / notification_preferences.watchlist_availability_alerts (a column) stays.
-- episode_airings stays: installed iPhone builds still read it.

-- contracts: operator_approval_decisions (shelved operator desk; no code, function or job names it)
-- contracts: operator_publish_attempts (shelved operator desk; no code, function or job names it)
-- contracts: operator_post_notes (shelved operator desk; no code, function or job names it)
-- contracts: operator_post_media (shelved operator desk; no code, function or job names it)
-- contracts: operator_post_channel_variants (shelved operator desk; no code, function or job names it)
-- contracts: operator_sync_links (shelved operator desk; no code, function or job names it)
-- contracts: operator_channel_accounts (shelved operator desk; no code, function or job names it)
-- contracts: operator_posts (shelved operator desk; no code, function or job names it)
-- contracts: marketing_tokens (empty; no code, function or job names it)
-- contracts: tvmaze_show_links (cache from the removed exact episode times; nothing reads it)
-- contracts: watchlist_availability_alerts (empty; push availability alerts were removed)

drop table if exists public.operator_approval_decisions;
drop table if exists public.operator_publish_attempts;
drop table if exists public.operator_post_notes;
drop table if exists public.operator_post_media;
drop table if exists public.operator_post_channel_variants;
drop table if exists public.operator_sync_links;
drop table if exists public.operator_channel_accounts;
drop table if exists public.operator_posts;
drop table if exists public.marketing_tokens;
drop table if exists public.tvmaze_show_links;
drop table if exists public.watchlist_availability_alerts;
