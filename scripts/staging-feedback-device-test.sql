-- Staging only, transactional; fictional rows, rolled back.
-- Proves 20261222150000: a signed-in person can send feedback and a report
-- with the device fields, and cannot write the columns the server owns.
\set ON_ERROR_STOP on
begin;
-- The insert triggers call notify-feedback / notify-report through pg_net,
-- which is not reliably transactional. Switch them off inside this
-- transaction so a test row can never email the owner; the rollback puts
-- them back.
alter table public.feedback disable trigger on_feedback_insert;
alter table public.reports disable trigger on_report_insert;

select id as owner from auth.users order by id limit 1 \gset
select id as other from auth.users where id <> :'owner' order by id limit 1 \gset
select set_config('plot.test_owner', :'owner', true);
select set_config('plot.test_other', :'other', true);

select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  me uuid := current_setting('plot.test_owner')::uuid;
  them uuid := current_setting('plot.test_other')::uuid;
begin
  -- What the current apps send.
  insert into public.feedback (user_id, user_email, type, message, attachments, platform, device_class, os, browser, app_version, screen)
    values (me, 'test@example.com', 'bug', 'device test', null, 'web', 'desktop', 'macOS', 'Chrome', null, '/settings');
  raise notice 'PASS feedback with device fields is accepted';

  -- What an iPhone build from before this change sends.
  insert into public.feedback (user_id, user_email, type, message) values (me, 'test@example.com', 'general', 'old build');
  raise notice 'PASS feedback from an older build (no device fields) is still accepted';

  insert into public.reports (reporter_id, reported_id, surface, reason, detail, platform, device_class, os, app_version)
    values (me, them, 'profile', 'spam', null, 'ios', 'phone', 'iOS 18.2', '1.10.0');
  raise notice 'PASS report with device fields is accepted';

  begin
    insert into public.feedback (user_id, type, message, linear_issue_id) values (me, 'bug', 'x', 'forged');
    raise exception 'FAIL a client marked its own feedback as already filed';
  exception when insufficient_privilege then
    raise notice 'PASS a client cannot set feedback.linear_issue_id';
  end;

  begin
    insert into public.feedback (user_id, type, message, notion_page_id) values (me, 'bug', 'x', 'forged');
    raise exception 'FAIL a client set feedback.notion_page_id';
  exception when insufficient_privilege then
    raise notice 'PASS a client cannot set feedback.notion_page_id';
  end;

  begin
    insert into public.reports (reporter_id, reported_id, surface, reason, status) values (me, them, 'profile', 'spam', 'dismissed');
    raise exception 'FAIL a client dismissed its own report';
  exception when insufficient_privilege then
    raise notice 'PASS a client cannot set reports.status';
  end;

  begin
    insert into public.reports (reporter_id, reported_id, surface, reason, linear_issue_id) values (me, them, 'profile', 'spam', 'forged');
    raise exception 'FAIL a client marked its own report as already filed';
  exception when insufficient_privilege then
    raise notice 'PASS a client cannot set reports.linear_issue_id';
  end;

  begin
    insert into public.feedback (user_id, type, message, platform) values (me, 'bug', 'x', 'android');
    raise exception 'FAIL an unknown platform was stored';
  exception when check_violation then
    raise notice 'PASS an unknown platform is refused';
  end;

  begin
    insert into public.feedback (user_id, type, message, screen) values (me, 'bug', 'x', repeat('a', 201));
    raise exception 'FAIL an over-long screen was stored';
  exception when check_violation then
    raise notice 'PASS an over-long screen is refused';
  end;

  begin
    insert into public.feedback (user_id, type, message) values (them, 'bug', 'not mine');
    raise exception 'FAIL feedback was saved under another account';
  exception when insufficient_privilege then
    raise notice 'PASS feedback cannot be saved under another account';
  end;
end $$;
reset role;

set local role anon;
do $$ begin
  begin
    insert into public.feedback (type, message) values ('bug', 'anon');
    raise exception 'FAIL anon inserted feedback';
  exception when insufficient_privilege then
    raise notice 'PASS anon cannot insert feedback';
  end;
end $$;
reset role;

rollback;
