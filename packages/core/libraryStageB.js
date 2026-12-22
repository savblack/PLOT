// The Library page (Figma "Web / Library" and "Mobile / Library"; Stage B).
// Pure rules, shared by web and iPhone: which titles sit on each shelf, and
// how the kind chips, the search box, the filters and the sort apply.
// The lists themselves come from the existing hooks (useWatchlist,
// useWatching, useHistory, useCustomLists), unchanged.

import { PICK_TABS, pickKind } from './onboardingPick5.js';
import { ratingToStars } from './ratings.js';

export const LIBRARY_KINDS = PICK_TABS;
export const LIBRARY_TABS_B = /** @type {const} */ (['want', 'watching', 'watched', 'lists']);
export const LIBRARY_SORTS = /** @type {const} */ (['recent', 'title', 'year', 'rating']);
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
 * @property {number} stars the person's own rating in stars (0.5 to 5), 0 when not rated
 * @property {number[]} genreIds TMDB genre ids saved with the title; empty when none were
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
    stars: ratingToStars(row.rating),
    genreIds: Array.isArray(row.genre_ids) ? row.genre_ids.map(Number).filter(Number.isFinite) : [],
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
 * "The"; Release year is newest first with undated titles last; Your rating
 * is highest first, with unrated titles last in the order they were added.
 * @param {LibraryItem[]} items
 * @param {LibrarySort} sort
 */
