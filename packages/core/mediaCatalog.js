/**
 * Shared catalog shapes for the stage D/E content types (books, audiobooks,
 * games). Pure functions only: no network, no env, no Supabase. The edge
 * function that talks to each provider calls these to turn a provider's
 * response into one `MediaItem` row, so web and mobile read the same shape.
 *
 * Sources (see the Plot pivot strategy, Notion):
 *   books      Open Library (search.json)
 *   games      IGDB (/v4/games)
 * Hardcover (books, audiobooks) is added in a later slice once its response
 * shape has been checked against a live key.
 *
 * Never invent an external ID. Every `sourceId` here came from a provider
 * response, never from a hardcoded list.
 */

/**
 * @typedef {'book'|'audiobook'|'game'} MediaKind
 * @typedef {'books'|'games'} MediaGroup
 *
 * @typedef {Object} MediaItem
 * @property {MediaKind} kind
 * @property {MediaGroup} group    Drives the free-type rule and the search chips.
 * @property {string} source       Provider name, e.g. 'openlibrary', 'igdb'.
 * @property {string} sourceId     The provider's own ID, as a string.
 * @property {string} title
 * @property {string|null} releaseDate  ISO date (YYYY-MM-DD) or null.
 * @property {number|null} year
 * @property {string|null} coverUrl
 * @property {string|null} description
 * @property {string[]} genres
 * @property {Array<{name: string, role: string}>} creators
 * @property {Record<string, string|string[]>} externalIds
 * @property {Object} extension    Fields for the per-type table (media_book, media_game).
 */

/** Internal status scale. Every kind shares it; the UI shows the word that fits. */
export const MEDIA_STATUSES = ['planned', 'in_progress', 'finished', 'paused', 'dropped'];

/**
 * The word shown for each internal status, by kind. Mirrors the "Status vocab
 * by type" table in the strategy.
 */
export const STATUS_LABELS = {
  book: {
    planned: 'Want to read', in_progress: 'Reading', finished: 'Read',
    paused: 'Paused', dropped: "Didn't finish",
  },
  audiobook: {
    planned: 'Want to listen', in_progress: 'Listening', finished: 'Listened',
    paused: 'Paused', dropped: "Didn't finish",
  },
  game: {
    planned: 'Want to play', in_progress: 'Playing', finished: 'Beaten',
    paused: 'Shelved', dropped: 'Dropped',
  },
};

/** The unit each kind's progress is stored in. */
export const PROGRESS_UNITS = { book: 'percent', audiobook: 'minutes', game: 'hours' };

/** Estimated reading time, used only by stats and labeled as an estimate. */
export const MINUTES_PER_PAGE = 1.5;

/**
 * @param {MediaKind} kind
 * @param {string} status
 * @returns {string}
 */
export function statusLabel(kind, status) {
  return STATUS_LABELS[kind]?.[status] || '';
}

/**
 * @param {MediaKind} kind
 * @returns {MediaGroup}
 */
export function groupForKind(kind) {
  return kind === 'game' ? 'games' : 'books';
}

function cleanString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function yearFrom(value) {
  const year = Number(value);
  return Number.isInteger(year) && year > 0 && year < 3000 ? year : null;
}

/**
 * One document from Open Library's search.json. A document is a *work*; the
 * ISBN list is every edition's, so keep them as a list.
 * @param {Object} doc
 * @returns {MediaItem|null}
 */
export function normalizeOpenLibraryBook(doc) {
  const title = cleanString(doc?.title);
  const key = cleanString(doc?.key); // "/works/OL45883W"
  if (!title || !key) return null;
  const olid = key.split('/').filter(Boolean).pop();
  const year = yearFrom(doc.first_publish_year);
  const authors = Array.isArray(doc.author_name) ? doc.author_name.filter(cleanString) : [];
  const isbns = Array.isArray(doc.isbn) ? doc.isbn.filter((i) => typeof i === 'string' && i.length === 13) : [];
  const pages = Number(doc.number_of_pages_median);
  return {
    kind: 'book',
    group: 'books',
    source: 'openlibrary',
    sourceId: olid,
    title,
    releaseDate: year ? `${year}-01-01` : null,
    year,
    coverUrl: Number.isInteger(doc.cover_i) ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null,
    description: null, // search.json carries none; the work page does.
    genres: Array.isArray(doc.subject) ? doc.subject.filter(cleanString).slice(0, 5) : [],
    creators: authors.map((name) => ({ name, role: 'author' })),
    externalIds: { olid, ...(isbns.length ? { isbn13: isbns.slice(0, 20) } : {}) },
    extension: {
      pageCount: Number.isFinite(pages) && pages > 0 ? Math.round(pages) : null,
    },
  };
}

