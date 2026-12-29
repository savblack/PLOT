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
-- Vault, pg_net, and it never raises, so a missing secret or a slow function
-- cannot fail someone's upload. The check is after the fact by a second or two.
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

drop trigger if exists trg_screen_avatar on storage.objects;
create trigger trg_screen_avatar
  after insert or update on storage.objects
  for each row
  when (new.bucket_id = 'avatars')
  execute function public.notify_edge_function('screen-avatar');
