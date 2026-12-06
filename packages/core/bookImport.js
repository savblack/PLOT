/**
 * Importing a Goodreads or StoryGraph library export into the library (stage
 * D of the pivot plan). A one-off, user-run import: nothing here syncs.
 *
 *   parse    bookImportParsing.js reads the CSV into entries
 *   resolve  each entry is matched to a catalog item: by ISBN first, twenty
 *            to a request, then by title and author for the rest
 *   write    one library row per matched book
 *
 * An import never overwrites what is already in the library: a book the
 * person has saved is counted as a duplicate and left exactly as it is, the
 * same rule the watch-history imports follow for ratings, reviews and notes.
 *
 * Lookups are paced (REQUEST_GAP_MS) to stay under the search function's
 * per-account limit of 40 requests a minute, and books already in the library
 * are skipped before any lookup, so running an import again after it stopped
 * part-way spends its allowance only on the books still missing.
 *
 * Two ways to run it, sharing every step:
 * - in the page: importBookExport. Does nothing while MEDIA_CATALOG_ENABLED
 *   is off, because both lookups answer empty then.
 * - in the background: the import-worker edge function runs the same parse,
 *   resolve and write in slices for a queued job (importJobs.js,
 *   BOOK_IMPORT_SOURCES), with its own Open Library lookups injected. The
 *   worker is the service role and has no session, so it names the account:
 *   see `userId` on readSavedBooks and writeBookEntries.
 */
import { supabase } from './supabase.js';
import { getConfig } from './config.js';
import { parseBookExport, pickBookMatch, plainBookTitle } from './bookImportParsing.js';
import { lookupCatalogIsbns, searchCatalog, ISBN_LOOKUP_MAX } from './mediaLibrary.js';
import { reportImport, reportImportOutcome, IMPORT_FAILURE_REASONS, IMPORT_ENTRY_POINTS } from './importPipeline.js';
import { createImportRetry, runImportWrite, noteImportFailure, withImportFailures, IMPORT_NOT_SENT } from './importRetry.js';

/**
 * @typedef {import('./bookImportParsing.js').BookImportEntry} BookImportEntry
 * @typedef {import('./mediaLibrary.js').CatalogResult} CatalogResult
 * @typedef {{ entry: BookImportEntry, item: CatalogResult }} ResolvedBook
 */

const WRITE_BATCH = 50;
/** 1.6 seconds between lookups is about 37 a minute, under the limit of 40. */
export const REQUEST_GAP_MS = 1600;
const LIBRARY_PAGE = 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** The search function refuses a longer term. */
const MAX_TERM = 100;

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

function searchTerm(entry) {
  const title = plainBookTitle(entry.title);
  const full = entry.author ? `${title} ${entry.author}` : title;
  return (full.length <= MAX_TERM ? full : title).slice(0, MAX_TERM);
}

/**
 * The books already in the signed-in person's library, as catalog items.
 * A failed read is an empty list: the write still refuses duplicates, so the
 * only cost is lookups that turn out not to have been needed.
 *
 * @param {string} [userId] Only for the import-worker (`importActsForUser`).
 *   In the apps the session and row-level security already limit the read to
 *   the signed-in person. The worker reads as the service role, which sees
 *   every account, so there the account is required: without one it reads
 *   nothing rather than everybody's library.
 * @returns {Promise<any[]>}
 */
export async function readSavedBooks(userId) {
  const saved = [];
  const acting = Boolean(getConfig().importActsForUser);
  if (acting && !userId) return saved;
  for (let from = 0; ; from += LIBRARY_PAGE) {
    let query = supabase
      .from('media_library')
      .select('media_items(id, kind, title, creators, external_ids)');
    if (acting) query = query.eq('user_id', userId);
    const { data, error } = await query
      .order('created_at', { ascending: true })
      .range(from, from + LIBRARY_PAGE - 1);
    if (error || !Array.isArray(data)) return saved;
    for (const row of data) if (row?.media_items?.kind === 'book') saved.push(row.media_items);
    if (data.length < LIBRARY_PAGE) return saved;
  }
}

function alreadySaved(entry, saved, savedIsbns) {
  return entry.isbns.some((i) => savedIsbns.has(i)) || Boolean(pickBookMatch(entry, saved));
}

/**
 * Match entries to catalog items. Never throws.
 *
 * - `alreadySaved` are in the library already; nothing is looked up for them.
 * - `unmatched` were looked up and no book was found (or none it could be
 *   sure of): the screen can list them.
 * - `notTried` were never answered, because a lookup failed or the allowance
 *   ran out. They are not "no such book"; running the import again picks them up.
 *
 * @param {BookImportEntry[]} entries
 * @param {{ lookup?: typeof lookupCatalogIsbns, search?: typeof searchCatalog, saved?: any[],
 *   pause?: () => Promise<unknown>, onProgress?: (done: number, total: number) => void }} [options]
 *   `saved` is readSavedBooks()'s list. Tests inject `lookup`, `search` and `pause`.
 * @returns {Promise<{ resolved: ResolvedBook[], alreadySaved: BookImportEntry[], unmatched: BookImportEntry[],
 *   notTried: BookImportEntry[], rateLimited: boolean }>}
 */
