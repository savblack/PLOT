/**
 * Reading a Goodreads or StoryGraph library export (stage D of the pivot
 * plan). Pure functions only: text in, entries out. Matching an entry to a
 * catalog item and writing the library row are in bookImport.js.
 *
 * Both sites export one CSV, one row per book:
 *   Goodreads   Title, Author, ISBN, ISBN13, My Rating, Date Read, Date Added,
 *               Exclusive Shelf, My Review, Private Notes, ...
 *               (ISBNs are written as ="9780000000000" so a spreadsheet keeps
 *               the leading zeros)
 *   StoryGraph  Title, Authors, ISBN/UID, Format, Read Status, Date Added,
 *               Last Date Read, Dates Read, Star Rating, Review, ...
 *
 * An entry never carries a catalog ID: those come only from a provider
 * response (see mediaCatalog.js).
 */
import { parseCSV, fuzzyCol } from './importParsing.js';

/**
 * @typedef {'goodreads'|'storygraph'} BookImportSource
 *
 * @typedef {Object} BookImportEntry
 * @property {string} title       As the export wrote it.
 * @property {string|null} author The first author.
 * @property {string[]} isbns     10 or 13 characters each, digits (and a final X). May be empty.
 * @property {'planned'|'in_progress'|'finished'|'paused'|'dropped'} status
 * @property {number|null} rating 0.5 to 5 in half steps, or null when unrated.
 * @property {string|null} note   The person's own private note or review text.
 * @property {string|null} startedAt  YYYY-MM-DD, or null when the export has none.
 * @property {string|null} finishedAt YYYY-MM-DD, or null when the export has none.
 */

/** A note longer than this is cut. Reviews are prose; this is far above any real one. */
export const BOOK_NOTE_MAX = 10000;

// Whole-header match. Substring matching would take "Author l-f" for "Author"
// and "Average Rating" for "Rating".
function col(headers, ...names) {
  const normalised = headers.map(fuzzyCol);
  for (const name of names) {
    const index = normalised.indexOf(fuzzyCol(name));
    if (index !== -1) return index;
  }
  return -1;
}

const cell = (row, index) => (index === -1 ? '' : String(row[index] ?? '').trim());

