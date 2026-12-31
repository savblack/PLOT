// End to end on PLOT Staging: an audiobook search and the item's detail,
// against the deployed catalog-search function and the real Hardcover API.
//
//   node --env-file-if-exists=.env scripts/staging-audiobook-e2e.mjs [search term]
//
// It searches for an audiobook (default "project hail mary"), then for the
// first exact match checks:
//   search   audiobooks come back with a catalog id, and nothing in the answer
//            names Hardcover's image host
//   cover    a title Plot holds no cover for yet shows one on the first search (Plot's
//            catalog-cover function), and afterwards the cover is Plot's own copy in the
//            catalog-covers bucket, and it loads
//   detail   narrators and length are fetched from Hardcover once, then served as stored
//   again    searching again reuses the cover and does not blank what detail stored
//   all      a search with no kinds includes audiobooks
//   also as  the audiobook links to its book and the book back to it
//
// Run by hand: Staging's catalog-search must have CATALOG_SEARCH_ENABLED set to
// "true" and HARDCOVER_API_TOKEN set. It makes real requests to Hardcover (a
// few of the key's 5,000 a day). No id is written here: every id used comes
// out of a response.
//
// STAGING ONLY, the same account and guarantees as staging-catalog-requests-e2e.mjs:
// the database connection goes through scripts/staging-sql.sh, which cannot
// reach production. The account is emptied before and after. Catalog rows
// (media_items, media_audiobook) and covers are shared cache and are left in place.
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
const COVER_PREFIX = `${URL_BASE}/storage/v1/object/public/catalog-covers/hardcover/`;

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const term = (process.argv[2] || 'project hail mary').trim();
const publishable = process.env.PLOT_STAGING_PUBLISHABLE_KEY
  || (process.env.VITE_SUPABASE_URL?.includes(STAGING_REF) ? process.env.VITE_SUPABASE_ANON_KEY : '');
if (!process.env.PLOT_STAGING_DB_PASSWORD) fail('PLOT_STAGING_DB_PASSWORD is not set (the main checkout\'s .env).');
if (!publishable) fail('Staging\'s publishable key is not set: PLOT_STAGING_PUBLISHABLE_KEY, or a Staging VITE_SUPABASE_URL with VITE_SUPABASE_ANON_KEY.');

