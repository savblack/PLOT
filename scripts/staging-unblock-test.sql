-- Proof that a block removes the follows between two people in both
-- directions, and that undoing the block does not put them back.
--
--   pnpm run staging:test -- unblock
--
-- WHY: this is the intended behaviour (Savannah, 29 Dec 2026). Unblocking is
-- "you may see each other again", not "you follow each other again": a follow
-- that came back by itself would put someone in a follower list they never
-- chose to rejoin. staging-block-test.sql proves a block hides identity; its
-- fixtures hold no follow between the two people it blocks, so it cannot see
-- this. The App Review notes (docs/launch/app-review-notes.md) rely on it:
-- a reviewer who blocks @plotreader leaves the demo account with no follower.
--
-- Same fixture accounts as staging-block-test.sql. Everything is rolled back.
\set ON_ERROR_STOP on
\set A '''467ce784-39eb-480e-8593-4632667fc9c3'''
\set B '''e4e955fb-19f0-4e7d-b234-29c8eafa88fb'''
\set A_CLAIMS '''{"sub":"467ce784-39eb-480e-8593-4632667fc9c3","role":"authenticated"}'''
\set B_CLAIMS '''{"sub":"e4e955fb-19f0-4e7d-b234-29c8eafa88fb","role":"authenticated"}'''

begin;

-- Fixtures as postgres. The claims are pinned for the reason given in
-- staging-block-test.sql (a pooled backend can carry request.jwt.claims = '').
set local request.jwt.claims = '{"role":"service_role"}';
update public.profiles set is_public = true where id in (:A, :B);
delete from public.user_blocks where (blocker_id = :A and blocked_id = :B) or (blocker_id = :B and blocked_id = :A);
delete from public.follows where (follower_id = :A and following_id = :B) or (follower_id = :B and following_id = :A);
insert into public.follows (follower_id, following_id, status) values
  (:A, :B, 'accepted'),
  (:B, :A, 'accepted');

select case when count(*) = 2 then 'PASS' else 'FAIL' end || '  before: A and B follow each other'
  from public.follows where (follower_id = :A and following_id = :B) or (follower_id = :B and following_id = :A);

\echo ''
\echo '=== A blocks B, through the real RLS path ==='
set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;
insert into public.user_blocks (blocker_id, blocked_id) values (:A, :B);

reset role;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || '  the block removed A''s follow of B'
  from public.follows where follower_id = :A and following_id = :B;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || '  the block removed B''s follow of A'
  from public.follows where follower_id = :B and following_id = :A;

\echo ''
\echo '=== A unblocks B, through the real RLS path ==='
set local role authenticated;
set local request.jwt.claims = :A_CLAIMS;
delete from public.user_blocks where blocker_id = :A and blocked_id = :B;

reset role;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || '  the block itself is gone'
  from public.user_blocks where blocker_id = :A and blocked_id = :B;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || '  unblocking did not put A''s follow of B back'
  from public.follows where follower_id = :A and following_id = :B;
select case when count(*) = 0 then 'PASS' else 'FAIL' end || '  unblocking did not put B''s follow of A back'
  from public.follows where follower_id = :B and following_id = :A;

\echo ''
\echo '=== and either of them can choose to follow again ==='
set local role authenticated;
set local request.jwt.claims = :B_CLAIMS;
do $$
begin
  insert into public.follows (follower_id, following_id, status)
  values ('e4e955fb-19f0-4e7d-b234-29c8eafa88fb', '467ce784-39eb-480e-8593-4632667fc9c3', 'accepted');
  raise notice 'PASS  B can follow A again after the unblock';
exception when others then
  raise notice 'FAIL  B cannot follow A after the unblock: %', sqlerrm;
end $$;

reset role;
rollback;
\echo ''
\echo 'rolled back — Staging is exactly as it was'
