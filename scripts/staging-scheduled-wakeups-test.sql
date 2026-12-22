-- Prove on Staging that the database calls an edge function only when there
-- is work, after 20261222100000 (imports and push) and 20261222100100
-- (profiles-changed).
--
--   pnpm run staging:test -- scheduled-wakeups
--
-- WHY: production's small server was woken 480 times a day by three polling
-- jobs, and every visit started the profiles-changed function for nothing.
-- The fix moves the "is there work?" question into SQL. A question that is
-- too strict would silently lose an import or a push alert, so each rule is
-- checked both ways: no call when idle, a call when there is work.
--
-- HOW A CALL IS COUNTED: every net.http_post is logged to public.pg_net_calls
-- by 20261111190000, with the function name as `target`. pg_net's worker
-- cannot see this uncommitted transaction, so nothing is really sent.
-- Everything is in one transaction ending in rollback.
\set ON_ERROR_STOP on
begin;

-- ── fixture (as postgres) ─────────────────────────────────────────────────────
set local request.jwt.claims = '{"role":"service_role"}';
-- Only this script's jobs, devices and calls may count.
update public.import_jobs set status = 'cancelled', lease_token = null, lease_until = null
  where status in ('queued','running','retry_wait');
delete from public.push_tokens;
delete from public.pg_net_calls;

-- The calls need the two Vault secrets. Staging has them; a project that lost
-- them gets stand-ins for the length of this transaction.
do $$ begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'edge_webhook_bearer') then
    perform vault.create_secret('staging-test-bearer', 'edge_webhook_bearer');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'edge_webhook_base_url') then
    perform vault.create_secret('https://staging-test.invalid', 'edge_webhook_base_url');
  end if;
end $$;

create function pg_temp.calls(p_target text) returns integer language sql as
  $$ select count(*)::integer from public.pg_net_calls where target = p_target $$;

-- ── 1. imports start themselves ──────────────────────────────────────────────
do $$
declare
  a constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  b constant uuid := 'e4e955fb-19f0-4e7d-b234-29c8eafa88fb';
  first_job uuid; second_job uuid; other_job uuid; job jsonb; n integer;
