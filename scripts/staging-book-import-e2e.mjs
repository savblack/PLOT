// End to end on PLOT Staging: upload one Goodreads or StoryGraph export and
// check that the deployed import-worker matches the books and saves them to
// the account's library.
//
//   node --env-file-if-exists=.env scripts/staging-book-import-e2e.mjs <export.csv>
//
// A sibling of staging-import-e2e.mjs (watch-history files), run by hand for
// now: it needs a real export file, and Staging's import-worker must have the
// CATALOG_SEARCH_ENABLED secret set to "true". It makes real requests to Open
// Library, counted against the test account's search allowance.
//
// It uploads and queues the job directly (storage upload, then the
// enqueue_file_import_job RPC) instead of through @plot/core's
// startFileImport, because startFileImport refuses a books job while the
// app's MEDIA_CATALOG_ENABLED switch is off. Everything after that (the
// queue, the worker, the catalog cache, the library rows) is the real chain.
//
// STAGING ONLY, same account and the same guarantees as staging-import-e2e.mjs:
// the database connection goes through scripts/staging-sql.sh, which cannot
// reach production. The account is emptied before and after.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STAGING_REF = 'uzrhfivnhdcfieuaxzip';
const URL_BASE = `https://${STAGING_REF}.supabase.co`;
const EMAIL = 'plot-import-e2e@example.invalid';
const JOB_TIMEOUT_MS = 8 * 60_000;
const POLL_MS = 4000;

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const exportPath = process.argv[2];
if (!exportPath) fail('Give the export file: scripts/staging-book-import-e2e.mjs <export.csv>');
const text = readFileSync(exportPath, 'utf8');

const publishable = process.env.PLOT_STAGING_PUBLISHABLE_KEY
  || (process.env.VITE_SUPABASE_URL?.includes(STAGING_REF) ? process.env.VITE_SUPABASE_ANON_KEY : '');
if (!process.env.PLOT_STAGING_DB_PASSWORD) fail('PLOT_STAGING_DB_PASSWORD is not set (the main checkout\'s .env).');
if (!publishable) fail('Staging\'s publishable key is not set: PLOT_STAGING_PUBLISHABLE_KEY, or a Staging VITE_SUPABASE_URL with VITE_SUPABASE_ANON_KEY.');

const { parseBookExport } = await import('../packages/core/bookImportParsing.js');
const parsed = parseBookExport(text);
if (!parsed.source) fail('This is not a Goodreads or StoryGraph library export.');
console.log(`${parsed.source} export: ${parsed.entries.length} books, ${parsed.entries.filter(e => e.isbns.length).length} with an ISBN`);

