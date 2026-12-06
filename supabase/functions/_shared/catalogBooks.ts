/**
 * Books from Open Library, and the write that caches any provider's items in
 * the media_items catalog. Shared by catalog-search (a person searching) and
 * import-worker (a Goodreads or StoryGraph import running in the background),
 * so both find and store a book the same way.
 *
 * Nothing here counts requests: each caller asks
 * admit_catalog_search_request (20261205120000) first.
 */
import { reportError } from './posthogLog.ts';
// @ts-ignore generated JS bundle, no types
import { normalizeOpenLibraryBook } from './mediaCatalog.generated.js';

// deno-lint-ignore no-explicit-any
export type Item = any;

const LIMIT = 10;
const TIMEOUT_MS = 5000;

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

export async function searchBooks(q: string): Promise<Item[]> {
  return (await openLibraryDocs(q, LIMIT)).map(normalizeOpenLibraryBook).filter(Boolean);
}

export const MAX_ISBNS = 20;
const ISBN_TIMEOUT_MS = 10_000; // a 20-ISBN query is slower than a title search
export const ISBN = /^(\d{13}|\d{9}[\dX])$/;

/**
 * Every requested ISBN's work, in one request. A work's `isbn` list holds all
 * its editions' ISBNs (10 and 13 digit), so the requested ones are matched
 * against the raw list before the mapping trims it. Each item carries
 * `matchedIsbns`, which the handler turns into `matches` once the catalog ids
 * are known.
 */
export async function lookupIsbns(isbns: string[]): Promise<Item[]> {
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

// deno-lint-ignore no-explicit-any
export async function cacheItems(admin: any, items: Item[], caller: string): Promise<Item[]> {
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
    reportError(caller, `[${caller}] cache write failed`, error?.message ?? 'no rows');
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
    if (extError) reportError(caller, `[${caller}] ${table} write failed`, extError.message);
  }
  return withIds;
}

/** What the apps' lookupCatalogIsbns and searchCatalog expect back. */
export type BookAnswer = { results: Item[]; matches: Record<string, string>; failed: string[] };

/**
 * lookupIsbns plus the cache write, as one answer: each found ISBN mapped to
 * its catalog id. Never throws. A provider or cache failure is `failed:
 * ['book']`, so the caller retries those ISBNs instead of treating them as
 * "no such book".
 */
// deno-lint-ignore no-explicit-any
export async function lookupIsbnMatches(admin: any, isbns: string[], caller: string): Promise<BookAnswer> {
  let items: Item[];
  try {
    items = await lookupIsbns(isbns);
  } catch (error) {
    reportError(caller, `[${caller}] book search failed`, String(error));
    return { results: [], matches: {}, failed: ['book'] };
  }
  const cached = await cacheItems(admin, items, caller);
  const matches: Record<string, string> = {};
  const results = cached.map(({ matchedIsbns, ...item }: Item) => {
    if (item.id) for (const isbn of matchedIsbns ?? []) matches[isbn] ??= item.id;
    return item;
  });
  return { results, matches, failed: cached.some((i: Item) => !i.id) ? ['book'] : [] };
}

/** searchBooks plus the cache write, in the same shape. Never throws. */
// deno-lint-ignore no-explicit-any
export async function searchBookItems(admin: any, q: string, caller: string): Promise<BookAnswer> {
  let items: Item[];
  try {
    items = await searchBooks(q);
  } catch (error) {
    reportError(caller, `[${caller}] book search failed`, String(error));
    return { results: [], matches: {}, failed: ['book'] };
  }
  const results = await cacheItems(admin, items, caller);
  return { results, matches: {}, failed: results.some((i: Item) => !i.id) ? ['book'] : [] };
}
