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
   where tgrelid = 'storage.objects'::regclass and tgname = 'trg_screen_avatar' and tgenabled = 'O';
  if n <> 1 then raise exception 'FAIL  trg_screen_avatar is not on storage.objects'; end if;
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

reset role;
do $$
declare n int;
begin
  select count(*) into n from net.http_request_queue where url like '%/functions/v1/screen-avatar';
  if n < 1 then raise exception 'FAIL  the upload did not queue a call to screen-avatar'; end if;
  raise notice 'PASS  the upload queued a call to screen-avatar';
end $$;

rollback;