begin
  perform public.run_import_worker_tick();
  if pg_temp.calls('import-worker') <> 0 then raise exception 'FAIL the tick called the worker with nothing queued'; end if;
  raise notice 'PASS an idle tick makes no call';

  insert into public.import_jobs(user_id, kind, source, files) values (a, 'file', 'imdb', '{}') returning id into first_job;
  if pg_temp.calls('import-worker') <> 1 then raise exception 'FAIL queueing an import did not call the worker (% calls)', pg_temp.calls('import-worker'); end if;
  raise notice 'PASS queueing an import calls the worker at once';

  job := public.claim_import_job();
  if (job ->> 'id')::uuid <> first_job then raise exception 'FAIL the queued job was not claimable'; end if;
  if pg_temp.calls('import-worker') <> 1 then raise exception 'FAIL claiming a job called the worker again'; end if;
  raise notice 'PASS claiming a job makes no call';

  -- A second source for the same account waits behind the running one:
  -- claim_import_job would skip it, so there is no point calling.
  -- created_at is a second later so claims below take the first job first:
  -- every now() in one transaction is the same instant.
  insert into public.import_jobs(user_id, kind, source, files, created_at)
    values (a, 'file', 'letterboxd', '{}', now() + interval '1 second') returning id into second_job;
  if pg_temp.calls('import-worker') <> 1 then raise exception 'FAIL a job queued behind a running one called the worker'; end if;
  raise notice 'PASS a job queued behind the account''s running import makes no call';

  -- A run that moved the job on, the way import-worker does it: progress is
  -- saved slice by slice (progress_import_job), then the pause repeats the
  -- values already saved. The next run is called for at once.
  perform public.progress_import_job(first_job, (job ->> 'lease_token')::uuid,
    '{"phase":"resolve","progress_done":0,"progress_total":300,"checkpoint":{"offset":0}}'::jsonb);
  perform public.progress_import_job(first_job, (job ->> 'lease_token')::uuid,
    '{"progress_done":100,"checkpoint":{"offset":100}}'::jsonb);
  if pg_temp.calls('import-worker') <> 1 then raise exception 'FAIL saving progress called the worker'; end if;
  perform public.finish_import_slice(first_job, (job ->> 'lease_token')::uuid,
    '{"progress_done":100,"checkpoint":{"offset":100}}'::jsonb, false);
  if pg_temp.calls('import-worker') <> 2 then raise exception 'FAIL a paused import did not call for its next run'; end if;
  raise notice 'PASS an import with more to do calls the worker for its next run';

  -- A run that ends where it was claimed (a books import told to slow down)
  -- must not loop: only the tick retakes it.
  job := public.claim_import_job();
  if (job ->> 'id')::uuid <> first_job then raise exception 'FAIL expected the first job again, got %', job ->> 'id'; end if;
  perform public.finish_import_slice(first_job, (job ->> 'lease_token')::uuid,
    '{"progress_done":100,"checkpoint":{"offset":100}}'::jsonb, false);
  if pg_temp.calls('import-worker') <> 2 then raise exception 'FAIL a run that made no progress called the worker again'; end if;
  perform public.run_import_worker_tick();
  if pg_temp.calls('import-worker') <> 3 then raise exception 'FAIL the tick did not retake a job the kick left alone'; end if;
  raise notice 'PASS a run with no progress is left to the tick, which takes it';

  -- The pause before the write: the phase was already saved as "write".
  job := public.claim_import_job();
  perform public.progress_import_job(first_job, (job ->> 'lease_token')::uuid, '{"phase":"write","progress_done":300}'::jsonb);
  perform public.finish_import_slice(first_job, (job ->> 'lease_token')::uuid, '{"phase":"write"}'::jsonb, false);
  if pg_temp.calls('import-worker') <> 4 then raise exception 'FAIL the pause before the write did not call for the next run'; end if;
  raise notice 'PASS the pause before the write calls the worker';

  -- A failed slice waits (retry_wait in the future): no call now, the tick later.
  job := public.claim_import_job();
  perform public.fail_import_job((job ->> 'id')::uuid, (job ->> 'lease_token')::uuid, 'staging test', 600, false);
  n := pg_temp.calls('import-worker');
  -- The waiting second job is claimable now that nothing of this account runs.
  if n <> 5 then raise exception 'FAIL after a failure the account''s next job was not called for (% calls)', n; end if;
  update public.import_jobs set status = 'cancelled' where id = second_job;
  perform public.run_import_worker_tick();
  if pg_temp.calls('import-worker') <> n then raise exception 'FAIL a retry still waiting was called for'; end if;
  update public.import_jobs set available_at = now() - interval '1 second' where id = first_job;
  perform public.run_import_worker_tick();
  if pg_temp.calls('import-worker') <> n + 1 then raise exception 'FAIL the tick did not call for a retry whose wait is over'; end if;
  raise notice 'PASS a retry waits for its time, then the tick calls the worker';

  -- The last slice: done, nothing else waiting, so no call. Then another
  -- account's job finishing while this account's waits does call.
  job := public.claim_import_job();
  n := pg_temp.calls('import-worker');
  perform public.finish_import_slice((job ->> 'id')::uuid, (job ->> 'lease_token')::uuid, '{"imported":3}'::jsonb, true);
  if pg_temp.calls('import-worker') <> n then raise exception 'FAIL finishing the only import called the worker'; end if;
  if (select status from public.import_jobs where id = first_job) <> 'succeeded' then raise exception 'FAIL the import did not finish'; end if;
  raise notice 'PASS finishing the last import makes no call';

  insert into public.import_jobs(user_id, kind, source, files) values (b, 'file', 'imdb', '{}') returning id into other_job;
  job := public.claim_import_job();
  insert into public.import_jobs(user_id, kind, source, files, status, available_at)
    values (a, 'file', 'netflix', '{}', 'retry_wait', now() - interval '1 minute');
  n := pg_temp.calls('import-worker');
  perform public.finish_import_slice(other_job, (job ->> 'lease_token')::uuid, '{"imported":1}'::jsonb, true);
  if pg_temp.calls('import-worker') <> n + 1 then raise exception 'FAIL a finished import did not call for the job waiting behind it'; end if;
  raise notice 'PASS when one import finishes, the next waiting job is called for';
end $$;

-- ── 2. profiles-changed only for what Brevo mirrors ──────────────────────────
do $$
declare
  a constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  n integer := pg_temp.calls('profiles-changed');