/**
 * One game from IGDB's /v4/games, requested with
 * `fields name,summary,first_release_date,cover.image_id,genres.name,
 *  platforms.name,involved_companies.company.name,involved_companies.developer,
 *  involved_companies.publisher,url`.
 * `first_release_date` is Unix seconds.
 * @param {Object} game
 * @returns {MediaItem|null}
 */
export function normalizeIgdbGame(game) {
  const title = cleanString(game?.name);
  if (!title || game?.id == null) return null;
  const iso = Number.isFinite(game.first_release_date)
    ? new Date(game.first_release_date * 1000).toISOString().slice(0, 10)
    : null;
  const companies = Array.isArray(game.involved_companies) ? game.involved_companies : [];
  const names = (flag) => companies
    .filter((c) => c?.[flag] && cleanString(c?.company?.name))
    .map((c) => c.company.name);
  const developers = names('developer');
  const publishers = names('publisher');
  const imageId = cleanString(game.cover?.image_id);
  return {
    kind: 'game',
    group: 'games',
    source: 'igdb',
    sourceId: String(game.id),
    title,
    releaseDate: iso,
    year: iso ? Number(iso.slice(0, 4)) : null,
    coverUrl: imageId ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.jpg` : null,
    description: cleanString(game.summary),
    genres: Array.isArray(game.genres) ? game.genres.map((g) => g?.name).filter(cleanString) : [],
    creators: [
      ...developers.map((name) => ({ name, role: 'developer' })),
      ...publishers.map((name) => ({ name, role: 'publisher' })),
    ],
    externalIds: { igdb: String(game.id) },
    extension: {
      platforms: Array.isArray(game.platforms) ? game.platforms.map((p) => p?.name).filter(cleanString) : [],
      developers,
      publishers,
    },
  };
}

/** A longer description is cut here. Open Library's run to a few paragraphs. */
export const DESCRIPTION_MAX = 4000;

/**
 * The description from an Open Library work record (/works/OL…W.json). The
 * field is either a string or `{ type, value }`. Editors often append a
 * source credit and a block of reference links below a rule; those are not
 * part of the description and are dropped.
 * @param {Object} work
 * @returns {string|null}
 */
export function openLibraryWorkDescription(work) {
  const raw = typeof work?.description === 'string' ? work.description : work?.description?.value;
  if (typeof raw !== 'string') return null;
  // Open Library is publicly editable, so this text is not trusted. Cut it
  // before any pattern runs, and keep every pattern bounded (no `\s*` that
  // can swallow newlines, no unbounded bracket contents): each is linear in
  // the input, whatever somebody plants in a description.
  const text = raw.slice(0, DESCRIPTION_MAX * 3)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ \n/g, '\n')
    .split(/\n ?-{4,}/)[0]                                  // everything below a "----------" rule
    .split(/\n ?\[\d{1,3}\]: /)[0]                          // a trailing "[1]: https://…" reference list
    .replace(/\(?\[[^\]\n]{0,200}\]\[\d{1,3}\]\)?/g, '')        // "([source][1])"
    .replace(/\(?\[([^\]\n]{0,200})\]\([^)\n]{0,500}\)\)?/g, '$1') // "[text](url)" keeps its text
    .replace(/ \n/g, '\n')                                  // a space the removals left behind
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, DESCRIPTION_MAX) : null;
}

/**
 * One row from IGDB's /v4/game_time_to_beats, requested with
 * `fields game_id,hastily,normally,completely`. Each figure is in seconds:
 * `hastily` is the main story, `normally` the story plus extras, `completely`
 * everything. Returned in whole minutes; a missing or zero figure is null.
 * @param {Object} row
 * @returns {{ mainMinutes: number|null, extrasMinutes: number|null, completeMinutes: number|null }}
 */
export function normalizeIgdbTimeToBeat(row) {
  const minutes = (seconds) => (Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds / 60) : null);
  return {
    mainMinutes: minutes(row?.hastily),
    extrasMinutes: minutes(row?.normally),
    completeMinutes: minutes(row?.completely),
  };
}

/**
 * Hours a finished item adds to stats. Pages are an estimate; audiobook length
 * and game hours are as recorded. Returns 0 when there is nothing to count.
 * @param {MediaKind} kind
 * @param {{pageCount?: number|null, lengthMinutes?: number|null, hoursPlayed?: number|null}} facts
 * @returns {number}
 */
export function hoursForItem(kind, facts = {}) {
  if (kind === 'book') return facts.pageCount > 0 ? (facts.pageCount * MINUTES_PER_PAGE) / 60 : 0;
  if (kind === 'audiobook') return facts.lengthMinutes > 0 ? facts.lengthMinutes / 60 : 0;
  if (kind === 'game') return facts.hoursPlayed > 0 ? facts.hoursPlayed : 0;
  return 0;
}