export async function resolveBookEntries(entries, {
  lookup = lookupCatalogIsbns, search = searchCatalog, saved = [], pause = () => sleep(REQUEST_GAP_MS), onProgress,
} = {}) {
  /** @type {ResolvedBook[]} */
  const resolved = [];
  const skipped = [];
  const unmatched = [];
  const notTried = [];
  let rateLimited = false;
  let done = 0;
  const progress = (count) => { done += count; try { onProgress?.(done, entries.length); } catch { /* a progress bar must not stop an import */ } };
  let requests = 0;
  const paced = async (call) => { if (requests++) await pause(); return call(); };

  const savedIsbns = new Set(saved.flatMap((item) => [].concat(item?.external_ids?.isbn13 ?? [])));
  const wanted = [];
  for (const entry of entries) {
    if (saved.length && alreadySaved(entry, saved, savedIsbns)) { skipped.push(entry); progress(1); } else wanted.push(entry);
  }

  // 1. By ISBN, one request for each batch of distinct ISBNs.
  /** @type {Map<string, CatalogResult>} */
  const byIsbn = new Map();
  const answered = new Set();
  const isbns = [...new Set(wanted.flatMap((e) => e.isbns))];
  for (const batch of chunks(isbns, ISBN_LOOKUP_MAX)) {
    const answer = await paced(() => lookup(batch));
    if (answer.rateLimited) { rateLimited = true; break; }
    if (answer.failed.length) continue; // these stay unanswered
    const byId = new Map(answer.results.filter((r) => r?.id).map((r) => [r.id, r]));
    for (const isbn of batch) {
      answered.add(isbn);
      const item = byId.get(answer.matches[isbn]);
      if (item) byIsbn.set(isbn, item);
    }
  }

  // 2. By title and author, for entries the ISBN step answered without a match.
  for (const entry of wanted) {
    const isbn = entry.isbns.find((i) => byIsbn.has(i));
    if (isbn) { resolved.push({ entry, item: byIsbn.get(isbn) }); progress(1); continue; }
    if (entry.isbns.some((i) => !answered.has(i)) || rateLimited) { notTried.push(entry); progress(1); continue; }
    const answer = await paced(() => search(searchTerm(entry), { kinds: ['book'] }));
    if (answer.rateLimited) { rateLimited = true; notTried.push(entry); progress(1); continue; }
    const item = pickBookMatch(entry, answer.results.filter((r) => r?.id));
    if (item) resolved.push({ entry, item });
    else if (answer.failed.length) notTried.push(entry);
    else unmatched.push(entry);
    progress(1);
  }
  return { resolved, alreadySaved: skipped, unmatched, notTried, rateLimited };
}

// Noon UTC keeps the export's calendar day in every time zone.
const atNoon = (date) => (date ? `${date}T12:00:00.000Z` : null);

/**
 * The library row for a matched book. Only fields an insert may send (see the
 * column grants in 20261205110000_media_library.sql): never an id, and never
 * an owner from the apps, where the database fills it in from the session.
 * @param {ResolvedBook} match
 * @param {string} [userId] The import-worker only: it has no session, so it
 *   names the owner. A signed-in client that sent this would be refused.
 */
export function bookLibraryRow({ entry, item }, userId) {
  return {
    ...(userId ? { user_id: userId } : {}),
    media_item_id: item.id,
    status: entry.status,
    progress_unit: 'percent',
    rating: entry.rating,
    note: entry.note,
    started_at: atNoon(entry.startedAt),
    finished_at: atNoon(entry.finishedAt),
  };
}

/**
 * Write the matched books. Two entries for the same book (two editions of one
 * work) become one row: the first is kept. A book already in the library is a
 * duplicate, not a failure, and is left untouched.
 *
 * @param {ResolvedBook[]} resolved
 * @param {{ userId?: string, onProgress?: (done: number, total: number) => void, retry?: import('./importRetry.js').ImportRetry }} [options]
 *   `userId` is used only by the import-worker (`importActsForUser`), where it
 *   is required; the apps' rows never name an owner.
 * @returns {Promise<{ inserted: number, duplicates: number, failed: number, failures?: import('./importRetry.js').ImportFailureCount[] }>}
 */
