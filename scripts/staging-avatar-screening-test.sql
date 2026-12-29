-- Profile photo check (20261229110000_screen_avatars.sql).
-- The edge function itself is tested in supabase/functions/_shared/avatarScreening.test.ts;
-- this proves the database half: the trigger is on the bucket, an upload still
-- succeeds with it there, and the removal record is private.
-- The staging runner rolls back all fixture changes, and a rolled-back
-- transaction sends nothing: pg_net only posts on commit.
begin;

do $$
declare n int;
begin
  select count(*) into n from pg_trigger
   where tgrelid = 'storage.objects'::regclass and tgname in ('trg_screen_avatar_insert', 'trg_screen_avatar_update') and tgenabled = 'O';
  if n <> 2 then raise exception 'FAIL  the photo check triggers are not on storage.objects'; end if;
  raise notice 'PASS  the photo check is attached to storage';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}';

do $$
declare n int;
begin
  insert into storage.objects (bucket_id, name, owner, owner_id)
  values ('avatars', '467ce784-39eb-480e-8593-4632667fc9c3/avatar-screening-test.jpg',
          '467ce784-39eb-480e-8593-4632667fc9c3', '467ce784-39eb-480e-8593-4632667fc9c3');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL  a signed-in person could not upload their own photo'; end if;
  raise notice 'PASS  a signed-in person can still upload their own photo with the check in place';

  begin
    perform 1 from public.avatar_removals limit 1;
    raise exception 'FAIL  a signed-in person can read the removal record';
  exception when insufficient_privilege then
    raise notice 'PASS  a signed-in person cannot read the removal record';
  end;
end $$;

do $$
declare
  me constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  base text := 'https://uzrhfivnhdcfieuaxzip.supabase.co/storage/v1/object/public/avatars/';
begin
  update public.profiles set avatar_url = base || me || '/avatar.jpg?v=1767000000000' where id = me;
  update public.profiles set avatar_url = null where id = me;
  raise notice 'PASS  the photo address both apps save is accepted, and so is removing it';

  begin
    update public.profiles set avatar_url = 'https://example.com/anything.jpg' where id = me;
    raise exception 'FAIL  a photo address outside Plot was saved';
  exception when sqlstate '22023' then null;
  end;
  begin
    update public.profiles set avatar_url = base || 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb/avatar.jpg' where id = me;
    raise exception 'FAIL  another person''s photo address was saved';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'PASS  a photo address outside the person''s own folder is refused';
end $$;

reset role;
do $$
declare n int; m int;
begin
  select count(*) into n from net.http_request_queue where url like '%/functions/v1/screen-avatar';
  if n <> 1 then raise exception 'FAIL  the upload queued % calls to screen-avatar, expected 1', n; end if;
  raise notice 'PASS  the upload queued one call to screen-avatar';

  -- Bookkeeping that does not change the file must not send it again.
  update storage.objects set last_accessed_at = now()
   where bucket_id = 'avatars' and name = '467ce784-39eb-480e-8593-4632667fc9c3/avatar-screening-test.jpg';
  select count(*) into m from net.http_request_queue where url like '%/functions/v1/screen-avatar';
  if m <> n then raise exception 'FAIL  an update that did not change the file queued another check'; end if;
  raise notice 'PASS  an update that does not change the file queues nothing';

  -- A new upload over the same path does.
  update storage.objects set version = gen_random_uuid()::text, metadata = '{"eTag":"\"new\""}'::jsonb
   where bucket_id = 'avatars' and name = '467ce784-39eb-480e-8593-4632667fc9c3/avatar-screening-test.jpg';
  select count(*) into m from net.http_request_queue where url like '%/functions/v1/screen-avatar';
  if m <> n + 1 then raise exception 'FAIL  replacing the file did not queue a check'; end if;
  raise notice 'PASS  replacing the file queues a check';

  -- Another bucket stays quiet.
  insert into storage.objects (bucket_id, name)
  select id, 'avatar-screening-test/other.txt' from storage.buckets where id <> 'avatars' limit 1;
  select count(*) into n from net.http_request_queue where url like '%/functions/v1/screen-avatar';
  if n <> m then raise exception 'FAIL  a file in another bucket queued a photo check'; end if;
  raise notice 'PASS  a file in another bucket queues nothing';
end $$;

rollback;
