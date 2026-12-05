/**
 * Searches books (Open Library) and games (IGDB) and caches what it finds in
 * the media_items catalog, so the apps read one shape for every kind.
 *
 * POST { q: string, kinds?: ('book'|'game')[] }   (kinds optional; default both)
 * -> { results: MediaItem[] (each with its catalog `id`), failed: string[] }
 *
 * POST { isbns: string[] }   (1 to 20; used by the Goodreads and StoryGraph import)
 * -> { results: MediaItem[], matches: { [isbn]: catalog id }, failed: string[] }
 *    One Open Library request for the whole batch. An ISBN with no match is
 *    simply absent from `matches`.
 *
 * Either shape answers { results: [], failed: [], rateLimited: true } (status
 * 200, so the client can read it) when the caller or Plot as a whole is over
 * the allowance in admit_catalog_search_request (20261205120000): 40 a minute
 * and 600 an hour for one account, 120 a minute for everyone together.
 *
 * - Off until the function secret CATALOG_SEARCH_ENABLED is "true". The app's
 *   MEDIA_CATALOG_ENABLED switch cannot stop a direct call, so this does: merged
 *   and deployed, the function answers 503 and makes no provider request.
 * - Signed-in users only. verify_jwt alone also admits the public anon key, so
 *   the function checks the token belongs to a real user before it spends a
 *   provider request.
 * - A provider that is down, slow or not configured is listed in `failed`; the
 *   other provider's results still come back. A cache write failure never
 *   fails the search.
 * - Mapping lives in packages/core/mediaCatalog.js; _shared/mediaCatalog.generated.js
 *   is its bundle (pnpm run media-catalog).
 * - IGDB needs TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET as function secrets and
 *   a commercial agreement with IGDB before launch. Optional OPENLIBRARY_CONTACT
 *   (an email or URL) goes in the User-Agent, which Open Library asks for.
 * - Every admitted request counts against the caller's hourly allowance and a
 *   shared per-minute one. If the count cannot be read, the request is refused
 *   rather than let through uncounted.
 */
import { adminClient } from '../_shared/supabaseAdmin.ts';
import { reportError } from '../_shared/posthogLog.ts';
// @ts-ignore generated JS bundle, no types
import { normalizeOpenLibraryBook, normalizeIgdbGame } from '../_shared/mediaCatalog.generated.js';

function allowedOrigin(origin: string | null) {
  if (!origin) return 'https://app.theplot.tv';
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) return origin;
    if (hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv')) return origin;
    if (protocol === 'https:' && hostname.endsWith('.plot-5wr.pages.dev')) return origin;
  } catch { /* use canonical origin */ }
  return 'https://app.theplot.tv';
}

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': allowedOrigin(origin),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

function json(body: unknown, origin: string | null, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
}

const LIMIT = 10;
const TIMEOUT_MS = 5000;
const KINDS = ['book', 'game'] as const;
type Kind = typeof KINDS[number];

// deno-lint-ignore no-explicit-any
type Item = any;

function userAgent() {
  const contact = Deno.env.get('OPENLIBRARY_CONTACT');
  return contact ? `Plot (theplot.tv; ${contact})` : 'Plot (theplot.tv)';
}

const OPENLIBRARY_FIELDS = 'key,title,author_name,first_publish_year,cover_i,isbn,number_of_pages_median,subject';

