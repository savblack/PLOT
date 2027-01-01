/**
 * Audiobooks from Hardcover's GraphQL API (https://api.hardcover.app/v1/graphql).
 * Needs the function secret HARDCOVER_API_TOKEN (a Hardcover account's API
 * key). Without it nothing here makes a request.
 *
 * Hardcover's rules for a product that charges (its policies page and API
 * docs, read 30 Dec 2026; Savannah confirmed Plot may use it on those terms):
 * - Facts about books, editions and series may be used. Other people's
 *   reviews, ratings, lists and libraries may not, so none are requested.
 * - Its images may not be linked. hostCovers copies each cover into Plot's own
 *   `catalog-covers` bucket once and the catalog stores Plot's address.
 * - Requests must come from a server, never a browser. They do: only this
 *   function holds the token.
 * - One token allows 60 requests a minute and 5,000 a day (50,000 on its
 *   Supporter plan) for everyone using Plot together. A search is one request
 *   and so is opening an audiobook for the first time. What keeps that from
 *   being spent: answers are remembered for an hour, a search shorter than
 *   three characters is not sent, and once Hardcover says the limit is
 *   reached nothing more is sent until it says the limit resets (see `paused`).
 *
 * Used by catalog-search. Nothing here counts requests against a person's own
 * allowance: the caller asks admit_catalog_search_request (20261205120000) first.
 * Mapping lives in packages/core/mediaCatalog.js (normalizeHardcoverAudiobook,
 * hardcoverAudioDetail), bundled into mediaCatalog.generated.js.
 */
import { createLoadingCache } from './ttlCache.ts';
import { reportError } from './posthogLog.ts';
import { catalogRow, studyAid, userAgent } from './catalogBooks.ts';
import { serviceKey } from './serviceKey.ts';
// @ts-ignore generated JS bundle, no types
import { hardcoverAudioDetail, normalizeHardcoverAudiobook } from './mediaCatalog.generated.js';

// deno-lint-ignore no-explicit-any
type Item = any;

const ENDPOINT = 'https://api.hardcover.app/v1/graphql';
const LIMIT = 10;
// Asked for more than are shown: only the books with an audiobook are kept.
const ASKED = 25;
const TIMEOUT_MS = 5000;
/** A shorter search matches half the catalog and is only somebody still typing. */
const MIN_SEARCH = 3;

/**
 * Hardcover said the limit is reached (429): until this time, nothing is
 * sent. Its `RateLimit` header says how long each window has left
 * (`"Free";r=0;t=12, "daily";r=0;t=51234`); the longest wait among the
 * windows with nothing remaining is used, a minute when the header cannot be
 * read, and never more than fifteen minutes, so a wrong header cannot switch
 * audiobooks off for a day. Kept in this worker's memory only.
 */
let pausedUntil = 0;
const PAUSE_DEFAULT_MS = 60_000;
const PAUSE_MAX_MS = 15 * 60_000;

/** How long Hardcover's `RateLimit` header says to wait, in milliseconds. */
export function rateLimitWaitMs(header: string | null): number {
  let wait = 0;
  for (const entry of (header ?? '').split(',')) {
    const remaining = /(?:^|;)\s*r=(\d{1,9})/.exec(entry);
    const seconds = /(?:^|;)\s*t=(\d{1,9})/.exec(entry);
    if (remaining && seconds && Number(remaining[1]) === 0) wait = Math.max(wait, Number(seconds[1]) * 1000);
  }
  return Math.min(wait || PAUSE_DEFAULT_MS, PAUSE_MAX_MS);
}

/** Whether requests are being held back after Hardcover's limit was reached. */
export function hardcoverPaused(): boolean {
  return Date.now() < pausedUntil;
}

/** Hardcover's ids are whole numbers; checked because one goes into a query. */
export const HARDCOVER_ID = /^\d{1,12}$/;

/** The token as Hardcover expects it. Its settings page shows it with "Bearer " already in front. */
function token(): string | null {
  const raw = (Deno.env.get('HARDCOVER_API_TOKEN') ?? '').trim().replace(/^Bearer\s+/i, '');
  return raw || null;
}

