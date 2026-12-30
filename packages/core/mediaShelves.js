/**
 * The shelves a library screen is built from (stage D/E of the pivot plan):
 * what to carry on with, what is coming out, and how much of each kind there
 * is. Pure functions over the rows loadMediaLibrary returns (mediaLibrary.js),
 * each with its catalog item under `media_items`. No fetching, and the clock
 * is passed in.
 *
 * Movies and TV are not library rows; their shelves (Watching, the calendar)
 * are built from their own tables as today.
 */
import { MEDIA_STATUSES, statusLabel, coverThumbUrl } from './mediaCatalog.js';
import { CATALOG_SEARCH } from './copy/searchPalette.js';

const KINDS = ['book', 'audiobook', 'game', 'anime', 'manga'];

/** @typedef {import('./mediaLibrary.js').LibraryRow} LibraryRow */

const kindOf = (row) => row?.media_items?.kind ?? null;

/**
 * How many rows there are of each kind, and in each status within it. Every
 * kind and status is present, at zero if empty, so a screen can draw its
 * chips without checking.
 * @param {LibraryRow[]} rows
 * @returns {Record<'book'|'audiobook'|'game'|'anime'|'manga', { total: number } & Record<string, number>>}
 */
export function libraryCounts(rows) {
  const counts = Object.fromEntries(KINDS.map((kind) => [
    kind, { total: 0, ...Object.fromEntries(MEDIA_STATUSES.map((s) => [s, 0])) },
  ]));
  for (const row of Array.isArray(rows) ? rows : []) {
    const bucket = counts[kindOf(row)];
    if (!bucket || !MEDIA_STATUSES.includes(row.status)) continue;
    bucket.total += 1;
    bucket[row.status] += 1;
  }
  return counts;
}

/**
 * Rows of the given kinds and statuses, in the order they arrived. An empty
 * or missing list means "any".
 * @param {LibraryRow[]} rows
 * @param {{ kinds?: string[], statuses?: string[] }} [filter]
 * @returns {LibraryRow[]}
 */
export function filterLibrary(rows, { kinds = [], statuses = [] } = {}) {
  return (Array.isArray(rows) ? rows : []).filter((row) => row
    && (!kinds.length || kinds.includes(kindOf(row)))
    && (!statuses.length || statuses.includes(row.status)));
}

/**
 * The "continue" shelf: what is under way, in the order given (loadMediaLibrary
 * returns most recently touched first). Each entry carries `percent` when it
 * can be known: a book stores it directly; an audiobook's minutes or a game's
 * hours or an anime's episodes become a percent only when the item's length (or
 * main-story time, or episode count) is on the row's catalog item. A manga's
 * chapters never do: AniList often has no chapter total for a running series. Null means "in progress, amount unknown", not 0.
 * @param {LibraryRow[]} rows
 * @param {{ limit?: number }} [options]
 * @returns {Array<{ row: LibraryRow, percent: number|null }>}
 */
export function continueShelf(rows, { limit = 20 } = {}) {
  return filterLibrary(rows, { statuses: ['in_progress'] })
    .filter((row) => KINDS.includes(kindOf(row)))
    .slice(0, limit)
    .map((row) => ({ row, percent: progressPercent(row) }));
}

const one = (value) => (Array.isArray(value) ? value[0] : value) || {};
const positive = (value) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };

/**
 * How far through a row is, 0 to 100, or null when it cannot be known.
 * @param {LibraryRow} row
 * @returns {number|null}
 */
export function progressPercent(row) {
  if (row?.progress_value == null) return null;
  const value = Number(row.progress_value);
  if (!Number.isFinite(value) || value < 0) return null;
  const clamp = (n) => Math.round(Math.min(100, Math.max(0, n)));
  if (row.progress_unit === 'percent') return clamp(value);
  const item = row.media_items || {};
  const whole = row.progress_unit === 'minutes' ? positive(one(item.media_audiobook).length_min)
    : row.progress_unit === 'hours' ? positive(one(item.media_game).time_to_beat_main_min) / 60
      : row.progress_unit === 'episodes' ? positive(one(item.media_anime).episodes)
        : 0;
  return whole ? clamp((value / whole) * 100) : null;
}

/**
 * What a library poster needs, the same for every kind. Every media is drawn
 * as one upright 2:3 poster with its cover filling the frame (Savannah,
 * 6 Dec 2026; docs/design/shared-design-system.md, "One poster for every
 * media"), so the shape says nothing about what the item is: the line under
 * the title does. `meta` is that line, "Audiobook · Listening"; `percent` is
 * for the bar on the cover and is only set while the item is under way.
 * @param {LibraryRow} row
 * @returns {{ id: string, kind: string|null, title: string, coverUrl: string|null, meta: string, percent: number|null }}
 */
export function libraryCard(row) {
  const item = row?.media_items || {};
  const kind = kindOf(row);
  return {
    id: row?.id,
    kind,
    title: typeof item.title === 'string' ? item.title : '',
    coverUrl: typeof item.cover_url === 'string' && item.cover_url ? item.cover_url : null,
    meta: [CATALOG_SEARCH.kind[kind], statusLabel(kind, row?.status)].filter(Boolean).join(' · '),
    percent: row?.status === 'in_progress' ? progressPercent(row) : null,
  };
}

/**
 * What a search row needs for a book, audiobook, game, anime or manga, the same on web and
 * iPhone: the line under the title ("1965 · Frank Herbert"), the label at the
 * end of the row ("Book"), where a movie's says "Movie", and a cover sized for
 * the row.
 * @param {import('./mediaLibrary.js').CatalogResult} item
 * @returns {{ id: string|null, kind: string, title: string, coverUrl: string|null, meta: string, kindLabel: string }}
 */
export function catalogResultCard(item) {
  return {
    id: item?.id ?? null,
    kind: item?.kind,
    title: typeof item?.title === 'string' ? item.title : '',
    // A small file for a small row (coverThumbUrl).
    coverUrl: coverThumbUrl(item?.coverUrl),
    meta: [item?.year, item?.creators?.[0]?.name].filter(Boolean).join(' · '),
    kindLabel: CATALOG_SEARCH.kind[item?.kind] ?? '',
  };
}

/**
 * The day an item comes out, when the catalog knows the day. Open Library
 * gives only a first-published year, which the catalog stores as 1 January
 * of that year; that is not a release day and is never treated as one.
 * @param {{ source?: string, release_date?: string|null }} item A media_items row.
 * @returns {string|null} YYYY-MM-DD
 */
export function releaseDay(item) {
  const day = typeof item?.release_date === 'string' ? item.release_date.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  // Hardcover does the same for a book it only knows the year of ("2021-01-01"
  // for one released that May, seen live 30 Dec 2026).
  if ((item.source === 'openlibrary' || item.source === 'hardcover') && day.endsWith('-01-01')) return null;
  return day;
}

/**
 * The "upcoming" shelf: saved items that are not out yet, soonest first.
 * Anything already finished or dropped is left out. `today` is the person's
 * own calendar day, so an item out today is "out", not "upcoming".
 * @param {LibraryRow[]} rows
 * @param {string} today YYYY-MM-DD in the person's timezone.
 * @param {{ limit?: number }} [options]
 * @returns {Array<{ row: LibraryRow, day: string }>}
 */
export function upcomingShelf(rows, today, { limit = 20 } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(today ?? ''))) return [];
  return filterLibrary(rows, { statuses: ['planned', 'in_progress', 'paused'] })
    .map((row) => ({ row, day: releaseDay(row.media_items) }))
    .filter((entry) => entry.day && entry.day > today)
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .slice(0, limit);
}
