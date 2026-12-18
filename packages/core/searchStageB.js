// The Search page (Figma "Web / Search" and "Mobile / Search"; Stage B). Pure
// rules, shared by web and iPhone: what one result row says, which kind it
// counts under, and where a save stands. Fetching and merging stay in
// useUnifiedSearch.js; this only shapes what it returns for the page.

import { PICK_TABS, pickKind } from './onboardingPick5.js';

/** The kind chips: All, Movies, TV, Anime (the kinds Stage B has). */
export const SEARCH_KINDS = PICK_TABS;
/** @typedef {typeof PICK_TABS[number]} SearchKindFilter */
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

/**
 * How many rows each chip would show. All counts everything.
 * @param {SearchRow[]} rows
 * @returns {Record<SearchKindFilter, number>}
 */
export function countSearchKinds(rows) {
  const counts = { all: rows.length, movie: 0, tv: 0, anime: 0 };
  for (const row of rows) if (row.kind) counts[row.kind] += 1;
  return counts;
}

/**
 * @param {SearchRow[]} rows
 * @param {SearchKindFilter} filter
 */
export function filterSearchRows(rows, filter) {
  return filter === 'all' ? rows : rows.filter(row => row.kind === filter);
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
