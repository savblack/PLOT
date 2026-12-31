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
import { normalizeOpenLibraryBook, openLibraryWorkDescription } from './mediaCatalog.generated.js';

// deno-lint-ignore no-explicit-any
export type Item = any;

const LIMIT = 10;
const TIMEOUT_MS = 5000;

/** Open Library and Wikidata both ask automated clients to say who they are. */
export function userAgent() {
  const contact = Deno.env.get('OPENLIBRARY_CONTACT');
  return contact ? `Plot (theplot.tv; ${contact})` : 'Plot (theplot.tv)';
}

// readinglog_count (how many people have shelved it) is what orders a book
// against movies and games in search (core search.js resultReach).
const OPENLIBRARY_FIELDS = 'key,title,author_name,first_publish_year,cover_i,isbn,number_of_pages_median,subject,readinglog_count';

type By = 'q' | 'author' | 'authorPhrase';

/** Open Library answered, but not usefully: worth one more try. */
class OpenLibraryBusy extends Error {}

// deno-lint-ignore no-explicit-any
async function openLibraryDocsOnce(q: string, limit: number, timeoutMs: number, by: By = 'q'): Promise<any[]> {
  // `author` asks for one author's works, best-known (most shelved) first.
  // It matches loosely (any shared word), and `authorPhrase` asks for the
  // exact name instead. See booksByAuthor for why both.
  const ask = by === 'author' ? `author=${encodeURIComponent(q)}&sort=readinglog`
    : by === 'authorPhrase' ? `q=${encodeURIComponent(`author_name:"${q.replace(/["\\]/g, ' ').trim()}"`)}&sort=readinglog`
    : `q=${encodeURIComponent(q)}`;
  const url = `https://openlibrary.org/search.json?${ask}&limit=${limit}&fields=${OPENLIBRARY_FIELDS}`;
  // Built outside the try: only the request itself counts as "busy".
  const headers = { 'User-Agent': userAgent() };
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch (reason) {
    // Too slow, or the connection dropped.
    throw new OpenLibraryBusy(`openlibrary ${reason instanceof Error ? reason.name : 'unreachable'}`);
  }
  if (res.status >= 500 || res.status === 429) throw new OpenLibraryBusy(`openlibrary ${res.status}`);
  // 422 is Open Library declining a search it will not run: "the" or "pr",
  // seen live on 31 Dec 2026 while a title was still being typed. That is no
  // books, not a failure to tell the person about.
  if (res.status === 422) {
    await res.body?.cancel();
    return [];
  }
  if (!res.ok) throw new Error(`openlibrary ${res.status}`);
  const body = await res.json();
  return Array.isArray(body?.docs) ? body.docs : [];
}

/**
 * `retry` asks once more when Open Library was too slow or busy. On Staging
 * (6 Dec 2026) a plain title search missed the 5 second limit on 2 runs in 4
 * and answered in about 2 seconds straight afterwards, so one more try turns
 * most "books could not be searched" into results. A request Open Library
 * refuses outright (a 4xx) is not tried again.
 */
// deno-lint-ignore no-explicit-any
async function openLibraryDocs(q: string, limit: number, timeoutMs = TIMEOUT_MS, retry = false, by: By = 'q'): Promise<any[]> {
  try {
    return await openLibraryDocsOnce(q, limit, timeoutMs, by);
  } catch (reason) {
    if (!retry || !(reason instanceof OpenLibraryBusy)) throw reason;
    return await openLibraryDocsOnce(q, limit, timeoutMs, by);
  }
}

/**
 * A person is waiting on this one, so it gets the second try. Study aids are
 * left out (studyAid), and a book without a cover goes after the ones with
 * one, keeping Open Library's order otherwise. No more are asked for to fill
 * the gaps: past the first ten, Open Library's matches stop being about the
 * search ("Project Hail Mary" then brings Othello).
 */
export async function searchBooks(q: string): Promise<Item[]> {
  const docs = (await openLibraryDocs(q, LIMIT, TIMEOUT_MS, true)).filter((doc) => !studyAid(doc));
  const books = docs.map(normalizeOpenLibraryBook).filter(Boolean);
  return [...books.filter((b: Item) => b.coverUrl), ...books.filter((b: Item) => !b.coverUrl)];
}