const work = mkdtempSync(join(tmpdir(), 'plot-book-import-e2e-'));
function stagingSql(name, sql) {
  const file = join(work, `${name}.sql`);
  writeFileSync(file, sql, { mode: 0o600 });
  try {
    return execFileSync('bash', [join(ROOT, 'scripts', 'staging-sql.sh'), file], { encoding: 'utf8', env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    fail(`Staging SQL "${name}" failed:\n${error.stdout || ''}${error.stderr || ''}`);
  }
}

// Same emptying rule as staging-import-e2e.mjs: this one account's rows only.
const EMPTY_ACCOUNT = `
  for pass in 1..2 loop
    for t in select c.table_name from information_schema.columns c
      join information_schema.tables b on b.table_schema = c.table_schema and b.table_name = c.table_name and b.table_type = 'BASE TABLE'
      where c.table_schema = 'public' and c.column_name = 'user_id' and c.table_name <> 'profiles' loop
      begin
        execute format('delete from public.%I where user_id = $1', t.table_name) using uid;
      exception when others then null;
      end;
    end loop;
  end loop;
  delete from public.catalog_search_quota where bucket in ('user:' || uid::text, 'burst:' || uid::text);`;

function prepareAccount(password) {
  const out = stagingSql('prepare', `\\set ON_ERROR_STOP on
begin;
do $$
declare uid uuid; t record; pass integer;
begin
  select id into uid from auth.users where email = '${EMAIL}';
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change, email_change_token_new, created_at, updated_at)
    values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${EMAIL}', now(),
      '{"provider":"email","providers":["email"]}', '{}', '', '', '', '', now(), now());
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
    values (gen_random_uuid(), uid, uid::text, 'email',
      jsonb_build_object('sub', uid::text, 'email', '${EMAIL}', 'email_verified', true), now(), now(), now());
  end if;
  update auth.users set encrypted_password = extensions.crypt('${password}', extensions.gen_salt('bf')),
    email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = uid;
  ${EMPTY_ACCOUNT}
  raise notice 'PASS account %', uid;
end $$;
commit;
`);
  const uid = out.match(/PASS account ([0-9a-f-]{36})/)?.[1];
  if (!uid) fail(`Could not prepare the Staging import account:\n${out}`);
  return uid;
}

function emptyAccount() {
  stagingSql('empty', `\\set ON_ERROR_STOP on
begin;
do $$
declare uid uuid; t record; pass integer;
begin
  select id into uid from auth.users where email = '${EMAIL}';
  if uid is null then raise notice 'PASS nothing to empty'; return; end if;
  ${EMPTY_ACCOUNT}
  update auth.users set encrypted_password = null where id = uid;
  raise notice 'PASS account emptied';
end $$;
commit;
`);
}

/** Queue the file as the apps would, minus the app-side switch. */
async function queue(client, uid, source) {
  const jobId = randomUUID();
  const path = `${uid}/${jobId}/${basename(exportPath).replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const body = new TextEncoder().encode(text);
  const up = await client.storage.from('import-uploads').upload(path, body, { contentType: 'text/csv', upsert: false });
  if (up.error) throw new Error(`upload failed: ${up.error.message}`);
  const { data, error } = await client.rpc('enqueue_file_import_job', {
    p_job: jobId, p_source: source, p_files: [path], p_entry: 'import_page',
    p_content_hash: createHash('sha256').update(body).digest('hex'),
  });
  if (error) throw new Error(`could not queue: ${error.message}`);
  return data;
}

async function runJob(client, session, callWorker, uid, label) {
  const job = await queue(client, uid, parsed.source);
  const started = Date.now();
  let row = null;
  let last = '';
  while (Date.now() - started < JOB_TIMEOUT_MS) {
    await new Promise(r => setTimeout(r, POLL_MS));
    const { data } = await client.from('import_jobs')
      .select('status,phase,progress_done,progress_total,imported,duplicates,failed,review_count,attempts,checkpoint,last_error').eq('id', job.id).maybeSingle();
    row = data;
    const now = `${row?.status}/${row?.phase} ${row?.progress_done}/${row?.progress_total}`;
    if (now !== last) { console.log(`  ${label}: ${now} (${Math.round((Date.now() - started) / 1000)}s)`); last = now; }
    if (row && ['succeeded', 'partial', 'failed', 'cancelled'].includes(row.status)) break;
    await callWorker('import-worker', session, { job: job.id }).catch(() => {});
  }
  return { row, seconds: Math.round((Date.now() - started) / 1000) };
}

async function run() {
  const password = randomBytes(24).toString('hex');
  const uid = prepareAccount(password);
  console.log(`account ready (${uid.slice(0, 8)})`);

  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(URL_BASE, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await client.auth.signInWithPassword({ email: EMAIL, password });
  if (signedIn.error || signedIn.data.session?.user?.id !== uid) throw new Error(`Could not sign in: ${signedIn.error?.message || 'wrong account'}`);
  const session = signedIn.data.session;
  const { configure } = await import('../packages/core/config.js');
  configure({ supabaseUrl: URL_BASE, supabaseAnonKey: publishable, supabaseClient: client });
  const { callAuthenticatedFunction } = await import('../packages/core/functions.js');

  let failures = 0;
  const check = (ok, message) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); };
  const total = parsed.entries.length;

  // 1. The first import.
  const first = await runJob(client, session, callAuthenticatedFunction, uid, 'first import');
  const a = first.row;
  const leftOut = Number(a?.checkpoint?.leftOut) || 0;
  check(a?.status === 'succeeded' && a.imported > 0 && a.failed === 0,
    `first import: status=${a?.status ?? 'timed out'} imported=${a?.imported ?? 0} duplicates=${a?.duplicates ?? 0} failed=${a?.failed ?? 0} unmatched=${leftOut} in ${first.seconds}s${a?.last_error ? ` error="${String(a.last_error).slice(0, 200)}"` : ''}`);
  check((a?.imported ?? 0) + (a?.duplicates ?? 0) + (a?.failed ?? 0) + leftOut === total,
    `every book is accounted for (${(a?.imported ?? 0) + (a?.duplicates ?? 0) + (a?.failed ?? 0) + leftOut} of ${total})`);

  // 2. What the account can see of its own library.
  const { data: library, error: libraryError } = await client.from('media_library')
    .select('status, rating, note, started_at, finished_at, progress_unit, media_items(kind, title, creators, source, external_ids)');
  check(!libraryError && library?.length === a?.imported, `the account's library holds ${library?.length ?? 0} books (the job said ${a?.imported ?? 0})`);
  const by = (status) => (library || []).filter(r => r.status === status).length;
  console.log(`  statuses: finished ${by('finished')}, in_progress ${by('in_progress')}, planned ${by('planned')}, dropped ${by('dropped')}, paused ${by('paused')}`);
  check((library || []).every(r => r.media_items?.kind === 'book' && r.media_items?.source === 'openlibrary' && r.progress_unit === 'percent'),
    'every row is a book from Open Library, with progress in percent');
  const rated = parsed.entries.filter(e => e.rating).length;
  check((library || []).filter(r => r.rating).length > 0 || rated === 0, `ratings came across (${(library || []).filter(r => r.rating).length} rated rows; the file rates ${rated})`);
  const noted = parsed.entries.filter(e => e.note).length;
  check((library || []).filter(r => r.note).length > 0 || noted === 0, `notes came across (${(library || []).filter(r => r.note).length}; the file has ${noted})`);
  check((library || []).filter(r => r.finished_at).every(r => r.status === 'finished'), 'a finish date appears only on finished books');
  for (const r of library || []) console.log(`    ${r.status.padEnd(11)} ${r.rating ?? '-'}  ${r.media_items.title} / ${(r.media_items.creators || []).map(c => c.name).slice(0, 2).join(', ')}`);

  // 3. The same file again: nothing new, nothing overwritten.
  const second = await runJob(client, session, callAuthenticatedFunction, uid, 'second import');
  const b = second.row;
  check(b?.status === 'succeeded' && b.imported === 0 && b.failed === 0 && b.duplicates >= (a?.imported ?? 0),
    `importing the same file again adds nothing: status=${b?.status ?? 'timed out'} imported=${b?.imported ?? 0} duplicates=${b?.duplicates ?? 0} failed=${b?.failed ?? 0} in ${second.seconds}s`);
  const { count } = await client.from('media_library').select('id', { count: 'exact', head: true });
  check(count === library?.length, `the library still holds ${count} books`);

  // 4. Nothing left in the upload bucket.
  const { data: left } = await client.storage.from('import-uploads').list(uid);
  check(!left?.length, `the uploads were removed (${left?.length ?? 0} folders left)`);

  await client.auth.signOut({ scope: 'local' }).catch(() => {});
  return failures;
}

let failures = 1;
try {
  failures = await run();
} catch (error) {
  console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`);
} finally {
  emptyAccount();
  rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `✗ ${failures} book import check(s) failed on Staging` : '✓ the export imported end to end on Staging');
process.exit(failures ? 1 : 0);
