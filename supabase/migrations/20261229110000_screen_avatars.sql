-- Check a profile photo when it is uploaded.
--
-- Usernames, names, bios, links (20261228140000) and list names
-- (20261229100000) are screened in the database. A photo needs something that
-- can look at it: the screen-avatar edge function sends it to OpenAI's
-- moderation endpoint (Savannah's choice, 29 Dec 2026) and takes it down when
-- it shows sexual content, gore or self-harm.
--
-- The trigger is on storage.objects, not on profiles.avatar_url. Both apps
-- upload to `<user id>/avatar.jpg` and then save a URL that differs only by a
-- cache-busting query string, so a person can replace the file without ever
-- touching their profile row. Every write of an object in the bucket is what
-- has to be checked.
--
-- It reuses notify_edge_function (20260814120000): bearer and base URL from
-- Vault, sent with pg_net after commit. A missing Vault secret is a warning
-- there, not an error, and a slow or failing function is never seen by the
-- upload. The check is after the fact by a second or two.
--
-- The function deletes a flagged file. A delete does not fire this trigger, so
-- there is no loop.
--
-- Nothing here looks at photos that are already uploaded.

-- One row per photo taken down, so there is a record when someone writes in to
-- say we got it wrong (the community guidelines invite that). Which categories
-- matched, never the image. Only the service role reads or writes it.
create table if not exists public.avatar_removals (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  categories text[] not null,
  removed_at timestamptz not null default now()
);

create index if not exists avatar_removals_user_id_idx on public.avatar_removals (user_id);

alter table public.avatar_removals enable row level security;
revoke all on table public.avatar_removals from public, anon, authenticated;

-- Two triggers, because an update has an OLD row to compare and an insert does
-- not. The update one fires only when the file itself changed (a new upload
-- over the same path gets a new version and eTag). Without that condition any
-- bookkeeping update to these rows, such as a Storage upgrade touching every
-- object, would send every existing photo to be checked at once.
drop trigger if exists trg_screen_avatar on storage.objects;
drop trigger if exists trg_screen_avatar_insert on storage.objects;
create trigger trg_screen_avatar_insert
  after insert on storage.objects
  for each row
  when (new.bucket_id = 'avatars')
  execute function public.notify_edge_function('screen-avatar');

drop trigger if exists trg_screen_avatar_update on storage.objects;
create trigger trg_screen_avatar_update
  after update on storage.objects
  for each row
  when (new.bucket_id = 'avatars' and (
    old.version is distinct from new.version
    or (old.metadata ->> 'eTag') is distinct from (new.metadata ->> 'eTag')
    or old.name is distinct from new.name
    or old.bucket_id is distinct from new.bucket_id
  ))
  execute function public.notify_edge_function('screen-avatar');

-- A profile photo has to be one of the person's own files in that bucket.
-- profiles.avatar_url was free text: a signed-in person could point it at any
-- image on the internet, which nothing here would ever look at. Checked only
-- when a signed-in person changes it; existing values, sign-up and the service
-- role are left alone, as with the text screening.
create or replace function public.check_avatar_url()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or new.avatar_url is null
     or (tg_op = 'UPDATE' and new.avatar_url is not distinct from old.avatar_url) then
    return new;
  end if;
  if new.avatar_url !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/' || new.id::text || '/[^?#]+(\?[^#]*)?$') then
    raise exception 'avatar_url_not_allowed'
      using errcode = '22023',
            hint = 'A profile photo must be a file uploaded to the person''s own avatars folder.';
  end if;
  return new;
end;
$$;

revoke all on function public.check_avatar_url() from public, anon, authenticated;

drop trigger if exists trg_check_avatar_url on public.profiles;
create trigger trg_check_avatar_url
  before insert or update of avatar_url on public.profiles
  for each row execute function public.check_avatar_url();