/**
 * Whether an Open Library doc is a summary, study guide, workbook or similar
 * aid about another book rather than a book itself. Searching "Project Hail
 * Mary" brought eight of them in ten results (24 Dec 2026). Only the title
 * and the author are read: subjects are shared across a work's editions, and
 * Hamlet itself carries "Study guides". Real titles that merely contain
 * "analysis" or "notes" (The Analysis of Mind, Notes on a Scandal) are kept.
 * @param doc a search doc or a trending work
 */
export function studyAid(doc: unknown): boolean {
  // deno-lint-ignore no-explicit-any
  const d = doc as any;
  const title = typeof d?.title === 'string' ? d.title.toLowerCase().replace(/\s+/g, ' ').trim() : '';
  if (STUDY_AID_TITLE.test(title)) return true;
  const authors = Array.isArray(d?.author_name) ? d.author_name : [];
  return authors.some((a: unknown) => typeof a === 'string' && STUDY_AID_AUTHOR.test(a.toLowerCase()));
}
const STUDY_AID_TITLE = new RegExp([
  // "Summary Justice" and "The Artist's Way Workbook" are real books, so
  // these words count only in the shapes the aids use.
  '^summary\\s*[:\\-]', '\\bsummary (?:of|and|&)\\b', '^analysis (?:and|&) summary\\b', '\\banalysis and summary of\\b',
  '\\bstudy guide', '\\bsparknotes\\b', '\\bcliff\\s?s?\\s?notes\\b', '\\bcompanion workbook\\b', '\\bworkbook (?:for|to|on)\\b',
  '\\bconversation starters\\b', '\\btrivia (?:quiz|book|questions|challenge)\\b', '^resumen de\\b',
].join('|'));
const STUDY_AID_AUTHOR = new RegExp([
  'summary', 'sparknotes', 'spark publishing', 'cliffs\\s?notes', '^key notes$', '^irb media$', '^good reads publishing$',
  '^sapiens editorial$', '^instaread', '^readtrepreneur', '^bookhabits',
].join('|'));
// For picks: a few more asked for than shown, so a list with aids taken out is still full.
const STUDY_AID_SPARE = 6;

/**
 * "More by" an author, for For You picks (catalog-search `picks`): their
 * best-known works, most shelved first, never a study aid about them.
 * Not a person waiting on a search box, so no second try.
 */
export async function booksByAuthor(name: string, limit = 6): Promise<Item[]> {
  // deno-lint-ignore no-explicit-any
  const keep = (docs: any[]) => docs.filter((doc) => writtenBy(doc?.author_name, name) && !studyAid(doc));
  // The loose search ranks an author's best-known works well ("J.R.R.
  // Tolkien" brings The Hobbit), but mixes in other people who share a word
  // ("E. L. James" brought Mark Twain), so only the author's own are kept.
  // When that leaves too few, the exact-name search fills the rest: a
  // less-known author can be crowded out of the loose one entirely.
  let docs = keep(await openLibraryDocs(name, limit + STUDY_AID_SPARE, TIMEOUT_MS, false, 'author'));
  if (docs.length < limit) {
    try {
      const seen = new Set(docs.map((doc) => doc?.key));
      const more = keep(await openLibraryDocs(name, limit + STUDY_AID_SPARE, TIMEOUT_MS, false, 'authorPhrase'));
      docs = [...docs, ...more.filter((doc) => !seen.has(doc?.key))];
    } catch { /* keep what the first search found */ }
  }
  return docs.map(normalizeOpenLibraryBook).filter(Boolean).slice(0, limit);
}

/**
 * Whether one of a book's authors is the author asked for. Open Library's
 * plain `author=` search answered "E. L. James" with Mark Twain, Henrik Ibsen and a chemistry
 * textbook (seen live, 24 Dec 2026). A book counts only when an author's name
 * is the same name: the same letters, ignoring case, accents, dots and spaces
 * ("E.L. James" is "E. L. James"), with "King, Stephen" read as "Stephen
 * King". Other word orders do not count: "James Henry" is not "Henry James".
 * @param authors a search doc's `author_name`
 */
export function writtenBy(authors: unknown, name: string): boolean {
  if (!Array.isArray(authors)) return false;
  const want = nameForms(name);
  if (!want.letters) return false;
  return authors.some((author) => {
    if (typeof author !== 'string') return false;
    return nameForms(author).letters === want.letters;
  });
}

