-- Feedback and abuse reports: record where they were sent from, and stop a
-- client from writing the columns only the server should write.
--
-- WHY
-- 1. The owner needs to know whether feedback came from the website on a
--    desktop or from the iPhone app. Nobody is asked: the apps send a few
--    fields with the row (packages/core/clientContext.js) and notify-feedback
--    prints them as one "Sent from" line in her email and on the Linear issue.
--    Only these fields are kept: which app, desktop / phone / tablet, the
--    operating system and browser family, the app version, and the screen.
--    No IP address, no device model, no raw User-Agent.
-- 2. Feedback and reports are now filed in Linear, not Notion. That needs no
--    new sync columns: linear_issue_id, linear_issue_url, linear_synced_at and
--    linear_sync_error have been on both tables since before Notion, and are
--    used again. The notion_* columns stay, untouched: they are the record of
--    where older rows were filed, and the retry query still reads them.
-- 3. Both tables had a table-wide INSERT grant, so a signed-in client could
--    set linear_issue_id (or notion_page_id) on its own row and the server
--    would treat it as already filed and skip it. The grant is narrowed to the
--    columns the apps really send. Row-level security is unchanged.
--
-- This applies to PRODUCTION on merge. It is additive apart from the grant:
-- six nullable columns per table (five on reports), no backfill, no rewrite,
-- no dropped or renamed object. Existing rows keep null in the new columns.
--
-- Old iPhone builds and the current web app insert only user_id, user_email,
-- type, message and attachments into feedback, and reporter_id, reported_id,
-- surface, reason and detail into reports. Every one of those stays granted,
-- so nothing already installed loses the ability to send feedback or a report.
-- The service role (edge functions, delete-account, export-user-data) is not
-- subject to these grants.

-- ── 1. Device columns ────────────────────────────────────────────────────────
-- The checks are the server's side of the limits in clientContext.js: a client
-- cannot store an arbitrary platform or a long string here.

alter table public.feedback
  add column if not exists platform     text check (platform in ('web', 'ios')),
  add column if not exists device_class text check (device_class in ('desktop', 'phone', 'tablet')),
  add column if not exists os           text check (char_length(os) <= 40),
  add column if not exists browser      text check (char_length(browser) <= 40),
  add column if not exists app_version  text check (char_length(app_version) <= 20),
  add column if not exists screen       text check (char_length(screen) <= 200);

-- A report already says where in the app it was made (its `surface`), so it
-- has no `screen`.
alter table public.reports
  add column if not exists platform     text check (platform in ('web', 'ios')),
  add column if not exists device_class text check (device_class in ('desktop', 'phone', 'tablet')),
  add column if not exists os           text check (char_length(os) <= 40),
  add column if not exists browser      text check (char_length(browser) <= 40),
  add column if not exists app_version  text check (char_length(app_version) <= 20);

comment on column public.feedback.platform is 'Which app sent it: web or ios. Set by the app, never asked of the person.';
comment on column public.feedback.screen is 'The route the person was on, path only (no query string).';

-- ── 2. Column-level INSERT grants ────────────────────────────────────────────
-- Revoke the table-wide grant first: a column grant adds nothing while the
-- table-wide one stands. anon gets nothing back, because both insert policies
-- already require a signed-in user (user_id = auth.uid(), reporter_id =
-- auth.uid()), so anon could never insert a row.
--
-- To let a client write a new column later, add it here in a new migration and
-- to the row built in packages/core/feedback.js or useReport.js.
-- packages/core/tests/unit/feedbackGrants.test.js compares the two. Never grant
-- id, created_at, status, or any *_issue_*, *_page_* or *_sync_* column.

revoke insert on public.feedback from anon, authenticated;
grant insert (user_id, user_email, type, message, attachments,
              platform, device_class, os, browser, app_version, screen)
  on public.feedback to authenticated;

revoke insert on public.reports from anon, authenticated;
grant insert (reporter_id, reported_id, surface, reason, detail,
              platform, device_class, os, browser, app_version)
  on public.reports to authenticated;

-- ── 3. Guard ─────────────────────────────────────────────────────────────────
-- Fail the migration, and so change nothing, if the grants did not land as
-- written: a signed-in client must still be able to send feedback and a
-- report, and must not be able to mark either as already filed.

do $guard$
declare
  col text;
begin
  foreach col in array array['user_id', 'user_email', 'type', 'message', 'attachments',
                             'platform', 'device_class', 'os', 'browser', 'app_version', 'screen'] loop
    if not has_column_privilege('authenticated', 'public.feedback', col, 'INSERT') then
      raise exception 'authenticated cannot insert feedback.%', col;
    end if;
  end loop;
  foreach col in array array['reporter_id', 'reported_id', 'surface', 'reason', 'detail',
                             'platform', 'device_class', 'os', 'browser', 'app_version'] loop
    if not has_column_privilege('authenticated', 'public.reports', col, 'INSERT') then
      raise exception 'authenticated cannot insert reports.%', col;
    end if;
  end loop;
  foreach col in array array['id', 'created_at', 'linear_issue_id', 'linear_issue_url', 'linear_synced_at',
                             'linear_sync_error', 'notion_page_id', 'notion_sync_error'] loop
    if has_column_privilege('authenticated', 'public.feedback', col, 'INSERT')
       or has_column_privilege('anon', 'public.feedback', col, 'INSERT') then
      raise exception 'a client can still insert feedback.%', col;
    end if;
    if has_column_privilege('authenticated', 'public.reports', col, 'INSERT')
       or has_column_privilege('anon', 'public.reports', col, 'INSERT') then
      raise exception 'a client can still insert reports.%', col;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.reports', 'status', 'INSERT') then
    raise exception 'a client can still insert reports.status';
  end if;
end
$guard$;