begin
  update public.profiles set session_count = session_count + 1, last_session_at = now() where id = a;
  update public.profiles set timezone = 'Australia/Sydney' where id = a;
  update public.profiles set ui_prefs = coalesce(ui_prefs, '{}'::jsonb) where id = a;
  -- Named but unchanged: still no call.
  update public.profiles set first_name = first_name, marketing_emails = marketing_emails where id = a;
  if pg_temp.calls('profiles-changed') <> n then
    raise exception 'FAIL an unrelated profile update called profiles-changed (% calls)', pg_temp.calls('profiles-changed') - n;
  end if;
  raise notice 'PASS a visit, a time zone and a settings save make no call';

  update public.profiles set first_name = 'Staging wake test' where id = a;
  if pg_temp.calls('profiles-changed') <> n + 1 then raise exception 'FAIL a first name change did not call profiles-changed'; end if;
  update public.profiles set marketing_emails = not marketing_emails where id = a;
  if pg_temp.calls('profiles-changed') <> n + 2 then raise exception 'FAIL a consent change did not call profiles-changed'; end if;
  update public.profiles set username = 'wake_test_' || substr(md5(random()::text), 1, 10) where id = a;
  if pg_temp.calls('profiles-changed') <> n + 3 then raise exception 'FAIL a username change did not call profiles-changed'; end if;
  raise notice 'PASS first name, email consent and username changes each call it once';

  if (select count(*) from pg_trigger where tgrelid = 'public.profiles'::regclass and not tgisinternal
        and tgname in ('profiles-changed-brevo-sync', 'profiles-changed-brevo-sync-update')) <> 2 then
    raise exception 'FAIL the insert and update triggers are not both present';
  end if;
  raise notice 'PASS a new profile still has its own trigger';
end $$;

-- ── 3. push: a call only when an alert is waiting ────────────────────────────
do $$
declare
  a constant uuid := '467ce784-39eb-480e-8593-4632667fc9c3';
  token constant text := 'ExponentPushToken[staging-wake-test]';
  utc_hour integer := extract(hour from now() at time zone 'UTC')::integer;
  awake text; asleep text; note uuid; show integer; n integer;
  -- Etc/GMT+N is N hours BEHIND UTC. Pick the zones where it is noon and 2 AM.
  noon integer := ((utc_hour - 12 + 12) % 24) - 12;
  night integer := ((utc_hour - 2 + 12 + 24) % 24) - 12;