function isbnChecks(value) {
  const digit = (ch) => (ch === 'X' ? 10 : Number(ch));
  if (value.length === 13) {
    return [...value].reduce((sum, ch, i) => sum + digit(ch) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  }
  return [...value].reduce((sum, ch, i) => sum + digit(ch) * (10 - i), 0) % 11 === 0;
}

/**
 * The ISBN inside a cell: `="0439023483"`, `978-0-439-02348-1`, or plain.
 * Only a real ISBN comes back: 10 or 13 characters, nothing in the cell but
 * the number and its punctuation, and a check digit that adds up. That is
 * what leaves StoryGraph's own non-ISBN UIDs out, including one that happens
 * to hold ten digits; a made-up ISBN could match somebody else's book.
 * @param {string} raw
 * @returns {string|null}
 */
export function cleanIsbn(raw) {
  const text = String(raw ?? '').trim().toUpperCase();
  if (!/^(=?")?[\dX\s-]*"?$/.test(text)) return null;
  const value = text.replace(/[^0-9X]/g, '');
  if (!(/^\d{13}$/.test(value) || /^\d{9}[\dX]$/.test(value))) return null;
  return isbnChecks(value) ? value : null;
}

/**
 * A date cell to YYYY-MM-DD. Both sites write YYYY/MM/DD. Built from the
 * digits, never through `new Date(text)`: that reads a slash date as local
 * midnight and can land on the day before.
 * @param {string} raw
 * @returns {string|null}
 */
export function bookDate(raw) {
  const m = String(raw ?? '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Stars to the library's scale: half steps from 0.5 to 5. Zero and blank mean
 * "not rated". StoryGraph allows quarter stars, which round to the nearest half.
 * @param {string} raw
 * @returns {number|null}
 */
export function bookRating(raw) {
  const stars = parseFloat(String(raw ?? '').trim());
  if (!Number.isFinite(stars) || stars <= 0) return null;
  return Math.min(5, Math.max(0.5, Math.round(stars * 2) / 2));
}

const SHELF_STATUS = {
  read: 'finished',
  currentlyreading: 'in_progress',
  toread: 'planned',
  didnotfinish: 'dropped',
  dnf: 'dropped',
  abandoned: 'dropped',
  paused: 'paused',
  onhold: 'paused',
};

/**
 * The shelf or read status as one of the library's five states. Goodreads lets
 * people add their own exclusive shelves; one this does not know is kept as
 * "planned" rather than left out, because the book is still in their library.
 * @param {string} raw
 * @returns {BookImportEntry['status']}
 */
export function bookStatus(raw) {
  return SHELF_STATUS[fuzzyCol(String(raw ?? ''))] || 'planned';
}

function note(...texts) {
  const text = texts.map((t) => String(t ?? '').trim()).find(Boolean);
  return text ? text.slice(0, BOOK_NOTE_MAX) : null;
}

/** @param {string[]} headers */
export function isGoodreadsExport(headers) {
  return col(headers, 'Exclusive Shelf') !== -1 && col(headers, 'Title') !== -1;
}

/** @param {string[]} headers */
export function isStoryGraphExport(headers) {
  return col(headers, 'Read Status') !== -1 && col(headers, 'Title') !== -1;
}

/**
 * @param {string[][]} rows parseCSV output, header row first.
 * @returns {BookImportEntry[]}
 */
function readGoodreads(rows) {
  const h = rows[0];
  const at = {
    title: col(h, 'Title'), author: col(h, 'Author'), isbn: col(h, 'ISBN'), isbn13: col(h, 'ISBN13'),
    rating: col(h, 'My Rating'), read: col(h, 'Date Read'), shelf: col(h, 'Exclusive Shelf'),
    review: col(h, 'My Review'), notes: col(h, 'Private Notes'),
  };
  return rows.slice(1).map((r) => {
    const title = cell(r, at.title);
    if (!title) return null;
    const status = bookStatus(cell(r, at.shelf));
    return {
      title,
      author: cell(r, at.author) || null,
      isbns: [cleanIsbn(cell(r, at.isbn13)), cleanIsbn(cell(r, at.isbn))].filter(Boolean),
      status,
      rating: bookRating(cell(r, at.rating)),
      note: note(cell(r, at.notes), cell(r, at.review)),
      startedAt: null, // the export has no start date
      finishedAt: status === 'finished' ? bookDate(cell(r, at.read)) : null,
    };
  }).filter(Boolean);
}

// "Dates Read" is "2024/01/03-2024/01/20", several reads separated by commas,
// newest last. The start of the newest read is the start date; a read still
// under way may be written as its start date alone.
function storyGraphStart(raw) {
  const last = String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean).pop() || '';
  const m = last.match(/^(\d{4}\/\d{1,2}\/\d{1,2})(?:\s*-\s*(\d{4}\/\d{1,2}\/\d{1,2})?)?$/);
  return m ? bookDate(m[1]) : null;
}

/**
 * @param {string[][]} rows parseCSV output, header row first.
 * @returns {BookImportEntry[]}
 */
function readStoryGraph(rows) {
  const h = rows[0];
  const at = {
    title: col(h, 'Title'), authors: col(h, 'Authors'), isbn: col(h, 'ISBN/UID', 'ISBN'),
    rating: col(h, 'Star Rating'), read: col(h, 'Last Date Read'), dates: col(h, 'Dates Read'),
    status: col(h, 'Read Status'), review: col(h, 'Review'),
  };
  return rows.slice(1).map((r) => {
    const title = cell(r, at.title);
    if (!title) return null;
    const status = bookStatus(cell(r, at.status));
    return {
      title,
      author: cell(r, at.authors).split(',')[0].trim() || null,
      isbns: [cleanIsbn(cell(r, at.isbn))].filter(Boolean),
      status,
      rating: bookRating(cell(r, at.rating)),
      note: note(cell(r, at.review)),
      startedAt: status === 'planned' ? null : storyGraphStart(cell(r, at.dates)),
      finishedAt: status === 'finished' ? bookDate(cell(r, at.read)) : null,
    };
  }).filter(Boolean);
}

/**
 * Read a library export. An unrecognised file is `source: null` with no
 * entries; a CSV with an unclosed quote throws, as parseCSV does.
 * @param {string} text
 * @returns {{ source: BookImportSource|null, entries: BookImportEntry[] }}
 */
export function parseBookExport(text) {
  // Spreadsheet programs put a byte-order mark first; it would become part of the first header.
  const raw = String(text ?? '');
  const rows = parseCSV(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
  if (rows.length < 1) return { source: null, entries: [] };
  if (isGoodreadsExport(rows[0])) return { source: 'goodreads', entries: readGoodreads(rows) };
  if (isStoryGraphExport(rows[0])) return { source: 'storygraph', entries: readStoryGraph(rows) };
  return { source: null, entries: [] };
}

/**
 * A title as people would type it. Goodreads appends the series in brackets
 * ("A Title (A Series, #1)"); that suffix is not part of the title.
 * @param {string} title
 * @returns {string}
 */
export function plainBookTitle(title) {
  return String(title ?? '').replace(/\s*\([^()]*\)\s*$/, '').trim();
}

const matchText = (value) => String(value ?? '')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()
  .replace(/^(the|a|an) /, '');

const lastName = (name) => matchText(name).split(' ').pop() || '';

/**
 * Choose the result that is this entry's book, or none. Used for entries with
 * no ISBN match, and to spot a book already in the library. A wrong book in
 * someone's library is worse than a book left out, so:
 *
 * - when the export names an author, one of the result's authors must share
 *   that surname;
 * - a result with exactly the same title wins;
 * - otherwise the titles may differ only by a subtitle after a colon, and
 *   then only when a single result qualifies. "A Title" must not quietly
 *   become "A Title: The Graphic Edition" when there is also a plain match
 *   to be had, or when two different subtitled books are on offer.
 *
 * @param {Pick<BookImportEntry, 'title'|'author'>} entry
 * @param {Array<{ kind?: string, title?: string, creators?: Array<{ name: string, role?: string }> }>} results
 * @returns {any|null} One of `results`, never a copy.
 */
export function pickBookMatch(entry, results = []) {
  const plain = plainBookTitle(entry.title);
  const wanted = matchText(plain);
  if (!wanted) return null;
  const wantedMain = matchText(plain.split(':')[0]);
  const surname = entry.author ? lastName(entry.author) : '';
  const eligible = results.filter((r) => r && (!r.kind || r.kind === 'book')
    && (!surname || (r.creators || []).some((c) => lastName(c?.name) === surname)));

  const exact = eligible.filter((r) => matchText(r.title) === wanted);
  if (exact.length) return surname || exact.length === 1 ? exact[0] : null;

  const loose = eligible.filter((r) => matchText(r.title) === wantedMain
    || matchText(String(r.title ?? '').split(':')[0]) === wanted);
  return loose.length === 1 ? loose[0] : null;
}