export async function writeBookEntries(resolved, { userId, onProgress, retry = createImportRetry() } = {}) {
  const acting = Boolean(getConfig().importActsForUser);
  if (acting && !userId) {
    // The service role would write rows with no owner. Refuse the lot.
    const failures = [];
    noteImportFailure(failures, IMPORT_NOT_SENT, resolved.length);
    return withImportFailures({ inserted: 0, duplicates: 0, failed: resolved.length }, failures);
  }
  const seen = new Set();
  const rows = [];
  for (const match of resolved) {
    if (seen.has(match.item.id)) continue;
    seen.add(match.item.id);
    rows.push(bookLibraryRow(match, acting ? userId : undefined));
  }
  let inserted = 0;
  let duplicates = resolved.length - rows.length;
  let failed = 0;
  /** @type {import('./importRetry.js').ImportFailureCount[]} */
  const failures = [];
  let done = 0;
  const insert = (payload) => runImportWrite(() => supabase.from('media_library').insert(payload).select('id'), retry);

  for (const batch of chunks(rows, WRITE_BATCH)) {
    const whole = await insert(batch);
    if (!whole.failure) {
      inserted += batch.length;
    } else if (whole.failure.error_code === '23505') {
      // At least one is already saved, which refuses the whole batch. Go one
      // at a time so the rest are saved and only the duplicates are skipped.
      for (const row of batch) {
        const one = await insert([row]);
        if (!one.failure) inserted += 1;
        else if (one.failure.error_code === '23505') duplicates += 1;
        else { failed += 1; noteImportFailure(failures, one.failure, 1); }
      }
    } else {
      failed += batch.length;
      noteImportFailure(failures, whole.failure, batch.length);
    }
    done += batch.length;
    try { onProgress?.(done, rows.length); } catch { /* a progress bar must not stop an import */ }
  }
  return withImportFailures({ inserted, duplicates, failed }, failures);
}

/**
 * Import one export file from start to finish, reporting import_started and
 * then import_completed or import_failed (source `goodreads` or `storygraph`)
 * through the same seam the watch-history imports use. Never throws.
 *
 * @param {string} text The CSV's text.
 * @param {{ entry?: string, onProgress?: (stage: 'resolve'|'write', done: number, total: number) => void,
 *   lookup?: typeof lookupCatalogIsbns, search?: typeof searchCatalog, pause?: () => Promise<unknown>,
 *   retry?: import('./importRetry.js').ImportRetry, now?: () => number }} [options]
 * @returns {Promise<{ ok: boolean, source: string|null, reason?: string, total: number, inserted: number,
 *   duplicates: number, failed: number, unmatched: BookImportEntry[], notTried: BookImportEntry[], rateLimited: boolean }>}
 *   `ok` is false only when nothing could be imported at all; `reason` then
 *   holds an IMPORT_FAILURE_REASONS slug. `duplicates` counts every book that
 *   was already in the library, whether it was spotted before or at the write.
 */
export async function importBookExport(text, {
  entry = IMPORT_ENTRY_POINTS.IMPORT_PAGE, onProgress, lookup, search, pause, retry, now = Date.now,
} = {}) {
  const started = now();
  const nothing = { total: 0, inserted: 0, duplicates: 0, failed: 0, unmatched: [], notTried: [], rateLimited: false };
  const stop = (source, reason, extra = {}) => {
    reportImport('failed', { source: source || 'books', reason, entry });
    return { ok: false, source, reason, ...nothing, ...extra };
  };

  let parsed;
  try { parsed = parseBookExport(text); } catch { return stop(null, IMPORT_FAILURE_REASONS.UNREADABLE_FILE); }
  const { source, entries } = parsed;
  if (!source) return stop(null, IMPORT_FAILURE_REASONS.UNREADABLE_FILE);
  if (!entries.length) return stop(source, IMPORT_FAILURE_REASONS.EMPTY_FILE);
  reportImport('started', { source, count: entries.length, entry });

  const saved = await readSavedBooks();
  const { resolved, alreadySaved: skipped, unmatched, notTried, rateLimited } = await resolveBookEntries(entries, {
    saved, ...(lookup ? { lookup } : {}), ...(search ? { search } : {}), ...(pause ? { pause } : {}),
    onProgress: (done, total) => onProgress?.('resolve', done, total),
  });
  const summary = { total: entries.length, unmatched, notTried, rateLimited };
  // Nothing matched and some were never answered: the lookups failed, which
  // is different from an export full of books the catalog does not have.
  if (!resolved.length && notTried.length) {
    return stop(source, IMPORT_FAILURE_REASONS.MATCH_FAILED, summary);
  }

  const outcome = await writeBookEntries(resolved, {
    ...(retry ? { retry } : {}),
    onProgress: (done, total) => onProgress?.('write', done, total),
  });
  reportImportOutcome(source, outcome, { entry, duration_ms: now() - started });
  const savedNothing = !outcome.inserted && outcome.failed > 0;
  return {
    ok: !savedNothing,
    source,
    ...(savedNothing ? { reason: IMPORT_FAILURE_REASONS.WRITE_FAILED } : {}),
    ...summary,
    inserted: outcome.inserted,
    duplicates: outcome.duplicates + skipped.length,
    failed: outcome.failed,
  };
}