export function sortLibrary(items, sort) {
  const list = [...items];
  const byTitle = (a, b) => a.title.replace(/^the\s+/i, '').localeCompare(b.title.replace(/^the\s+/i, ''), 'en', { sensitivity: 'base' });
  if (sort === 'title') return list.sort(byTitle);
  if (sort === 'year') return list.sort((a, b) => (b.year || '0').localeCompare(a.year || '0') || byTitle(a, b));
  if (sort === 'rating') return list.sort((a, b) => b.stars - a.stars || b.at.localeCompare(a.at));
  return list.sort((a, b) => b.at.localeCompare(a.at));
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

/* ── The one-page Library (Figma "Proposal / Library + Profile · Option 1") ──
   Every shelf is a row of covers on one page, so the kind chips, the search
   box and the Sort and filter panel apply to all of them at once. */

export const LIBRARY_DECADES = /** @type {const} */ (['2020s', '2010s', '2000s', 'earlier']);
export const LIBRARY_RATINGS = /** @type {const} */ (['4up', '5', 'unrated']);
/** @typedef {typeof LIBRARY_DECADES[number] | 'any'} LibraryDecade */
/** @typedef {typeof LIBRARY_RATINGS[number] | 'any'} LibraryRating */
/**
 * @typedef {object} LibraryFilters
 * @property {LibraryDecade} decade
 * @property {LibraryRating} rating
 * @property {number | 'any'} genre a TMDB genre id
 * @property {boolean} services only what is streaming on the person's own services
 */

/** Nothing filtered. @type {LibraryFilters} */
export const NO_LIBRARY_FILTERS = Object.freeze({ decade: 'any', rating: 'any', genre: 'any', services: false });

/** How many filters are on: the number on the Sort and filter button. @param {LibraryFilters} filters */
export function libraryFilterCount(filters) {
  return (filters?.decade && filters.decade !== 'any' ? 1 : 0)
    + (filters?.rating && filters.rating !== 'any' ? 1 : 0)
    + (filters?.genre != null && filters.genre !== 'any' ? 1 : 0)
    + (filters?.services ? 1 : 0);
}

/**
 * Are these the same filters? The panel closing with them as it opened is not
 * a change (and not an event).
 * @param {LibraryFilters} a @param {LibraryFilters} b
 */
export function sameLibraryFilters(a, b) {
  return a.decade === b.decade && a.rating === b.rating && a.genre === b.genre && !!a.services === !!b.services;
}

/**
 * The genres the Genre filter offers: only ones a title on these shelves
 * carries (for the kind that is picked), A to Z, so no choice empties the page.
 * @template {{ id: number, name: string }} G
 * @param {ReturnType<typeof libraryShelves>} shelves
 * @param {LibraryKind} kind
 * @param {G[]} genres TMDB's genre list
 * @returns {G[]}
 */
export function libraryGenres(shelves, kind, genres) {
  const present = new Set();
  for (const shelf of [shelves.want, shelves.watching, shelves.watched]) {
    for (const item of filterLibrary(shelf, kind)) for (const id of item.genreIds) present.add(id);
  }
  const seen = new Set();
  return (genres || [])
    .filter(g => present.has(g.id) && !seen.has(g.id) && seen.add(g.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

const inDecade = (year, decade) => {
  if (decade === 'any') return true;
  const n = Number(year);
  if (!n) return false;
  if (decade === 'earlier') return n < 2000;
  const start = Number(decade.slice(0, 4));
  return n >= start && n < start + 10;
};

const hasRating = (stars, rating) => {
  if (rating === '4up') return stars >= 4;
  if (rating === '5') return stars >= 5;
  if (rating === 'unrated') return stars === 0;
  return true;
};

/**
 * One shelf after the kind chip, the search box and the filters, all but
 * "only on my services" (libraryPage applies that: it needs a live lookup).
 * The search matches any part of the title, ignoring case. An undated title
 * fails every decade, and a title saved without genres fails every genre.
 * @param {LibraryItem[]} items
 * @param {{ kind?: LibraryKind, query?: string, filters?: LibraryFilters }} [options]
 */
export function refineLibrary(items, { kind = 'all', query = '', filters = NO_LIBRARY_FILTERS } = {}) {
  const needle = query.trim().toLowerCase();
  return filterLibrary(items, kind).filter(item => (
    (!needle || item.title.toLowerCase().includes(needle))
    && inDecade(item.year, filters.decade)
    && hasRating(item.stars, filters.rating)
    && (filters.genre == null || filters.genre === 'any' || item.genreIds.includes(filters.genre))
  ));
}

/**
 * The three shelves of the one-page Library, refined and sorted. A rating
 * belongs to something finished, so while a rating filter is on only Watched
 * has titles: nothing saved or in progress has been rated yet. "Only on my
 * services" is the other way round: it is about what to watch next, so
 * Watched is empty, and Want and Watching keep the titles in `available`
 * (useLibraryAvailability). A title not looked up yet is left out.
 * @param {ReturnType<typeof libraryShelves>} shelves
 * @param {{ kind?: LibraryKind, query?: string, filters?: LibraryFilters, sort?: LibrarySort, available?: Set<string> }} [options]
 * @returns {{ want: LibraryItem[], watching: LibraryItem[], watched: LibraryItem[], total: number }}
 */
export function libraryPage(shelves, { kind = 'all', query = '', filters = NO_LIBRARY_FILTERS, sort = 'recent', available = new Set() } = {}) {
  const rated = filters.rating !== 'any';
  const mine = !!filters.services;
  const shelf = (items) => {
    const refined = sortLibrary(refineLibrary(items, { kind, query, filters }), sort);
    return mine ? refined.filter(item => available.has(item.key)) : refined;
  };
  const want = rated ? [] : shelf(shelves.want);
  const watching = rated ? [] : shelf(shelves.watching);
  const watched = mine ? [] : shelf(shelves.watched);
  return { want, watching, watched, total: want.length + watching.length + watched.length };
}

/**
 * The page as it is drawn under the "Pick up where you left off" card. With
 * one show in progress, and that show on the card, the In progress shelf would
 * only show it a second time, so the shelf is left empty (the page draws no
 * empty shelf). The total still counts it. Any other page is returned as is.
 * @param {ReturnType<typeof libraryPage>} page
 * @param {{ tmdbId: number } | null | undefined} pickUp The show on the card, or nothing when there is no card.
 * @returns {ReturnType<typeof libraryPage>}
 */
export function libraryPageUnderPickUp(page, pickUp) {
  const [only, ...others] = page.watching;
  if (!pickUp || !only || others.length > 0) return page;
  return only.mediaType === 'tv' && only.tmdbId === pickUp.tmdbId ? { ...page, watching: [] } : page;
}

/**
 * The titles "only on my services" has to look up, in the order the page
 * shows them: Watching, then Want, after every other filter. Empty while the
 * switch is off or a rating filter leaves those shelves empty anyway.
 * @param {ReturnType<typeof libraryShelves>} shelves
 * @param {{ kind?: LibraryKind, query?: string, filters?: LibraryFilters, sort?: LibrarySort }} [options]
 * @returns {LibraryItem[]}
 */
export function libraryServiceCandidates(shelves, { kind = 'all', query = '', filters = NO_LIBRARY_FILTERS, sort = 'recent' } = {}) {
  if (!filters.services || filters.rating !== 'any') return [];
  const shelf = (items) => sortLibrary(refineLibrary(items, { kind, query, filters }), sort);
  return [...shelf(shelves.watching), ...shelf(shelves.want)];
}

/**
 * What LIBRARY_FILTERS_APPLIED carries, or null when no filter is on (closing
 * the panel untouched is not an event).
 * @param {{ filters: LibraryFilters, sort: LibrarySort, kind: LibraryKind, matches: number | null }} input
 *   `matches` is null while "only on my services" is still looking titles up: the count is not settled.
 */
export function libraryFiltersAppliedProps({ filters, sort, kind, matches }) {
  if (libraryFilterCount(filters) === 0) return null;
  return {
    decade: filters.decade,
    rating: filters.rating,
    genre: filters.genre ?? 'any',
    services: !!filters.services,
    sort, kind, matches,
  };
}
