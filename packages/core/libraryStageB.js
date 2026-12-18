// The Library page (Figma "Web / Library" and "Mobile / Library"; Stage B).
// Pure rules, shared by web and iPhone: which titles sit under each tab, how
// the kind chips and the sort apply, and the counts beside the tab names.
// The lists themselves come from the existing hooks (useWatchlist,
// useWatching, useHistory, useCustomLists), unchanged.

import { PICK_TABS, pickKind } from './onboardingPick5.js';

export const LIBRARY_KINDS = PICK_TABS;
export const LIBRARY_TABS_B = /** @type {const} */ (['want', 'watching', 'watched', 'lists']);
export const LIBRARY_SORTS = /** @type {const} */ (['recent', 'title', 'year']);
export const LIBRARY_VIEWS = /** @type {const} */ (['grid', 'list']);
/** @typedef {typeof LIBRARY_TABS_B[number]} LibraryTab */
/** @typedef {typeof LIBRARY_SORTS[number]} LibrarySort */
/** @typedef {typeof LIBRARY_VIEWS[number]} LibraryViewMode */
/** @typedef {typeof PICK_TABS[number]} LibraryKind */

/**
 * @typedef {object} LibraryItem
 * @property {string} key
 * @property {number} tmdbId
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind
 * @property {string} title
 * @property {string | null} posterPath
 * @property {string} year
 * @property {string} at when it was saved, started or watched (ISO), newest sorts first
 */

/** @param {any} row @param {'movie' | 'tv'} [fallbackType] @returns {LibraryItem | null} */
export function libraryItem(row, fallbackType = 'movie') {
  const tmdbId = Number(row?.tmdb_id);
  if (!Number.isFinite(tmdbId) || tmdbId === 0) return null;
  const mediaType = row.media_type === 'tv' || row.media_type === 'movie' ? row.media_type : fallbackType;
  return {
    key: `${mediaType}:${tmdbId}`,
    tmdbId,
    mediaType,
    kind: pickKind({ ...row, media_type: mediaType }),
    title: row.title || row.name || '',
    posterPath: row.poster_path ?? null,
    year: String(row.release_date || row.first_air_date || '').slice(0, 4),
    at: String(row.watched_at || row.updated_at || row.created_at || ''),
  };
}

const unique = (items) => {
  const seen = new Set();
  return items.filter(item => item && !seen.has(item.key) && seen.add(item.key));
};

/**
 * The three shelves. A show being watched is under Watching only, not also
 * under Want to watch; a title watched more than once is listed once.
 * @param {{ watchlist?: any[], watching?: any[], history?: any[] }} input
 * @returns {{ want: LibraryItem[], watching: LibraryItem[], watched: LibraryItem[] }}
 */
export function libraryShelves({ watchlist = [], watching = [], history = [] }) {
  const inProgress = unique(watching.map(row => libraryItem(row, 'tv')));
  const started = new Set(inProgress.map(item => item.key));
  return {
    want: unique(watchlist.map(row => libraryItem(row))).filter(item => !started.has(item.key)),
    watching: inProgress,
    watched: unique(history.map(row => libraryItem(row))),
  };
}

/** @param {LibraryItem[]} items @param {LibraryKind} kind */
export function filterLibrary(items, kind) {
  return kind === 'all' ? items : items.filter(item => item.kind === kind);
}

/**
 * Recently added keeps newest first; Title is A to Z ignoring a leading
 * "The"; Release year is newest first with undated titles last.
 * @param {LibraryItem[]} items
 * @param {LibrarySort} sort
 */
export function sortLibrary(items, sort) {
  const list = [...items];
  const byTitle = (a, b) => a.title.replace(/^the\s+/i, '').localeCompare(b.title.replace(/^the\s+/i, ''), 'en', { sensitivity: 'base' });
  if (sort === 'title') return list.sort(byTitle);
  if (sort === 'year') return list.sort((a, b) => (b.year || '0').localeCompare(a.year || '0') || byTitle(a, b));
  return list.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The number beside each tab, for the kind that is picked. Lists are not
 * filtered by kind: a list can hold any.
 * @param {ReturnType<typeof libraryShelves>} shelves
 * @param {number} listCount
 * @param {LibraryKind} kind
 * @returns {Record<LibraryTab, number>}
 */
export function libraryCounts(shelves, listCount, kind) {
  return {
    want: filterLibrary(shelves.want, kind).length,
    watching: filterLibrary(shelves.watching, kind).length,
    watched: filterLibrary(shelves.watched, kind).length,
    lists: listCount,
  };
}

/** A custom list as a card: its name, how many titles, and up to three covers. @param {any} list */
export function libraryListCard(list) {
  const items = Array.isArray(list?.items) ? list.items : [];
  return {
    id: String(list.id),
    name: list.name || '',
    count: items.length,
    covers: items.map(item => item?.poster_path).filter(Boolean).slice(0, 3),
  };
}

/** Where this device keeps the Grid / List choice and the sort. @param {string} userId */
export const libraryPrefsKey = (userId) => `plot.libraryStageB.${userId}`;

/** @param {string | null | undefined} raw @returns {{ view: LibraryViewMode, sort: LibrarySort }} */
export function parseLibraryPrefs(raw) {
  let value;
  try { value = raw ? JSON.parse(raw) : null; } catch { value = null; }
  return {
    view: LIBRARY_VIEWS.includes(value?.view) ? value.view : 'grid',
    sort: LIBRARY_SORTS.includes(value?.sort) ? value.sort : 'recent',
  };
}
