-- media_integrations: a signed-in person can read their own connection rows
-- but no longer the secret columns in them.
--
-- 20261220100100 took away every write. This is the read half. The table holds
-- the encrypted Plex, Trakt and Simkl tokens (and their iv, refresh and PKCE
-- companions), the one-time Plex login PIN (auth_pin_id, auth_pin_code) and the
-- companion device_token_hash. `authenticated` still had table-wide SELECT, so
-- anyone signed in could read their own copy of all of it through the API.
--
-- Nothing the apps do needs those columns. The apps select only status-style
-- columns (packages/core/useWatchlist.js, useTrackingJobs.js, the web and
-- mobile Trakt, Simkl and Plex hooks). Every function that handles a token runs
-- as the service role (trakt-sync, simkl-sync, media-sync, tracking-worker,
-- delete-account) or is a security definer function, and none of them is
-- affected by a grant to `authenticated`. export-user-data was the one reader
-- using select('*') under the person's own session; it now names the columns
-- below (supabase/functions/export-user-data/collect.js) and needs redeploying
-- with this migration.
--
-- Column-level privileges: revoke the table-wide SELECT, then grant SELECT on
-- the columns a person may see. The row policy ("your own rows") is unchanged
-- and still applies on top. A column added to this table later is unreadable to
-- a client until a migration lists it here, which is the safe default. A
-- `select *` or an explicit secret column now fails with "permission denied".
-- plex_servers is kept readable because installed iPhone builds still select
-- it; it holds only server names and ids (scrubbed by 20260917100000 and
-- written through publicPlexResources). service_role and the table owner are
-- untouched.

set lock_timeout = '5s';

revoke select on public.media_integrations from anon, authenticated;

grant select (
  id,
  user_id,
  provider,
  display_name,
  status,
  last_sync_at,
  last_error,
  created_at,
  updated_at,
  plex_account,
  plex_servers,
  selected_server,
  auth_expires_at,
  sync_started_at,
  trakt_token_expires_at,
  trakt_redirect_uri,
  simkl_token_expires_at,
  simkl_redirect_uri,
  simkl_last_activity
) on public.media_integrations to authenticated;
