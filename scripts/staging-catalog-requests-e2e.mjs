// End to end on PLOT Staging: the catalog-search requests a title page makes,
// against the deployed function and the real sources.
//
//   node --env-file-if-exists=.env scripts/staging-catalog-requests-e2e.mjs [search term]
//
// It searches for a book (default "the hobbit": one with well-known film
// adaptations), then for the first exact match checks:
//   detail   the description is fetched from Open Library once, then served as stored
//   alsoAs   the book's movies and shows come back, each as TMDB returned it;
//            one of them leads back to the book; a repeat costs nothing
//   quota    only the requests that reached a source were counted
//
// Run by hand: Staging's catalog-search must have the CATALOG_SEARCH_ENABLED
// secret set to "true" (it is normally unset), and it needs TMDB_API_KEY. It
// makes real requests to Open Library, Wikidata and TMDB. No id is written
// here: every id used comes out of a response.
//
// STAGING ONLY, the same account and guarantees as staging-book-import-e2e.mjs:
// the database connection goes through scripts/staging-sql.sh, which cannot
// reach production. The account is emptied before and after. Catalog rows
// (media_items, media_also_as) are shared cache and are left in place.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STAGING_REF = 'uzrhfivnhdcfieuaxzip';
const URL_BASE = `https://${STAGING_REF}.supabase.co`;
const EMAIL = 'plot-import-e2e@example.invalid';

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const term = (process.argv[2] || 'the hobbit').trim();
const publishable = process.env.PLOT_STAGING_PUBLISHABLE_KEY
  || (process.env.VITE_SUPABASE_URL?.includes(STAGING_REF) ? process.env.VITE_SUPABASE_ANON_KEY : '');
if (!process.env.PLOT_STAGING_DB_PASSWORD) fail('PLOT_STAGING_DB_PASSWORD is not set (the main checkout\'s .env).');
if (!publishable) fail('Staging\'s publishable key is not set: PLOT_STAGING_PUBLISHABLE_KEY, or a Staging VITE_SUPABASE_URL with VITE_SUPABASE_ANON_KEY.');

const work = mkdtempSync(join(tmpdir(), 'plot-catalog-requests-e2e-'));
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
  if (!uid) fail(`Could not prepare the Staging test account:\n${out}`);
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

/** How many requests the account has been counted for this hour. */
function counted(uid) {
  const out = stagingSql('counted', `select 'PASS count ' || coalesce((select request_count from public.catalog_search_quota where bucket = 'user:${uid}'), 0);`);
  return Number(out.match(/PASS count (\d+)/)?.[1] ?? NaN);
}

/** Forget what Staging has stored for this book, so the run exercises the real fetches. */
function forget(itemId, olid) {
  if (!/^[0-9a-f-]{36}$/.test(itemId) || !/^OL\d{1,12}W$/.test(olid)) throw new Error('unexpected ids from search');
  stagingSql('forget', `\\set ON_ERROR_STOP on
update public.media_items set details_fetched_at = null, description = null where id = '${itemId}';
delete from public.media_also_as where subject = 'openlibrary:${olid}';
`);
}