// deno-lint-ignore no-explicit-any
async function openLibraryDocs(q: string, limit: number, timeoutMs = TIMEOUT_MS): Promise<any[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=${OPENLIBRARY_FIELDS}`;
  const res = await fetch(url, { headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`openlibrary ${res.status}`);
  const body = await res.json();
  return Array.isArray(body?.docs) ? body.docs : [];
}

async function searchBooks(q: string): Promise<Item[]> {
  return (await openLibraryDocs(q, LIMIT)).map(normalizeOpenLibraryBook).filter(Boolean);
}

const MAX_ISBNS = 20;
const ISBN_TIMEOUT_MS = 10_000; // a 20-ISBN query is slower than a title search
const ISBN = /^(\d{13}|\d{9}[\dX])$/;

/**
 * Every requested ISBN's work, in one request. A work's `isbn` list holds all
 * its editions' ISBNs (10 and 13 digit), so the requested ones are matched
 * against the raw list before the mapping trims it. Each item carries
 * `matchedIsbns`, which the handler turns into `matches` once the catalog ids
 * are known.
 */
async function lookupIsbns(isbns: string[]): Promise<Item[]> {
  const docs = await openLibraryDocs(`isbn:(${isbns.join(' OR ')})`, MAX_ISBNS * 2, ISBN_TIMEOUT_MS);
  const wanted = new Set(isbns);
  const items: Item[] = [];
  for (const doc of docs) {
    const item = normalizeOpenLibraryBook(doc);
    if (!item) continue;
    const matchedIsbns = (Array.isArray(doc.isbn) ? doc.isbn : []).filter((i: unknown) => typeof i === 'string' && wanted.has(i));
    if (matchedIsbns.length) items.push({ ...item, matchedIsbns });
  }
  return items;
}

// The Twitch app token lasts weeks; keep it for the life of the isolate.
let igdbToken: { value: string; expiresAt: number } | null = null;

async function igdbAccessToken(clientId: string, clientSecret: string): Promise<string> {
  if (igdbToken && igdbToken.expiresAt > Date.now() + 60_000) return igdbToken.value;
  const res = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
    { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`twitch token ${res.status}`);
  const body = await res.json();
  igdbToken = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in || 0) * 1000 };
  return body.access_token;
}

async function searchGames(q: string): Promise<Item[]> {
  const clientId = Deno.env.get('TWITCH_CLIENT_ID');
  const clientSecret = Deno.env.get('TWITCH_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('igdb not configured');
  const token = await igdbAccessToken(clientId, clientSecret);
  // IGDB's query language: a quoted string. Strip quotes and backslashes so the
  // caller cannot break out of it.
  const safe = q.replace(/["\\]/g, ' ');
  const query = `search "${safe}"; fields name,summary,first_release_date,cover.image_id,genres.name,platforms.name,`
    + `involved_companies.company.name,involved_companies.developer,involved_companies.publisher; limit ${LIMIT};`;
  const res = await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': clientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body: query,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) igdbToken = null; // expired or revoked: fetch a new one next time
  if (!res.ok) throw new Error(`igdb ${res.status}`);
  const body = await res.json();
  return (Array.isArray(body) ? body : []).map(normalizeIgdbGame).filter(Boolean);
}

// deno-lint-ignore no-explicit-any
async function cacheItems(admin: any, items: Item[]): Promise<Item[]> {
  if (!items.length) return items;
  const rows = items.map((i) => ({
    kind: i.kind,
    grp: i.group,
    source: i.source,
    source_id: i.sourceId,
    title: i.title,
    release_date: i.releaseDate,
    year: i.year,
    cover_url: i.coverUrl,
    description: i.description,
    genres: i.genres,
    creators: i.creators,
    external_ids: i.externalIds,
    source_updated_at: new Date().toISOString(),
  }));
  const { data, error } = await admin.from('media_items')
    .upsert(rows, { onConflict: 'source,source_id' })
    .select('id, source, source_id');
  if (error || !data) {
    reportError('catalog-search', '[catalog-search] cache write failed', error?.message ?? 'no rows');
    return items;
  }
  const idFor = new Map(data.map((r: { id: string; source: string; source_id: string }) => [`${r.source}:${r.source_id}`, r.id]));
  const withIds = items.map((i) => ({ ...i, id: idFor.get(`${i.source}:${i.sourceId}`) ?? null }));

  const books = withIds.filter((i) => i.kind === 'book' && i.id).map((i) => ({
    media_item_id: i.id,
    page_count: i.extension.pageCount,
    isbn13: i.externalIds.isbn13 ?? [],
  }));
  const games = withIds.filter((i) => i.kind === 'game' && i.id).map((i) => ({
    media_item_id: i.id,
    platforms: i.extension.platforms,
    developers: i.extension.developers,
    publishers: i.extension.publishers,
  }));
  for (const [table, extra] of [['media_book', books], ['media_game', games]] as const) {
    if (!extra.length) continue;
    const { error: extError } = await admin.from(table).upsert(extra, { onConflict: 'media_item_id' });
    if (extError) reportError('catalog-search', `[catalog-search] ${table} write failed`, extError.message);
  }
  return withIds;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, origin, 405);
  if (Deno.env.get('CATALOG_SEARCH_ENABLED') !== 'true') return json({ error: 'Not available' }, origin, 503);

  const body = await req.json().catch(() => null);
  const isbnMode = Array.isArray(body?.isbns);
  let q = '';
  let isbns: string[] = [];
  let kinds: Kind[] = ['book'];
  if (isbnMode) {
    isbns = [...new Set((body.isbns as unknown[]).filter((i): i is string => typeof i === 'string' && ISBN.test(i)))];
    if (!isbns.length || body.isbns.length > MAX_ISBNS) return json({ error: 'Invalid isbns' }, origin, 400);
  } else {
    q = typeof body?.q === 'string' ? body.q.trim() : '';
    if (q.length < 2 || q.length > 100) return json({ error: 'Invalid q' }, origin, 400);
    const requested: unknown[] = Array.isArray(body?.kinds) ? body.kinds : [...KINDS];
    kinds = KINDS.filter((k) => requested.includes(k));
    if (!kinds.length) return json({ error: 'Invalid kinds' }, origin, 400);
  }

  const admin = adminClient();
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: 'Sign in to search' }, origin, 401);

  // Counted before any provider request. An unreadable count refuses the
  // request: letting it through would make the limit optional exactly when
  // the database is struggling.
  const { data: admitted, error: quotaError } = await admin.rpc('admit_catalog_search_request', {
    p_user_id: userData.user.id,
  });
  if (quotaError) reportError('catalog-search', '[catalog-search] quota check failed', quotaError.message);
  if (quotaError || !admitted) {
    return json({ results: [], failed: [], rateLimited: true, ...(isbnMode ? { matches: {} } : {}) }, origin);
  }

  const searches: Record<Kind, () => Promise<Item[]>> = {
    book: () => (isbnMode ? lookupIsbns(isbns) : searchBooks(q)),
    game: () => searchGames(q),
  };
  const settled = await Promise.allSettled(kinds.map((k) => searches[k]()));
  const failed: string[] = [];
  let items: Item[] = [];
  settled.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      items = items.concat(outcome.value);
    } else {
      failed.push(kinds[index]);
      reportError('catalog-search', `[catalog-search] ${kinds[index]} search failed`, String(outcome.reason));
    }
  });

  const cached = await cacheItems(admin, items);
  if (!isbnMode) return json({ results: cached, failed }, origin);

  // Without catalog ids nothing can be matched. Say the lookup failed, so the
  // import retries these ISBNs later instead of reporting "no such book".
  if (cached.some((i: Item) => !i.id) && !failed.includes('book')) failed.push('book');

  const matches: Record<string, string> = {};
  const results = cached.map(({ matchedIsbns, ...item }: Item) => {
    if (item.id) for (const isbn of matchedIsbns ?? []) matches[isbn] ??= item.id;
    return item;
  });
  return json({ results, matches, failed }, origin);
});