function nameForms(name: string) {
  // "Last, First" (one comma) is read as "First Last".
  const parts = name.split(',');
  const ordered = parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
  const words = ordered.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return { letters: words.join('') };
}

/**
 * What people are reading this week on Open Library, for For You picks when
 * nobody's taste is known yet, never a study aid. Its works carry the same
 * fields a search doc does, so they map the same way. No book is left out for
 * its subjects (Savannah, 24 Dec 2026: Lolita, de Sade and dark romance all
 * stay), so the subjects are not fetched.
 */
export async function trendingBooks(limit = 12): Promise<Item[]> {
  const res = await fetch(`https://openlibrary.org/trending/weekly.json?limit=${limit + STUDY_AID_SPARE}`, {
    headers: { 'User-Agent': userAgent() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`openlibrary trending ${res.status}`);
  const body = await res.json();
  // deno-lint-ignore no-explicit-any
  const works: any[] = (Array.isArray(body?.works) ? body.works : []).filter((w: any) => OPENLIBRARY_WORK_KEY.test(String(w?.key ?? '')));
  if (!works.length) return [];
  const kept = works.filter((w) => !studyAid(w)).map(normalizeOpenLibraryBook).filter(Boolean).slice(0, limit);
  // An empty shelf would otherwise be kept for hours.
  if (!kept.length) throw new Error('openlibrary trending left nothing');
  return kept;
}

const OPENLIBRARY_WORK_KEY = /^\/works\/OL\d+W$/;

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

/** An Open Library work id, as an earlier search stored it in source_id. */
export const OPENLIBRARY_WORK_ID = /^OL\d{1,12}W$/;
/** A work record is a few kilobytes. Anything far larger is not read. */
const WORK_MAX_BYTES = 500_000;

/**
 * A book's description, from its work record. `olid` is checked because it
 * goes into the URL. Null when the work has no description, or no longer
 * exists (404): both are final answers. Throws when Open Library does not
 * answer properly, so the caller can try again another time.
 */
export async function fetchWorkDescription(olid: string): Promise<string | null> {
  if (!OPENLIBRARY_WORK_ID.test(olid)) throw new Error('not an Open Library work id');
  const res = await fetch(`https://openlibrary.org/works/${olid}.json`, {
    headers: { 'User-Agent': userAgent() },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`openlibrary work ${res.status}`);
  const text = await res.text();
  if (text.length > WORK_MAX_BYTES) throw new Error(`openlibrary work too large (${text.length})`);
  return openLibraryWorkDescription(JSON.parse(text));
}

/** A search result as its `media_items` row. */
export function catalogRow(i: Item) {
  return {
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
  };
}

// deno-lint-ignore no-explicit-any
export async function cacheItems(admin: any, items: Item[], caller: string): Promise<Item[]> {
  if (!items.length) return items;
  const rows = items.map(catalogRow);
  // Open Library's search carries no description; the item's detail fetch
  // fills it in later (catalog-search, `detail`). Rows with none are written
  // without the column, so searching for a book again never wipes it. The
  // same goes for a Hardcover cover: Plot holds its own copy, and a search
  // where the copy could not be made or found must not blank the stored one.
  // Each batch has one set of columns, so none is filled with a null.
  //
  // The batches hold different rows, so they are written at the same time,
  // and so are the per-kind tables after them. Production's database is in
  // Mumbai and this function runs near the person searching: on 31 Dec 2026
  // each write took about half a second from Sydney, and up to nine of them
  // one after another made saving 2.7 of a search's 6 to 7 seconds.
  const noDescription = (r: typeof rows[number]) => r.description == null;
  // For Hardcover only a cover in Plot's bucket is written here: anything else
  // (none, or the sealed address of one not copied yet) is left out, so this
  // never replaces a stored cover. A row that is new gets its sealed address
  // from hostCovers (catalogHardcover.ts), which only ever creates rows. A
  // book whose cover was borrowed from Hardcover (fillFromHardcover) carries
  // a sealed address until the copy lands, and is left out the same way.
  const inBucket = (r: typeof rows[number]) => typeof r.cover_url === 'string' && r.cover_url.includes('/storage/v1/object/public/catalog-covers/');
  const sealed = (r: typeof rows[number]) => typeof r.cover_url === 'string' && r.cover_url.includes('/functions/v1/catalog-cover?');
  const noCover = (r: typeof rows[number]) => (r.source === 'hardcover' && !inBucket(r)) || sealed(r);
  // deno-lint-ignore no-explicit-any
  const data: any[] = [];
  await Promise.all([[false, false], [true, false], [false, true], [true, true]].map(async ([withoutDescription, withoutCover]) => {
    const group = rows.filter((r) => noDescription(r) === withoutDescription && noCover(r) === withoutCover);
    if (!group.length) return;
    const payload = group.map((row) => {
      // deno-lint-ignore no-explicit-any
      const out: any = { ...row };
      if (withoutDescription) delete out.description;
      if (withoutCover) delete out.cover_url;
      return out;
    });
    const { data: written, error } = await admin.from('media_items')
      .upsert(payload, { onConflict: 'source,source_id' })
      .select('id, source, source_id');
    if (error || !written) {
      // Keep the ids the other group got; these items go back without one.
      reportError(caller, `[${caller}] cache write failed`, error?.message ?? 'no rows');
      return;
    }
    data.push(...written);
  }));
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
  const anime = withIds.filter((i) => i.kind === 'anime' && i.id).map((i) => ({
    media_item_id: i.id,
    format: i.extension.format ?? null,
    episodes: i.extension.episodes ?? null,
    duration_min: i.extension.durationMinutes ?? null,
    season: i.extension.season ?? null,
    season_year: i.extension.seasonYear ?? null,
    studios: i.extension.studios ?? [],
    airing_status: i.extension.airingStatus ?? null,
  }));
  const manga = withIds.filter((i) => i.kind === 'manga' && i.id).map((i) => ({
    media_item_id: i.id,
    format: i.extension.format ?? null,
    chapters: i.extension.chapters ?? null,
    volumes: i.extension.volumes ?? null,
    publishing_status: i.extension.publishingStatus ?? null,
  }));
  const extensions = ([
    ['media_book', books], ['media_game', games], ['media_anime', anime], ['media_manga', manga],
  ] as const).map(async ([table, extra]) => {
    if (!extra.length) return;
    const { error: extError } = await admin.from(table).upsert(extra, { onConflict: 'media_item_id' });
    if (extError) reportError(caller, `[${caller}] ${table} write failed`, extError.message);
  });
  // An audiobook's narrators and length belong to its audio edition, which
  // only opening the item fetches (catalog-search, `detail`); Hardcover's
  // search carries neither (seen live, 30 Dec 2026). So a search only ever
  // creates the row, with whatever it does carry, and never rewrites one that
  // exists: what opening the item stored is kept.
  const audiobooks = withIds.filter((i) => i.kind === 'audiobook' && i.id).map((i) => ({
    media_item_id: i.id,
    narrators: Array.isArray(i.extension?.narrators) ? i.extension.narrators : [],
    length_min: Number(i.extension?.lengthMinutes) > 0 ? i.extension.lengthMinutes : null,
  }));
  const audio = async () => {
    if (!audiobooks.length) return;
    const { error: audioError } = await admin.from('media_audiobook')
      .upsert(audiobooks, { onConflict: 'media_item_id', ignoreDuplicates: true });
    if (audioError) reportError(caller, `[${caller}] media_audiobook write failed`, audioError.message);
  };
  await Promise.all([...extensions, audio()]);
  return withIds;
}

/**
 * The works for these Open Library work ids, in one request. Used for "Also
 * as": the books behind a movie or show. Ids are checked because they go into
 * the query. A work Open Library no longer has is simply absent, but an
 * answer with none of them throws: that is far more likely a search that
 * failed quietly than every one of the works having gone.
 */
export async function lookupWorks(olids: string[]): Promise<Item[]> {
  const wanted = [...new Set(olids)].filter((o) => OPENLIBRARY_WORK_ID.test(o)).slice(0, MAX_ISBNS);
  if (!wanted.length) return [];
  const docs = await openLibraryDocs(`key:(${wanted.map((o) => `"/works/${o}"`).join(' OR ')})`, wanted.length, ISBN_TIMEOUT_MS);
  const byId = new Map<string, Item>();
  for (const doc of docs) {
    const item: Item = normalizeOpenLibraryBook(doc);
    if (item && wanted.includes(item.sourceId)) byId.set(item.sourceId, item);
  }
  if (!byId.size) throw new Error('openlibrary returned none of the works asked for');
  // In the order asked for.
  return wanted.map((o) => byId.get(o)).filter(Boolean);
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
