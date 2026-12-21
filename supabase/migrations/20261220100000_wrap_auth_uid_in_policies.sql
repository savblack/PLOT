-- Wrap the bare auth.uid() in five row-level security policies.
--
-- A bare auth.uid() in a policy is evaluated again for every row Postgres
-- looks at. (select auth.uid()) is evaluated once per statement. 20261013120000
-- did this for every policy that existed then; these five were added later
-- (media_library in 20261205110000 and 20261206150000, import_jobs in
-- 20261015090000, two days after that sweep was written) and missed it.
--
-- Only the auth.uid() call changes. Every other predicate is what is live,
-- including the can_track_media_item() check on media_library inserts and
-- updates. alter policy changes the expression in place: no drop, no gap
-- during which the table is unprotected, and the policy names, roles and
-- commands stay as they are. Behaviour is identical; this is a speed and
-- consistency fix only.

set lock_timeout = '5s';

alter policy media_library_select on public.media_library
  using (user_id = (select auth.uid()));

alter policy media_library_insert on public.media_library
  with check (user_id = (select auth.uid()) and public.can_track_media_item(media_item_id));

alter policy media_library_update on public.media_library
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.can_track_media_item(media_item_id));

alter policy media_library_delete on public.media_library
  using (user_id = (select auth.uid()));

alter policy import_jobs_owner_read on public.import_jobs
  using (user_id = (select auth.uid()));