async function run() {
  const password = randomBytes(24).toString('hex');
  const uid = prepareAccount(password);
  console.log(`account ready (${uid.slice(0, 8)})`);

  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(URL_BASE, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await client.auth.signInWithPassword({ email: EMAIL, password });
  if (signedIn.error || signedIn.data.session?.user?.id !== uid) throw new Error(`Could not sign in: ${signedIn.error?.message || 'wrong account'}`);

  let failures = 0;
  const check = (ok, message) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); };
  const ask = async (body) => {
    const started = Date.now();
    const { data, error } = await client.functions.invoke('catalog-search', { body });
    return { data, status: error?.context?.status ?? 200, ms: Date.now() - started };
  };

  // 1. Search, and take the book whose title is exactly the term.
  // Open Library is sometimes too slow for the function's 5 second limit; the
  // function then answers failed=[book]. Try a few times and say how many it took.
  let search = await ask({ q: term, kinds: ['book'] });
  let tries = 1;
  while (search.status === 200 && search.data?.failed?.includes('book') && tries < 4) {
    await new Promise((r) => setTimeout(r, 3000));
    search = await ask({ q: term, kinds: ['book'] });
    tries += 1;
  }
  if (tries > 1) console.log(`  note: Open Library needed ${tries} tries`);
  if (search.status === 503) throw new Error('catalog-search is switched off on Staging (CATALOG_SEARCH_ENABLED is not "true")');
  const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const book = (search.data?.results || []).find((r) => r.id && plain(r.title) === plain(term));
  check(Boolean(book), `search for "${term}" found the book (${search.data?.results?.length ?? 0} results, failed=[${search.data?.failed ?? ''}], ${search.ms}ms)`);
  if (!book) return failures;
  console.log(`  ${book.title} / ${(book.creators || []).map((c) => c.name).join(', ')} (${book.sourceId})`);
  forget(book.id, book.sourceId);
  const afterSearch = counted(uid);

  // 2. The description: fetched once, then served as stored.
  const detail = await ask({ detail: book.id });
  const description = detail.data?.item?.description;
  check(typeof description === 'string' && description.length > 40 && Boolean(detail.data?.item?.details_fetched_at) && !detail.data?.failed?.length,
    `detail fetched a description (${description?.length ?? 0} characters, ${detail.ms}ms)`);
  if (description) console.log(`  "${description.slice(0, 140).replace(/\s+/g, ' ')}..."`);
  check(!/\]\(|\[\d+\]|-{4,}/.test(description || ''), 'the description carries no leftover link markup');
  const again = await ask({ detail: book.id });
  check(again.data?.item?.description === description, `a second detail request returns the stored description (${again.ms}ms)`);
  check(counted(uid) === afterSearch + 1, `detail was counted once, not twice (${counted(uid) - afterSearch})`);

  // 3. The book's movies and shows.
  const links = await ask({ alsoAs: { kind: 'book', id: book.id } });
  const screen = links.data?.links || [];
  check(screen.length > 0 && !links.data?.failed?.length, `alsoAs found ${screen.length} movie or show link(s) (failed=[${links.data?.failed ?? ''}], ${links.ms}ms)`);
  check(screen.every((l) => (l.kind === 'movie' || l.kind === 'tv') && Number.isInteger(l.tmdbId) && l.tmdbId > 0 && typeof l.title === 'string' && l.title),
    'every link has a kind, a TMDB id and TMDB\'s title');
  for (const l of screen) console.log(`    ${l.kind.padEnd(5)} ${l.year ?? '----'}  ${l.title}`);
  const repeat = await ask({ alsoAs: { kind: 'book', id: book.id } });
  // Stored as jsonb, which does not keep key order: compare what matters.
  const shape = (list) => JSON.stringify((list || []).map((l) => [l.kind, l.tmdbId, l.title, l.year, l.posterPath]));
  check(shape(repeat.data?.links) === shape(screen), `asking again returns the stored links (${repeat.ms}ms)`);
  check(counted(uid) === afterSearch + 2, `the links were counted once (${counted(uid) - afterSearch - 1})`);

  // 4. And back: one of those titles leads to the book.
  if (screen.length) {
    const from = screen[0];
    const back = await ask({ alsoAs: { kind: from.kind, tmdbId: from.tmdbId } });
    const books = back.data?.links || [];
    check(books.some((b) => b.kind === 'book' && b.id === book.id), `"${from.title}" links back to the book (${books.length} book(s), failed=[${back.data?.failed ?? ''}], ${back.ms}ms)`);
    for (const b of books) console.log(`    book  ${b.year ?? '----'}  ${b.title}`);
    const backAgain = await ask({ alsoAs: { kind: from.kind, tmdbId: from.tmdbId } });
    check(JSON.stringify((backAgain.data?.links || []).map((b) => b.id)) === JSON.stringify(books.map((b) => b.id)),
      `asking again returns the stored books (${backAgain.ms}ms)`);
  }

  // 5. Requests that are refused.
  const bad = await ask({ alsoAs: { kind: 'person', tmdbId: 1 } });
  check(bad.status === 400, `an unknown kind is refused (${bad.status})`);
  const missing = await ask({ alsoAs: { kind: 'book', id: '00000000-0000-4000-8000-000000000000' } });
  check(missing.status === 404, `a book that is not in the catalog is "not found" (${missing.status})`);
  const anon = createClient(URL_BASE, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedOut = await anon.functions.invoke('catalog-search', { body: { alsoAs: { kind: 'book', id: book.id } } });
  check(signedOut.error?.context?.status === 401, `a signed-out caller is refused (${signedOut.error?.context?.status ?? 200})`);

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
console.log(failures ? `✗ ${failures} catalog request check(s) failed on Staging` : '✓ detail and "Also as" work end to end on Staging');
process.exit(failures ? 1 : 0);
