// History (Stage B; Figma "Web / History" and "Mobile / History"): what a
// person watched, one card per month, newest first, narrowed by kind. Shared
// by web and iPhone. The rows are the ones useHistory already returns.
//
// A title with no watch date (an import that only knows it was watched, like a
// Letterboxd ratings file) has no month. It is listed in one last card of its
// own, after every month. A date is never made up for it.
import { entryMonthKey, groupEntriesByMonth, monthLabel } from './history.js';
import { calendarParts } from './historyStats.js';
import { PICK_TABS, pickKind } from './onboardingPick5.js';
import { STAR_COUNT, starFillPercent } from './ratings.js';
import { HISTORY_STAGE_B } from './copy/historyStageB.js';

/** The kind chips: All, Movies, TV, Anime. */
export const HISTORY_KINDS = PICK_TABS;
/** @typedef {typeof PICK_TABS[number]} HistoryKind */

/** How many months the page opens with, and how many "Show earlier months" adds. */
export const HISTORY_MONTHS_STEP = 6;

/** The key of the card for titles with no watch date. Never a month's key ("2026-12"). */
export const HISTORY_UNDATED_KEY = 'undated';

/**
 * @typedef {object} HistoryRow
 * @property {string} key the history row's id
 * @property {number} tmdbId from the stored row, never guessed
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind anime is a label; the title is still a movie or a show
 * @property {string} title
 * @property {string | null} posterPath
 * @property {string} day "Dec 2", or empty when the watch date is not known
 * @property {number} rating stored 1-10, or 0 for none
 * @property {boolean} dnf marked "didn't finish"
 * @property {any} entry the stored row, for artwork a person chose
 */

/**
 * @typedef {object} HistoryMonth
 * @property {string} key "2026-12", or HISTORY_UNDATED_KEY for the card of titles with no watch date
 * @property {string} label "December 2026", or "No watch date"
 * @property {number} finished rows in the month that were not left unfinished
 * @property {HistoryRow[]} rows
 */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "Dec 2" from a watched date, read off the string so it never slips a day
 * in a western timezone. The month heading above the row carries the year.
 * @param {string | null | undefined} dateStr "YYYY-MM-DD"
 */
export function watchedDay(dateStr) {
  const parts = calendarParts(dateStr);
  return parts ? `${MONTHS_SHORT[parts.month]} ${parts.day}` : '';
}

/** @param {any} entry a history row @returns {HistoryRow | null} */
export function historyRow(entry) {
  const tmdbId = Number(entry?.tmdb_id);
  if (!Number.isFinite(tmdbId) || tmdbId === 0) return null;
  const mediaType = entry.media_type === 'tv' ? 'tv' : 'movie';
  return {
    key: String(entry.id ?? `${mediaType}:${tmdbId}:${entry.watched_at}`),
    tmdbId,
    mediaType,
    kind: pickKind({ ...entry, media_type: mediaType }),
    title: entry.title || entry.name || '',
    posterPath: entry.poster_path ?? null,
    day: watchedDay(entry.watched_at),
    rating: entry.rating > 0 ? Number(entry.rating) : 0,
    dnf: !!entry.dnf,
    entry,
  };
}

/**
 * The page's months for one kind chip. Months with nothing of that kind are
 * left out, so a chip never shows an empty card. Titles with no watch date
 * come last, in one card of their own, in the order they arrived.
 * @param {any[]} entries newest first, as useHistory returns them
 * @param {HistoryKind} [kind]
 * @returns {HistoryMonth[]}
 */
export function historyMonths(entries, kind = 'all') {
  const all = entries ?? [];
  const card = (key, label, list) => {
    const rows = list.map(historyRow).filter(row => row && (kind === 'all' || row.kind === kind));
    return { key, label, finished: rows.filter(row => !row.dnf).length, rows: /** @type {HistoryRow[]} */ (rows) };
  };
  return [
    ...groupEntriesByMonth(all).map(group => card(group.key, monthLabel(group.year, group.month), group.entries)),
    card(HISTORY_UNDATED_KEY, HISTORY_STAGE_B.undated, all.filter(entry => entryMonthKey(entry) == null)),
  ].filter(month => month.rows.length > 0);
}

/**
 * How full each of the five stars is (0, 50 or 100), from a stored rating.
 * @param {number} rating stored 1-10, or 0
 * @returns {number[]}
 */
export function historyStarFills(rating) {
  return Array.from({ length: STAR_COUNT }, (_, i) => starFillPercent(rating, i + 1));
}
