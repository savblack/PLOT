-- media_integrations: a signed-in person can read their own connection rows
-- but can no longer write to them.
--
-- The table holds a person's Plex, Trakt and Simkl connections, including the
-- encrypted tokens, the one-time login PIN, the server a sync talks to
-- (selected_server, plex_servers) and the sync lease (sync_started_at). It
-- was created with Supabase's default grants, so `authenticated` could insert,
-- update and delete every column, limited only by "your own row" policies. A
-- person could therefore set their own status, token columns, PIN, redirect
-- address or selected_server directly, none of which the server expects a
-- client to choose.
--
-- No app writes to this table. Every write comes from an edge function using
-- the service role (trakt-sync, simkl-sync, media-sync, tracking-worker,
-- delete-account) or from a security definer function (control_tracking,
-- save_tracking_tokens, select_plex_tracking_source, finish_tracking_page,
-- enqueue_*). The apps only select: packages/core/useWatchlist.js,
-- useTrackingJobs.js and the web and mobile Trakt, Simkl and Plex hooks, and
-- export-user-data reads with select('*') under the person's own session.
--
-- So: remove every write privilege and keep SELECT. The existing select, insert
-- and update policies stay as they are; with no privilege behind the insert and
-- update policies they allow nothing, and removing them is a separate cleanup.
-- service_role and the table owner are untouched. Column-level SELECT is not
-- narrowed here because export-user-data's select('*') would then fail; see the
-- pull request for that follow-up.

set lock_timeout = '5s';

revoke all on public.media_integrations from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.media_integrations from authenticated;
grant select on public.media_integrations to authenticated;