begin
  awake := 'Etc/GMT' || case when noon >= 0 then '+' else '-' end || abs(noon);
  asleep := 'Etc/GMT' || case when night >= 0 then '+' else '-' end || abs(night);
  if public.push_local_hour(awake) <> 12 or public.push_local_hour(asleep) <> 2 then
    raise exception 'FAIL local hour: % is %, % is %', awake, public.push_local_hour(awake), asleep, public.push_local_hour(asleep);
  end if;
  if public.push_local_hour(null) <> extract(hour from now() at time zone 'America/New_York')::integer
     or public.push_local_hour('PST') is not null or public.push_local_hour('UTC+5') is not null
     or public.push_local_hour('Mars/Phobos') is not null then
    raise exception 'FAIL local hour: no zone must be Eastern, and a zone Postgres may misread must be unknown';
  end if;
  raise notice 'PASS local hour: real zones read, no zone is Eastern, doubtful zones are unknown';

  update public.profiles set timezone = awake where id = a;
  insert into public.notification_preferences (user_id, push_enabled) values (a, true)
    on conflict (user_id) do update set push_enabled = true, streaming_alerts = true, episode_push = true;
  update public.notification_preferences set push_enabled_at = now() - interval '1 hour' where user_id = a;

  perform public.run_push_job('send-push');
  if pg_temp.calls('send-push') <> 0 then raise exception 'FAIL send-push was called with no device'; end if;

  insert into public.push_tokens (token, user_id, platform) values (token, a, 'ios');
  perform public.run_push_job('send-push');
  if pg_temp.calls('send-push') <> 0 then raise exception 'FAIL send-push was called with a device but no alert waiting'; end if;
  raise notice 'PASS a device with nothing to send makes no call (this used to call every 15 minutes)';

  -- An id TMDB gave Staging earlier, never a guessed one (AGENTS.md). The mute
  -- tables refuse the usual stand-in of -1.
  select h.tmdb_id into show from public.history h where h.tmdb_id > 0 limit 1;
  insert into public.notifications (user_id, type, tmdb_id, media_type, media_title, season_number, episode_number)
    values (a, 'new_episode', coalesce(show, -1), 'tv', 'Staging wake test', 1, 2) returning id into note;

  if not public.push_send_waiting() then raise exception 'FAIL a new alert for an awake person with a device is not seen as waiting'; end if;
  perform public.run_push_job('send-push');
  if pg_temp.calls('send-push') <> 1 then raise exception 'FAIL send-push was not called for a waiting alert'; end if;
  raise notice 'PASS an alert waiting for a device calls send-push';

  update public.profiles set timezone = asleep where id = a;
  if public.push_send_waiting() then raise exception 'FAIL an alert was seen as sendable at 2 AM local'; end if;
  update public.profiles set timezone = 'Mars/Phobos' where id = a;
  if not public.push_send_waiting() then raise exception 'FAIL an unreadable zone must leave the decision to the function'; end if;
  update public.profiles set timezone = awake where id = a;
  raise notice 'PASS quiet hours hold the call; an unreadable zone does not';

  update public.notification_preferences set episode_push = false where user_id = a;
  if public.push_send_waiting() then raise exception 'FAIL episode alerts off still counted as waiting'; end if;
  update public.notification_preferences set episode_push = true where user_id = a;

  update public.notification_preferences set push_enabled_at = now() + interval '1 minute' where user_id = a;
  if public.push_send_waiting() then raise exception 'FAIL an alert from before the opt-in counted as waiting'; end if;
  update public.notification_preferences set push_enabled_at = now() - interval '1 hour' where user_id = a;

  if show is not null then
    insert into public.episode_alert_mutes (user_id, tmdb_id) values (a, show) on conflict do nothing;
    if public.push_send_waiting() then raise exception 'FAIL a muted show counted as waiting'; end if;
    delete from public.episode_alert_mutes where user_id = a and tmdb_id = show;
  else
    raise notice 'SKIP mute check: Staging has no history row to borrow a title id from';
  end if;

  update public.notifications set created_at = now() - interval '3 days' where id = note;
  if public.push_send_waiting() then raise exception 'FAIL an alert older than two days counted as waiting'; end if;
  update public.notifications set created_at = now() where id = note;
  if not public.push_send_waiting() then raise exception 'FAIL the alert stopped counting after the checks above were undone'; end if;
  raise notice 'PASS switched off, before opt-in, muted and older than two days make no call';

  insert into public.push_deliveries (notification_id, token, status, attempts, claimed_at)
    values (note, token, 'failed', 1, now() - interval '1 hour');
  if not public.push_send_waiting() then raise exception 'FAIL a failed send with tries left is not seen as waiting'; end if;
  update public.push_deliveries set attempts = 3 where notification_id = note;
  if public.push_send_waiting() then raise exception 'FAIL a send out of tries counted as waiting'; end if;
  update public.push_deliveries set status = 'pending', attempts = 1 where notification_id = note;
  if not public.push_send_waiting() then raise exception 'FAIL an abandoned claim is not seen as waiting'; end if;

  -- Sent: nothing more to send, and receipts are asked for only after 15 minutes.
  update public.push_deliveries set status = 'sent', provider_ref = 'staging-wake-ticket', sent_at = now() - interval '5 minutes'
    where notification_id = note;
  if public.push_send_waiting() then raise exception 'FAIL a sent alert counted as waiting'; end if;
  n := pg_temp.calls('send-push');
  perform public.run_push_job('send-push');
  if pg_temp.calls('send-push') <> n then raise exception 'FAIL send-push was called after everything was sent'; end if;
  raise notice 'PASS failed and abandoned sends are retried; sent and exhausted ones make no call';

  perform public.run_push_job('push-receipts');
  if pg_temp.calls('push-receipts') <> 0 then raise exception 'FAIL receipts were asked for 5 minutes after sending'; end if;
  update public.push_deliveries set sent_at = now() - interval '20 minutes' where notification_id = note;
  perform public.run_push_job('push-receipts');
  if pg_temp.calls('push-receipts') <> 1 then raise exception 'FAIL receipts were not asked for 20 minutes after sending'; end if;
  update public.push_deliveries set receipted_at = now() where notification_id = note;
  perform public.run_push_job('push-receipts');
  if pg_temp.calls('push-receipts') <> 1 then raise exception 'FAIL receipts were asked for with none outstanding'; end if;
  raise notice 'PASS receipts are asked for only when one is outstanding and old enough';
end $$;

rollback;
