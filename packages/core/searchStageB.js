// The Search page (Figma "Web / Search" and "Mobile / Search"; Stage B). Pure
// rules, shared by web and iPhone: what one result row says, which kind it
// counts under, and where a save stands. Fetching and merging stay in
// useUnifiedSearch.js; this only shapes what it returns for the page.

import { PICK_TABS, pickKind } from './onboardingPick5.js';
import { MEDIA_CATALOG_ENABLED } from './features.js';

/** The kind chips while a Search shows only what TMDB has: All, Movies, TV, Anime. */
export const SEARCH_KINDS = PICK_TABS;
/**
 * The kind chips once Search names books and games too: All, Movies, TV,
 * Anime, Books, Games. Books holds audiobooks, and Anime holds the anime and
 * manga catalogue as well as anime from TMDB (Savannah, 23 Dec 2026: one
 * Anime filter for both), the way the Library's chips group them
 * (libraryStageB.js). Only Movies and TV chips while the catalog is off.
 */
export const SEARCH_MEDIA_KINDS = /** @type {const} */ ([...PICK_TABS, ...(MEDIA_CATALOG_ENABLED ? /** @type {const} */ (['book', 'game']) : [])]);
/** @typedef {typeof PICK_TABS[number] | 'book' | 'game'} SearchKindFilter */

/** The chip a catalog result (catalog-search's `kind`) counts under. */
const CHIP_OF_CATALOG = { book: 'book', audiobook: 'book', game: 'game', anime: 'anime', manga: 'anime' };

/**
 * The chip a row counts under: a title's own kind, or a book, game or anime
 * from the catalog by what it is. Null for a person, a friend or a franchise,
 * which only All shows.
 * @param {SearchRow} row
 * @returns {Exclude<SearchKindFilter, 'all'> | null}
 */
export function searchRowChip(row) {
  if (row?.kind) return row.kind;
  if (row?.type === 'catalog') return CHIP_OF_CATALOG[row.item?.kind] ?? null;
  return null;
}

/**
 * The chip named in an address (`/search?kind=book`), so a tip or a link can
 * open Search on Books. Anything else is All.
 * @param {string | null | undefined} value
 * @returns {SearchKindFilter}
 */
export function searchKindFromParam(value) {
  return SEARCH_MEDIA_KINDS.includes(/** @type {any} */ (value)) ? /** @type {SearchKindFilter} */ (value) : 'all';
}

/**
 * Whether a chip has a "Trending now" list from TMDB. Books and Games do not:
 * they are found by searching.
 * @param {SearchKindFilter} kind
 */
export function searchKindHasTrending(kind) {
  return kind !== 'book' && kind !== 'game';
}
/** @typedef {'want' | 'watching' | 'watched' | null} SearchStatus */

/**
 * @typedef {object} SearchRow
 * @property {string} key
 * @property {'title' | 'collection' | 'person' | 'friend' | 'catalog'} type
 * @property {'movie' | 'tv' | 'anime' | null} kind Only a title has one.
 * @property {any} item A title is `{ id, media_type, title, poster_path, ... }`; anything else is the raw record.
 * @property {string} year
 * @property {SearchStatus} status
 */

/**
 * Where the viewer stands with a title. Watched wins over watching, which
 * wins over saved: the row shows the furthest they have got.
 * @param {{ saved?: boolean, watching?: boolean, watched?: boolean }} flags
 * @returns {SearchStatus}
 */
export function searchStatus({ saved = false, watching = false, watched = false }) {
  if (watched) return 'watched';
  if (watching) return 'watching';
  return saved ? 'want' : null;
}

const LIBRARY_STATUS = { watching: 'watching', saved: 'want', watched: 'watched' };

/**
 * The rows the page lists, from useUnifiedSearch's items. A title of the
 * viewer's own ("library") and the same title from TMDB are one kind of row.
 *
 * @param {import('./search.js').UnifiedSearchItem[]} items
 * @param {{ isSaved: (id: number) => boolean, isWatching: (id: number) => boolean, isWatched: (id: number, mediaType: string) => boolean }} lists
 * @returns {SearchRow[]}
 */
export function searchRows(items, { isSaved, isWatching, isWatched }) {
  return (items ?? []).map(({ kind, key, data }) => {
    if (kind === 'title' || kind === 'library') {
      const id = Number(kind === 'library' ? data.tmdb_id : data.id);
      const mediaType = data.media_type === 'tv' ? 'tv' : 'movie';
      const item = { ...data, id, media_type: mediaType, title: data.title || data.name || '' };
      const live = searchStatus({ saved: isSaved(id), watching: isWatching(id), watched: isWatched(id, mediaType) });
      return {
        key,
        type: /** @type {const} */ ('title'),
        kind: pickKind(item),
        item,
        year: String(data.release_date || data.first_air_date || '').slice(0, 4),
        // The lists are the truth; the tag a library row arrived with covers
        // the moment before they have loaded.
        status: live ?? (kind === 'library' ? LIBRARY_STATUS[data.status] ?? null : null),
      };
    }
    return { key, type: kind, kind: null, item: data, year: '', status: null };
  });
}

/** The chips only the catalog fills: nothing else finds a book or a game. */
const CATALOG_ONLY_CHIPS = /** @type {const} */ (['book', 'game']);

/**
 * How many rows each chip would show. All counts everything.
 *
 * With `catalogLoading` (useUnifiedSearch's, while books and games are still
 * on their way) Books and Games are null, not 0: the chip shows no number
 * rather than a 0 that is about to change. Anime is still counted, since TMDB
 * finds anime too.
 * @param {SearchRow[]} rows
 * @param {{ catalogLoading?: boolean }} [options]
 * @returns {Record<SearchKindFilter, number | null>}
 */
export function countSearchKinds(rows, { catalogLoading = false } = {}) {
  /** @type {Record<SearchKindFilter, number | null>} */
  const counts = { all: rows.length, movie: 0, tv: 0, anime: 0, book: 0, game: 0 };
  for (const row of rows) {
    const chip = searchRowChip(row);
    if (chip) counts[chip] += 1;
  }
  if (catalogLoading) for (const chip of CATALOG_ONLY_CHIPS) counts[chip] = null;
  return counts;
}

/**
 * @param {SearchRow[]} rows
 * @param {SearchKindFilter} filter
 */
export function filterSearchRows(rows, filter) {
  return filter === 'all' ? rows : rows.filter(row => searchRowChip(row) === filter);
}

/**
 * "2017 · Mystery, Drama": the line under a title, from what the search
 * result already carries (no extra request per row).
 * @param {SearchRow} row
 * @param {string[]} [genres] names, most relevant first
 */
export function searchRowMeta(row, genres = []) {
  return [row.year, genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
}