/** Whether audiobooks can be searched at all on this project. */
export function hardcoverConfigured(): boolean {
  return token() !== null;
}

// deno-lint-ignore no-explicit-any
async function ask(query: string, variables: Record<string, unknown>): Promise<any> {
  const key = token();
  if (!key) throw new Error('hardcover not configured');
  // A request now would only be refused, and would count against the limit's reset.
  if (hardcoverPaused()) throw new Error('hardcover limit reached, waiting');
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${key}`,
      'User-Agent': userAgent(),
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 429 is Hardcover's per-minute or daily limit; 401 an expired or reset token.
  if (res.status === 429) pausedUntil = Date.now() + rateLimitWaitMs(res.headers.get('ratelimit'));
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`hardcover ${res.status}`);
  }
  const body = await res.json();
  // GraphQL reports errors in the body, usually with a 200.
  if (Array.isArray(body?.errors) && body.errors.length) throw new Error('hardcover query error');
  return body?.data ?? null;
}

const SEARCH_QUERY = `query ($q: String!, $per: Int!) {
  search(query: $q, query_type: "Book", per_page: $per, page: 1) { results }
}`;

/**
 * The book documents in a search answer. `results` is what Hardcover's search
 * index returned: `{ hits: [{ document }] }`.
 */
// deno-lint-ignore no-explicit-any
function searchDocuments(data: any): any[] {
  let results = data?.search?.results;
  if (typeof results === 'string') {
    try { results = JSON.parse(results); } catch { results = null; }
  }
  const hits = Array.isArray(results?.hits) ? results.hits : Array.isArray(results) ? results : [];
  // deno-lint-ignore no-explicit-any
  return hits.map((hit: any) => hit?.document ?? hit).filter(Boolean);
}

/**
 * The last answers Hardcover gave, kept in this worker's memory, for the same
 * reason as the IGDB and AniList caches: the box searches as you type, and
 * Hardcover's limit is shared by everyone. For an hour, not their ten
 * minutes: which books have an audiobook changes slowly, and Hardcover's
 * limit is the tightest of the three. A failed search is never kept
 * (retryAfterMs 0: the next one asks again).
 */
const searches = createLoadingCache<{ audiobooks: Item[]; books: Item[] }>({
  name: 'hardcover_search', ttlMs: 60 * 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: TIMEOUT_MS * 3, maxEntries: 500,
});

/**
 * One Hardcover search, remembered: the audiobooks it found, and the facts it
 * gave about every book in the answer (`books`, with or without an audiobook),
 * which fillFromHardcover uses. Both come from the same request. Null, and
 * nothing sent, for a search under three characters and while Hardcover's
 * limit is reached (unless the answer is remembered).
 */
async function searchHardcover(q: string): Promise<{ audiobooks: Item[]; books: Item[] } | null> {
  const search = q.replace(/\s+/g, ' ').trim();
  if (search.length < MIN_SEARCH) return null;
  if (hardcoverPaused() && !searches.peek(search.toLowerCase())) return null;
  let reason: unknown;
  const hit = await searches.get(search.toLowerCase(), () =>
    ask(SEARCH_QUERY, { q: search, per: ASKED })
      .then((data) => {
        const docs = searchDocuments(data).filter((doc) => !studyAid({ title: doc?.title, author_name: doc?.author_names }));
        return {
          audiobooks: docs.map(normalizeHardcoverAudiobook).filter(Boolean).slice(0, LIMIT),
          // The same mapping, for a book whether or not it has an audiobook:
          // only its facts are read (fillFromHardcover), never the item itself.
          books: docs.map((doc) => normalizeHardcoverAudiobook({ ...doc, has_audiobook: true })).filter(Boolean),
        };
      })
      .catch((error) => { reason = error; throw error; }));
  if (!hit) throw reason ?? new Error('hardcover search failed');
  return hit.value;
}

/**
 * Audiobooks whose book matches the search, in Hardcover's order (best match,
 * then most saved), never a study aid about another book (catalogBooks
 * studyAid: "Summary and Analysis of ..." has audio editions too). Each still
 * carries `sourceCoverUrl` and no `coverUrl`: pass them through hostCovers
 * before they are stored or sent to an app. A search document carries no
 * length or narrator (seen live, 30 Dec 2026); opening the item fetches both.
 *
 * Answers with none, and sends nothing, for a search under three characters
 * and while Hardcover's limit is reached (unless the answer is remembered):
 * audiobooks are then missing from the results rather than reported as a
 * failure on every keystroke.
 */
export async function searchAudiobooks(q: string): Promise<Item[]> {
  const found = await searchHardcover(q);
  // Copies, so whatever the caller adds to an item never lands in the memory.
  return (found?.audiobooks ?? []).map((item: Item) => ({ ...item }));
}

/** A name or title reduced to its letters and digits, for comparing two sources. */
const plain = (text: unknown) => (typeof text === 'string' ? text : '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** A title without its subtitle: "Citizen Kim: The Woman Who Created the Future" is "citizen kim". */
const mainTitle = (text: unknown) => plain((typeof text === 'string' ? text : '').split(/[:(]|\s[-\u2013\u2014]\s/)[0]);
const authorsOf = (item: Item): string[] => (Array.isArray(item?.creators) ? item.creators : [])
  .map((c: Item) => plain(c?.name)).filter(Boolean);

/**
 * Whether two sources' records are the same book: the titles are equal once
 * any subtitle is dropped, and each one's first author is among the other's
 * authors. Both are needed: a title alone ("Dune") is shared by books that
 * have nothing to do with each other, and any shared author is not enough
 * (the graphic novel of The Hobbit lists Tolkien second).
 */
export function sameBook(a: Item, b: Item): boolean {
  const title = mainTitle(a?.title);
  if (!title || title !== mainTitle(b?.title)) return false;
  const ours = authorsOf(a);
  const theirs = authorsOf(b);
  return ours.length > 0 && theirs.length > 0 && theirs.includes(ours[0]) && ours.includes(theirs[0]);
}

/**
 * Fills what Open Library does not know about a book from Hardcover's record
 * of the same book (sameBook): its cover, description, year and genres. Open
 * Library had none of the four for "Citizen Kim" and Hardcover had them all
 * (Savannah, 31 Dec 2026). Only gaps are filled: whatever Open Library gave
 * stays. These are facts about a book, which Hardcover's rules allow; a cover
 * is carried as `sourceCoverUrl` with `coverFrom` (Hardcover's id for the
 * book), so pass the result through hostCovers before it is stored or sent.
 *
 * It asks Hardcover the same search the audiobooks did, so it is answered
 * from memory and costs no request when both run. Books come back untouched
 * when Hardcover is not set up, has nothing, or fails. Never throws.
 */
export async function fillFromHardcover(q: string, books: Item[]): Promise<Item[]> {
  const lacking = (b: Item) => b?.source === 'openlibrary' && (!b.coverUrl || !b.description || !b.year);
  if (!hardcoverConfigured() || !books.some(lacking)) return books;
  let known: Item[] = [];
  try {
    known = (await searchHardcover(q))?.books ?? [];
  } catch {
    return books;
  }
  if (!known.length) return books;
  return books.map((book) => {
    if (!lacking(book)) return book;
    const match = known.find((theirs) => sameBook(book, theirs));
    if (!match) return book;
    const cover = !book.coverUrl && match.sourceCoverUrl ? { sourceCoverUrl: match.sourceCoverUrl, coverFrom: match.sourceId } : {};
    return {
      ...book,
      ...cover,
      description: book.description || match.description || null,
      year: book.year ?? match.year ?? null,
      releaseDate: book.releaseDate ?? match.releaseDate ?? null,
      genres: Array.isArray(book.genres) && book.genres.length ? book.genres : (match.genres ?? book.genres),
    };
  });
}

const DETAIL_QUERY = `query ($id: Int!) {
  books_by_pk(id: $id) {
    id description audio_seconds
    default_audio_edition { id asin audio_seconds edition_format cached_contributors }
  }
}`;

/**
 * Who reads an audiobook, how long it runs, its Audible id and its
 * description, from the book's default audio edition. Null when Hardcover no
 * longer has the book: a final answer. Throws when Hardcover does not answer
 * properly, so the caller can try again another time.
 */
export async function fetchAudiobookDetail(hardcoverId: string) {
  if (!HARDCOVER_ID.test(hardcoverId)) throw new Error('not a Hardcover id');
  const data = await ask(DETAIL_QUERY, { id: Number(hardcoverId) });
  const book = data?.books_by_pk;
  return book ? hardcoverAudioDetail(book) : null;
}

/* ── Covers. Hardcover does not allow its images to be linked from a product
 * that charges: each is copied once into the public `catalog-covers` bucket
 * (20261230120000) and the catalog stores that copy's address.
 */

export const COVER_BUCKET = 'catalog-covers';
/** The bucket's own limit is the same (20261230120000). */
const COVER_MAX_BYTES = 4 * 1024 * 1024;
const COVER_TIMEOUT_MS = 4000;
// A search does not wait on covers, and must not flood storage. On 31 Dec 2026
// the first production search copied ten covers per keystroke, all at once:
// storage ran out of database connections ("The connection to the database
// timed out"), the searches took 105 to 150 seconds, and two of them failed.
// Capped at two at a time and 2.5 seconds, the wait was still 3 of a search's
// 7.8 seconds, because production's storage is in Mumbai and the search runs
// near the person. So the answer goes out with the covers Plot already holds,
// and the missing ones are copied afterwards (copyLater): at most
// COVER_PARALLEL at a time in this worker, across every request.
const COVER_PARALLEL = 2;
// The catalog row is written by the search that is still answering. If the
// copy finishes first there is no row to put the address on yet: look again.
const ROW_RETRY_MS = 3000;
let copying = 0;
const queue: Array<() => Promise<void>> = [];
const queued = new Set<string>();
let settled: Promise<void> = Promise.resolve();
const COVER_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Whether an address is one of Hardcover's own image hosts. The address comes
 * from Hardcover's answer, and its members upload the images, so it is checked
 * before this function fetches it: https, and a hardcover.app host.
 */
export function hardcoverImageUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'hardcover.app' || host.endsWith('.hardcover.app')) ? url : null;
  } catch {
    return null;
  }
}

/** Reads a body up to `max` bytes; null when it is larger. */
async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel();
    return null;
  }
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/**
 * Downloads one cover from Hardcover, or null when it cannot be used (not
 * Hardcover's host, not a JPEG, PNG or WebP, too large, or the download
 * failed). Never throws.
 */
export async function downloadCover(source: unknown, caller: string): Promise<{ bytes: Uint8Array; type: string; ext: string } | null> {
  const url = hardcoverImageUrl(source);
  if (!url) {
    // Seen live on assets.hardcover.app. If Hardcover moves its images, every
    // audiobook would lose its cover without a word: say so. Only the host is
    // reported, never the address.
    let host = 'unreadable';
    try { host = new URL(String(source)).hostname; } catch { /* keep */ }
    reportError(caller, `[${caller}] cover not on a Hardcover host`, host);
    return null;
  }
  try {
    // No redirects: a redirect could point anywhere, and only the checked host is trusted.
    const res = await fetch(url, { headers: { 'User-Agent': userAgent() }, redirect: 'error', signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const ext = COVER_TYPES[type];
    if (!ext) {
      await res.body?.cancel();
      return null;
    }
    const bytes = await readCapped(res, COVER_MAX_BYTES);
    return bytes?.byteLength ? { bytes, type, ext } : null;
  } catch {
    // Too slow or unreachable.
    return null;
  }
}

/**
 * Copies one cover into Plot's bucket and returns Plot's address for it, or
 * null when it cannot be copied (see downloadCover, or the upload failed).
 * Never throws.
 */
// deno-lint-ignore no-explicit-any
async function copyCover(admin: any, sourceId: string, source: unknown, caller: string): Promise<string | null> {
  if (!HARDCOVER_ID.test(sourceId)) return null;
  const cover = await downloadCover(source, caller);
  if (!cover) return null;
  try {
    const path = `hardcover/${sourceId}.${cover.ext}`;
    const { error } = await admin.storage.from(COVER_BUCKET)
      .upload(path, cover.bytes, { contentType: cover.type, upsert: true, cacheControl: '31536000' });
    if (error) {
      reportError(caller, `[${caller}] cover upload failed`, error.message);
      return null;
    }
    return admin.storage.from(COVER_BUCKET).getPublicUrl(path).data?.publicUrl ?? null;
  } catch {
    // The next search tries again.
    return null;
  }
}

/** Whether an address is a cover in Plot's own bucket: the only kind the catalog stores for Hardcover. */
export function plotCoverAddress(value: unknown): value is string {
  return typeof value === 'string' && value.includes(`/storage/v1/object/public/${COVER_BUCKET}/`);
}

/*
 * A cover Plot does not hold yet, shown anyway.
 *
 * The first search for an audiobook used to show it with no cover, because the
 * copy is made after the answer (Savannah, 31 Dec 2026: that is not good
 * enough). So such an item's cover is an address on Plot's own catalog-cover
 * function, which downloads the image from Hardcover when the app asks for it
 * and sends it on. The app never sees or contacts Hardcover: the address
 * carries Hardcover's, sealed with a key only these functions hold, so the
 * function fetches only what a search handed out and cannot be pointed at
 * anything else. It stops working about a week on (COVER_TOKEN_DAYS); by then the copy is
 * in the bucket and searches hand out that address instead. Nothing stores
 * the sealed address: the catalog keeps bucket addresses only (cacheItems).
 */
const COVER_TOKEN_DAYS = 7;
const COVER_TOKEN_MAX = 2048;
const DAY_MS = 24 * 60 * 60 * 1000;
const bytesOf = (text: string) => new TextEncoder().encode(text);
const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Where this project's functions live and what to seal with. Read from the environment unless a test sets them. */
let sealing: { base: string; secret: string } | null = null;
/** For tests: seal with these instead of the environment; null goes back to it. */
export function sealCoversWith(settings: { base: string; secret: string } | null) {
  sealing = settings;
}
function sealingSettings(): { base: string; secret: string } {
  if (sealing) return sealing;
  try {
    return { base: Deno.env.get('SUPABASE_URL') ?? '', secret: serviceKey() };
  } catch {
    // No access to the environment: nothing to seal with.
    return { base: '', secret: '' };
  }
}

let sealKeys: { secret: string; keys: Promise<{ aes: CryptoKey; mac: CryptoKey }> } | null = null;
/** The sealing keys, derived from the service key so no new secret is needed. Null without one. */
function keysForCovers() {
  const { secret } = sealingSettings();
  if (!secret) return null;
  if (sealKeys?.secret !== secret) {
    const derive = (label: string) => crypto.subtle.digest('SHA-256', bytesOf(`plot catalog-cover ${label}:${secret}`));
    sealKeys = {
      secret,
      keys: (async () => ({
        aes: await crypto.subtle.importKey('raw', await derive('seal'), 'AES-GCM', false, ['encrypt', 'decrypt']),
        mac: await crypto.subtle.importKey('raw', await derive('nonce'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
      }))(),
    };
  }
  return sealKeys.keys;
}

/** Seals a payload into the `c` of a cover address, or null with no key. Exported for tests only. */
export async function sealCoverPayload(payload: unknown): Promise<string | null> {
  const keys = keysForCovers();
  if (!keys) return null;
  try {
    const { aes, mac } = await keys;
    const plain = bytesOf(JSON.stringify(payload));
    // The nonce comes from the contents, so equal contents seal the same way
    // and no nonce is ever used for two different ones.
    const nonce = new Uint8Array(await crypto.subtle.sign('HMAC', mac, plain)).slice(0, 12);
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
    const token = new Uint8Array(nonce.length + sealed.length);
    token.set(nonce);
    token.set(sealed, nonce.length);
    return toBase64Url(token);
  } catch {
    return null;
  }
}

/**
 * Plot's address for a cover it does not hold yet, or null when there is
 * nothing to seal with or the source is not Hardcover's. The same cover on the
 * same day gets the same address, so an app's image cache is used.
 */
export async function pendingCoverAddress(sourceId: string, source: unknown, now = Date.now()): Promise<string | null> {
  const { base } = sealingSettings();
  const url = hardcoverImageUrl(source);
  if (!base || !url || !HARDCOVER_ID.test(sourceId)) return null;
  const token = await sealCoverPayload({ i: sourceId, u: url.href, d: Math.floor(now / DAY_MS) });
  // One too long to be opened again is not handed out.
  if (!token || token.length > COVER_TOKEN_MAX) return null;
  return `${base.replace(/\/+$/, '')}/functions/v1/catalog-cover?c=${token}`;
}

/**
 * What a sealed cover address stands for, or null when it was not made here,
 * was altered, is more than COVER_TOKEN_DAYS days old, or does not name one
 * of Hardcover's image hosts.
 */
export async function openPendingCover(token: string, now = Date.now()): Promise<{ sourceId: string; source: string } | null> {
  const keys = keysForCovers();
  const raw = token.length <= COVER_TOKEN_MAX ? fromBase64Url(token) : null;
  if (!keys || !raw || raw.length < 12 + 16) return null;
  try {
    const { aes } = await keys;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, aes, raw.slice(12));
    const { i, u, d } = JSON.parse(new TextDecoder().decode(plain));
    const age = Math.floor(now / DAY_MS) - Number(d);
    if (typeof i !== 'string' || !HARDCOVER_ID.test(i) || !hardcoverImageUrl(u)) return null;
    // A day of slack backwards: two workers' clocks can sit either side of midnight.
    if (!Number.isInteger(age) || age < -1 || age > COVER_TOKEN_DAYS) return null;
    return { sourceId: i, source: u };
  } catch {
    return null;
  }
}

/** Runs queued copies, COVER_PARALLEL at a time, until none are left. */
function drain(): Promise<void> {
  const lanes: Promise<void>[] = [];
  while (copying < COVER_PARALLEL && queue.length) {
    copying++;
    lanes.push((async () => {
      try {
        for (let job = queue.shift(); job; job = queue.shift()) await job();
      } finally {
        copying--;
      }
    })());
  }
  return Promise.all(lanes).then(() => {});
}

/** Hardcover's id for the book an item's cover comes from: its own, or the one fillFromHardcover matched. */
const coverId = (item: Item): string => String(item?.source === 'hardcover' ? item.sourceId : item?.coverFrom ?? '');
/** One catalog row, as a key. */
const rowKey = (item: Item): string => `${item.source}:${item.sourceId}`;

/** Keeps the worker alive until this is done; the answer does not wait. */
function afterAnswer(work: Promise<unknown>) {
  settled = Promise.all([settled, work.catch(() => {})]).then(() => {});
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil?.(work);
}

/**
 * Copies these covers after the search has answered, and puts Plot's address
 * for each on its catalog row, so the next search has it. A cover already
 * waiting or being copied is not queued twice (each keystroke is a search).
 */
// deno-lint-ignore no-explicit-any
function copyLater(admin: any, wanted: Item[], caller: string, retryMs: number) {
  for (const item of wanted) {
    const key = rowKey(item);
    if (queued.has(key)) continue;
    queued.add(key);
    queue.push(async () => {
      try {
        const url = await copyCover(admin, coverId(item), item.sourceCoverUrl, caller);
        if (!url) return;
        for (const wait of [0, retryMs]) {
          if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
          const { data, error } = await admin.from('media_items').update({ cover_url: url })
            .eq('source', item.source).eq('source_id', String(item.sourceId)).select('id');
          if (error) {
            reportError(caller, `[${caller}] cover address not saved`, error.message);
            return;
          }
          if (Array.isArray(data) && data.length) return;
        }
      } catch {
        // The next search for it tries again.
      } finally {
        queued.delete(key);
      }
    });
  }
  afterAnswer(drain());
}

/** Resolves once every cover queued so far has been copied or given up on. For tests. */
export function coversSettled(): Promise<void> {
  return settled;
}

/**
 * Gives every item whose cover comes from Hardcover a cover Plot serves
 * itself, and removes `sourceCoverUrl` and `coverFrom` so Hardcover's address
 * is never stored or sent to an app. That is every audiobook, and a book that
 * fillFromHardcover found a cover for. An item the catalog already has a cover
 * for keeps it (one read, no download). One it has none for gets a sealed
 * address on Plot's catalog-cover function (pendingCoverAddress), so it shows
 * a cover straight away, and the copy into the bucket is made after the
 * answer (copyLater).
 *
 * An item the catalog has never held is also created here, with that sealed
 * address as its cover, so its own page (which reads the catalog row, not the
 * search) has a cover in the seconds before the copy lands (Savannah, 31 Dec
 * 2026). It only ever creates: a row that exists is left exactly as it is, so
 * a stored cover is never replaced, and cacheItems fills in the rest. It runs
 * alongside the read, so the search waits no longer for it. A row that exists
 * with no cover at all gets the sealed address after the answer, for the same
 * reason; one that has any cover is not touched.
 *
 * Every other item passes through untouched. Never throws.
 */
// deno-lint-ignore no-explicit-any
export async function hostCovers(admin: any, items: Item[], caller: string, retryMs = ROW_RETRY_MS): Promise<Item[]> {
  const mine = (i: Item) => i?.source === 'hardcover' || (i?.sourceCoverUrl && i?.coverFrom);
  const ours = items.filter(mine);
  if (!ours.length) return items;
  // Sealing is local and quick, so every item gets an address before the catalog is asked.
  const pending = new Map<string, string>();
  await Promise.all(ours.map(async (i) => {
    const address = i.sourceCoverUrl ? await pendingCoverAddress(coverId(i), i.sourceCoverUrl) : null;
    if (address) pending.set(rowKey(i), address);
  }));
  const stored = new Map<string, string>();
  const bare: string[] = [];
  const read = async () => {
    try {
      const { data } = await admin.from('media_items').select('source, source_id, cover_url')
        .in('source', [...new Set(ours.map((i) => i.source))]).in('source_id', ours.map((i) => String(i.sourceId)));
      for (const row of Array.isArray(data) ? data : []) {
        const key = `${row?.source}:${row?.source_id}`;
        // Only a cover in Plot's bucket counts as stored.
        if (plotCoverAddress(row?.cover_url)) stored.set(key, row.cover_url);
        else if (!row?.cover_url) bare.push(key);
      }
    } catch { /* nothing known: copy them all */ }
  };
  const create = async () => {
    const rows = ours.filter((i) => pending.has(rowKey(i))).map((i) => {
      const { sourceCoverUrl: _source, coverFrom: _from, ...item } = i;
      return catalogRow({ ...item, coverUrl: pending.get(rowKey(i)) });
    });
    if (!rows.length) return;
    try {
      // ON CONFLICT DO NOTHING: rows the catalog already has are not touched.
      const { error } = await admin.from('media_items').upsert(rows, { onConflict: 'source,source_id', ignoreDuplicates: true });
      if (error) reportError(caller, `[${caller}] new catalog rows not created`, error.message);
    } catch { /* cacheItems creates them, without a cover until the copy lands */ }
  };
  await Promise.all([read(), create()]);
  const waiting = ours.filter((i) => bare.includes(rowKey(i)) && pending.has(rowKey(i)));
  if (waiting.length) {
    afterAnswer(Promise.all(waiting.map(async (i) => {
      try {
        // Only while it still has none: the copy may land first.
        await admin.from('media_items').update({ cover_url: pending.get(rowKey(i)) })
          .eq('source', i.source).eq('source_id', String(i.sourceId)).is('cover_url', null);
      } catch { /* the copy puts the lasting address there */ }
    })));
  }
  copyLater(admin, ours.filter((i) => !stored.has(rowKey(i)) && i.sourceCoverUrl), caller, retryMs);
  return items.map((item) => {
    if (!mine(item)) return item;
    const { sourceCoverUrl: _source, coverFrom: _from, ...rest } = item;
    return { ...rest, coverUrl: stored.get(rowKey(item)) ?? pending.get(rowKey(item)) ?? null };
  });
}
