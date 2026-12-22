-- Call profiles-changed only when a profile change matters to Brevo.
--
-- The "profiles-changed-brevo-sync" trigger (20260814120000) fired on every
-- insert and every update of public.profiles, and each firing is an HTTP call
-- that starts the profiles-changed edge function. That function mirrors four
-- fields to Brevo (username, first_name, is_premium, marketing_emails) and
-- answers "skipped" for everything else.
--
-- Everything else is nearly all of it. record_account_session (20261116120000)
-- updates session_count and last_session_at at the start of every visit, so
-- each visit by each signed-in person started the function for nothing. So do
-- saves of ui_prefs, home_layout, the time zone, region and the other
-- settings.
--
-- Now the update trigger has a WHEN clause naming those four columns, so an
-- unrelated update makes no HTTP call at all. A new profile still always
-- calls the function, as before. The function is unchanged, and still checks
-- the same four fields itself (TRACKED_FIELDS and marketing_emails in
-- supabase/functions/profiles-changed/index.ts): add a field there and here
-- together.
--
-- Two triggers replace one because a WHEN clause that reads OLD cannot sit on
-- an insert trigger. The insert one keeps the old name.
--
-- create or replace, not drop and create: dropping a trigger takes the
-- strongest lock on profiles, which every read of a profile has to queue
-- behind. Written with a drop, this file hit "deadlock detected" in 3 of 40
-- Staging test runs; written this way, in none of the next 40. Replacing
-- needs only the lock that creating a trigger does, which reads pass through.

-- Wait at most 10 seconds for the lock, then fail and change nothing, rather
-- than queue every profile save behind this migration.
set local lock_timeout = '10s';

create or replace trigger "profiles-changed-brevo-sync"
  after insert on public.profiles
  for each row execute function public.notify_edge_function('profiles-changed');

create or replace trigger "profiles-changed-brevo-sync-update"
  after update on public.profiles
  for each row
  when (
    old.username is distinct from new.username
    or old.first_name is distinct from new.first_name
    or old.is_premium is distinct from new.is_premium
    or old.marketing_emails is distinct from new.marketing_emails
  )
  execute function public.notify_edge_function('profiles-changed');

set local lock_timeout to default;
