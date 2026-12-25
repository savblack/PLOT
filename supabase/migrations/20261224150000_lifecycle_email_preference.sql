-- Tips and updates by email: the switch for the lifecycle series.
--
-- Owner decision, 24 Dec 2026: everyone who signs up gets the lifecycle
-- emails (the welcome, then day 2 to day 30), with a clear way to say no at
-- sign-up, in Settings and in every email. This replaces draft PR #2140, which
-- would have sent day 2 to day 30 only to marketing opt-ins.
--
-- This is not the digest. profiles.marketing_emails (20260803000000) stays the
-- express opt-in for the weekly digest, default false, and nothing here
-- touches it.
--
--   profiles.lifecycle_emails   true unless the person said no. The welcome
--                               ignores it; day 2 to day 30 need it.
--
-- Who writes it:
--   - the person, from Settings (the column grant below)
--   - sign-up, when "Don't email me tips and updates" was ticked: the app puts
--     lifecycle_emails = false in the new user's metadata, and the trigger in
--     section 2 copies it onto the profile row the signup trigger creates
--   - an email's Unsubscribe link, through the email-preferences edge
--     function and the service-role-only function in section 4
-- profiles-changed mirrors it to Brevo's LIFECYCLE_EMAILS contact attribute,
-- which is what the lifecycle-mail Worker reads (section 3).
--
-- Additive only. Adding a boolean column with a constant default does not
-- rewrite the table. Every existing account reads true, which sends nothing:
-- the series is off (LIFECYCLE_SEND_ENABLED) and only accounts created after
-- its go-live date are ever eligible.

-- Wait at most 10 seconds for a lock, then fail and change nothing, rather
-- than queue every profile read behind this migration.
set local lock_timeout = '10s';

-- 1. The switch ---------------------------------------------------------------

alter table public.profiles
  add column if not exists lifecycle_emails boolean not null default true;

-- The Settings toggle writes it through updateProfile (packages/core/profile.js).
-- packages/core/tests/unit/profileGrants.test.js checks this grant exists.
grant update (lifecycle_emails) on public.profiles to authenticated;

-- 2. The sign-up choice -------------------------------------------------------
-- handle_new_user (20260914090000) inserts the profile row inside the
-- auth.users insert, so the new user's metadata is readable here. Only an
-- explicit "false" counts, and the metadata can only ever turn emails off:
-- anything else leaves the column default alone. A separate trigger so the
-- signup trigger's body is not retyped (docs/ops/migrations.md).

create or replace function public.lifecycle_emails_from_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
      from auth.users u
     where u.id = new.id
       and u.raw_user_meta_data ->> 'lifecycle_emails' = 'false'
  ) then
    new.lifecycle_emails := false;
  end if;
  return new;
end;
$$;

-- A trigger fires without an execute check on the caller, so nobody needs
-- execute; called directly it would only raise.
revoke all on function public.lifecycle_emails_from_signup() from public, anon, authenticated;

create or replace trigger lifecycle_emails_from_signup
  before insert on public.profiles
  for each row execute function public.lifecycle_emails_from_signup();

-- 3. Tell Brevo when it changes ----------------------------------------------
-- Same trigger as 20261222100100 with lifecycle_emails added to the WHEN, so
-- a Settings change or an unsubscribe reaches profiles-changed. The insert
-- trigger already fires for every new profile. create or replace keeps the
-- lock light (see that migration for why).

create or replace trigger "profiles-changed-brevo-sync-update"
  after update on public.profiles
  for each row
  when (
    old.username is distinct from new.username
    or old.first_name is distinct from new.first_name
    or old.is_premium is distinct from new.is_premium
    or old.marketing_emails is distinct from new.marketing_emails
    or old.lifecycle_emails is distinct from new.lifecycle_emails
  )
  execute function public.notify_edge_function('profiles-changed');

-- 4. Unsubscribe from an email ------------------------------------------------
-- The email-preferences edge function calls this after checking the link's
-- signature. The link carries an address, not an account id, so the account is
-- found here. Only ever turns emails off. Returns true when an account matched.
-- Service-role only: execute is taken away from everyone else below.

create or replace function public.unsubscribe_lifecycle_emails(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Auth stores addresses lowercased, and the link's address is lowercased
  -- before it is signed. A scan of auth.users, but this runs only when
  -- someone unsubscribes from an email.
  select u.id into v_id
    from auth.users u
   where u.email = lower(btrim(p_email))
   limit 1;
  if v_id is null then return false; end if;

  update public.profiles
     set lifecycle_emails = false
   where id = v_id
     and lifecycle_emails;

  return true;
end;
$$;

revoke all on function public.unsubscribe_lifecycle_emails(text) from public, anon, authenticated;
grant execute on function public.unsubscribe_lifecycle_emails(text) to service_role;

set local lock_timeout to default;