const work = mkdtempSync(join(tmpdir(), 'plot-audiobook-e2e-'));
function stagingSql(name, sql) {
  const file = join(work, `${name}.sql`);
  writeFileSync(file, sql, { mode: 0o600 });
  try {
    return execFileSync('bash', [join(ROOT, 'scripts', 'staging-sql.sh'), file], { encoding: 'utf8', env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    fail(`Staging SQL "${name}" failed:\n${error.stdout || ''}${error.stderr || ''}`);
  }
}

// Same emptying rule as staging-catalog-requests-e2e.mjs: this one account's rows only.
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

/** Forget the detail Staging has stored for this audiobook, so the run exercises the real fetch. */
function forget(itemId) {
  if (!/^[0-9a-f-]{36}$/.test(itemId)) throw new Error('unexpected id from search');
  stagingSql('forget', `\\set ON_ERROR_STOP on
update public.media_items set details_fetched_at = null where id = '${itemId}' and source = 'hardcover';
delete from public.media_audiobook where media_item_id = '${itemId}';
`);
}

/** What the catalog stores for the item, straight from the database. */
function stored(itemId) {
  const out = stagingSql('stored', `select 'PASS row ' || coalesce((
    select jsonb_build_object('cover', i.cover_url, 'narrators', a.narrators, 'length', a.length_min, 'asin', a.asin)::text
    from public.media_items i left join public.media_audiobook a on a.media_item_id = i.id where i.id = '${itemId}'), 'null');`);
  return JSON.parse(out.match(/PASS row (.*)/)?.[1] ?? 'null');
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
  const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // 1. Search audiobooks only, and take the one whose title is exactly the term.
  const search = await ask({ q: term, kinds: ['audiobook'] });
  if (search.status === 503) throw new Error('catalog-search is switched off on Staging (CATALOG_SEARCH_ENABLED is not "true")');
  const results = search.data?.results || [];
  check(results.length > 0 && !search.data?.failed?.length,
    `search for "${term}" found ${results.length} audiobook(s) (failed=[${search.data?.failed ?? ''}], ${search.ms}ms)`);
  check(results.every((r) => r.kind === 'audiobook' && r.group === 'books' && r.source === 'hardcover' && r.id),
    'every result is an audiobook from Hardcover with a catalog id');
  check(!JSON.stringify(search.data).includes('hardcover.app'), 'nothing in the answer names Hardcover\'s image host');
  for (const r of results) console.log(`    ${r.year ?? '----'}  ${r.title} / ${(r.creators || []).map((c) => c.name).join(', ')}${r.coverUrl ? '' : '  (no cover)'}`);
  let item = results.find((r) => plain(r.title) === plain(term));
  check(Boolean(item), 'one of them is titled exactly what was searched for');
  if (!item) return failures;
  // A cover Plot does not hold yet goes out as an address on Plot's
  // catalog-cover function, so the first search shows it; the copy into the
  // bucket is made after the answer. Check that address loads, then ask again
  // until the bucket's address comes back.
  const PENDING_PREFIX = `${URL_BASE}/functions/v1/catalog-cover?c=`;
  check(typeof item.coverUrl === 'string' && (item.coverUrl.startsWith(COVER_PREFIX) || item.coverUrl.startsWith(PENDING_PREFIX)),
    'the first answer already carries a cover address that is Plot\'s');
  if (typeof item.coverUrl === 'string' && item.coverUrl.startsWith(PENDING_PREFIX)) {
    // The audiobook's own page reads the catalog row, so the row has to carry a cover already.
    const row = stored(item.id);
    check(typeof row?.cover === 'string' && (row.cover.startsWith(PENDING_PREFIX) || row.cover.startsWith(COVER_PREFIX)),
      'its catalog row already has a cover address too, for the audiobook\'s own page');
    const started = Date.now();
    const res = await fetch(item.coverUrl);
    const bytes = (await res.arrayBuffer()).byteLength;
    check(res.ok && /^image\/(jpeg|png|webp)$/.test(res.headers.get('content-type') || '') && bytes > 1000,
      `a cover not copied yet still loads on the first search, from Plot (${res.status}, ${res.headers.get('content-type')}, ${Math.round(bytes / 1024)} KB, ${Date.now() - started}ms)`);
    check(!item.coverUrl.includes('hardcover'), 'and its address does not name Hardcover');
    const altered = await fetch(`${item.coverUrl.slice(0, -4)}AAAA`);
    await altered.arrayBuffer();
    check(altered.status === 404, `an altered address is refused (${altered.status})`);
  }
  for (let tries = 0; tries < 5 && !String(item.coverUrl || '').startsWith(COVER_PREFIX); tries++) {
    await new Promise((r) => setTimeout(r, 4000));
    const again = await ask({ q: term, kinds: ['audiobook'] });
    item = (again.data?.results || []).find((r) => r.id === item.id) || item;
    console.log(`    asked again (${again.ms}ms): ${String(item.coverUrl || '').startsWith(COVER_PREFIX) ? 'the copy is in the bucket' : 'not copied yet'}`);
  }
  // 2. The cover is Plot's own copy, and it loads.
  check(typeof item.coverUrl === 'string' && item.coverUrl.startsWith(COVER_PREFIX), `the cover is in Plot's bucket (${item.coverUrl})`);
  if (item.coverUrl) {
    const res = await fetch(item.coverUrl);
    const bytes = (await res.arrayBuffer()).byteLength;
    check(res.ok && /^image\/(jpeg|png|webp)$/.test(res.headers.get('content-type') || '') && bytes > 1000,
      `the cover loads without signing in (${res.status}, ${res.headers.get('content-type')}, ${Math.round(bytes / 1024)} KB)`);
  }
  const anon = createClient(URL_BASE, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const listing = await anon.storage.from('catalog-covers').list('hardcover', { limit: 5 });
  check(!listing.data?.length, 'the bucket cannot be listed by a visitor');
  const upload = await client.storage.from('catalog-covers').upload(`hardcover/e2e-${Date.now()}.png`, new Uint8Array(8), { contentType: 'image/png' });
  check(Boolean(upload.error), `a signed-in person cannot upload to the bucket (${upload.error?.message ?? 'it was accepted'})`);

  // 3. Narrators and length: fetched once, then served as stored.
  forget(item.id);
  const detail = await ask({ detail: item.id });
  const audio = [detail.data?.item?.media_audiobook].flat().filter(Boolean)[0] || {};
  check(Array.isArray(audio.narrators) && audio.narrators.length > 0 && audio.length_min > 0 && !detail.data?.failed?.length,
    `detail fetched who reads it and how long it runs (${(audio.narrators || []).join(', ')}; ${audio.length_min} minutes; ${detail.ms}ms)`);
  check(Boolean(detail.data?.item?.details_fetched_at), 'the item is marked as fetched');
  const again = await ask({ detail: item.id });
  const audioAgain = [again.data?.item?.media_audiobook].flat().filter(Boolean)[0] || {};
  check(JSON.stringify(audioAgain.narrators) === JSON.stringify(audio.narrators) && audioAgain.length_min === audio.length_min,
    `a second detail request returns what is stored (${again.ms}ms)`);

  // 4. Searching again keeps the cover and what detail stored. The function's
  // memory may answer the search itself; the catalog write runs either way,
  // and that write is what could blank them.
  const before = stored(item.id);
  const second = await ask({ q: `${term} `.toUpperCase(), kinds: ['audiobook'] });
  const sameItem = (second.data?.results || []).find((r) => r.id === item.id);
  check(sameItem?.coverUrl === item.coverUrl, `searching again returns the same cover (${second.ms}ms)`);
  const after = stored(item.id);
  check(JSON.stringify(after) === JSON.stringify(before) && after?.narrators?.length > 0 && after?.length > 0,
    `searching again did not blank the narrators or the length (${JSON.stringify(after?.narrators)}, ${after?.length} minutes)`);
  check(typeof after?.cover === 'string' && after.cover.startsWith(COVER_PREFIX), 'the catalog row stores Plot\'s address for the cover');

  // 5. A search for everything includes audiobooks next to the other kinds.
  const all = await ask({ q: term });
  const kinds = [...new Set((all.data?.results || []).map((r) => r.kind))];
  check(kinds.includes('audiobook'), `a search with no kinds includes audiobooks (kinds: ${kinds.join(', ')}; failed=[${all.data?.failed ?? ''}]; ${all.ms}ms)`);
  check(!JSON.stringify(all.data).includes('hardcover.app'), 'and still names no Hardcover image host');

  // 6. "Also as": the audiobook and the book of the same title and author
  // link to each other, with no request to any source.
  const book = (all.data?.results || []).find((r) => r.kind === 'book' && r.id && plain(r.title) === plain(term));
  if (!book) {
    console.log('  note: the search returned no book with exactly this title, so the link could not be checked');
  } else {
    const fromAudio = await ask({ alsoAs: { kind: 'book', id: item.id, formats: true } });
    check((fromAudio.data?.links || []).some((l) => l.kind === 'book' && l.id && plain(l.title) === plain(term)),
      `the audiobook links to the book (${fromAudio.ms}ms)`);
    const fromBook = await ask({ alsoAs: { kind: 'book', id: book.id, formats: true } });
    const first = (fromBook.data?.links || [])[0];
    check(first?.kind === 'audiobook' && first?.id === item.id, `the book links to the audiobook, first (${(fromBook.data?.links || []).length} link(s), ${fromBook.ms}ms)`);
    const older = await ask({ alsoAs: { kind: 'book', id: book.id } });
    check(!(older.data?.links || []).some((l) => l.kind === 'audiobook'), 'an app that does not ask for formats gets no audiobook link');
  }

  return failures;
}

let failures = 1;
try {
  failures = await run();
} catch (error) {
  console.error(`✗ ${error.message}`);
} finally {
  emptyAccount();
  rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `\n✗ ${failures} check(s) failed.` : '\n✓ audiobook search works end to end on Staging.');
process.exit(failures ? 1 : 0);
