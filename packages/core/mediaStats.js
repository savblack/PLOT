/**
 * Time spent, across every kind of thing in a library (stage D/E of the pivot
 * plan: "Stats and Year in Review turn everything into hours"). Pure
 * functions: library rows in, minutes out. No fetching and no clock.
 *
 * What a row counts for, in minutes:
 *   book       pages x MINUTES_PER_PAGE, scaled by the percent read. Always
 *              an estimate, and shown as one.
 *   audiobook  its length once finished, otherwise the minutes listened.
 *   game       the hours the person recorded. A finished game with none
 *              recorded counts IGDB's main-story time instead, as an estimate.
 *   anime      episodes watched x minutes per episode (every episode once
 *              finished). Always an estimate, and shown as one.
 *   manga      no time: chapters have no length. A started or finished manga
 *              still counts as an item, with no minutes.
 * Nothing is counted for a row that is only planned, and a started row with
 * no page count, length or hours to go on is counted as `unknown`, never
 * guessed.
 *
 * Movies and TV are not library rows (they live in history, keyed on
 * tmdb_id); historyStats.js works out their minutes, and combineMinutes puts
 * the two together.
 */
import { hoursForItem } from './mediaCatalog.js';
import { calendarParts } from './historyStats.js';

/** The kinds a library row can be, in the order totals are listed. */
export const LIBRARY_KINDS = Object.freeze(['book', 'audiobook', 'game', 'anime', 'manga']);
/** Every kind a combined total can hold, in display order. */
export const STAT_KINDS = Object.freeze(['movie', 'tv', ...LIBRARY_KINDS]);

/**
 * A library row as loadMediaLibraryStats returns it.
 * @typedef {Object} StatsRow
 * @property {string} status
 * @property {number|string|null} progress_value
 * @property {string|null} progress_unit
 * @property {string|null} finished_at
 * @property {{ kind: string, media_book?: any, media_audiobook?: any, media_game?: any, media_anime?: any }|null} media_items
 *
 * @typedef {{ minutes: number, items: number, unknown: number, estimated: boolean }} KindTotal
 *   `items` is how many rows added time (or, for manga, were read); `unknown` how many were started but
 *   had nothing to count; `estimated` whether any of the minutes are a guess.
 */

// A one-to-one embed comes back as an object; older clients return a list.
const one = (value) => (Array.isArray(value) ? value[0] : value) || {};
const positive = (value) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };

/**
 * The minutes one row adds, and whether that figure is an estimate.
 * @param {StatsRow} row
 * @returns {{ kind: string|null, minutes: number, estimated: boolean }}
 */
export function libraryRowMinutes(row) {
  const kind = row?.media_items?.kind ?? null;
  const none = { kind, minutes: 0, estimated: false };
  if (!LIBRARY_KINDS.includes(kind) || !row.status || row.status === 'planned') return none;
  const finished = row.status === 'finished';
  const progress = positive(row.progress_value);

  if (kind === 'book') {
    const whole = hoursForItem('book', { pageCount: positive(one(row.media_items.media_book).page_count) }) * 60;
    const share = finished ? 1 : (row.progress_unit === 'percent' ? Math.min(progress, 100) / 100 : 0);
    return { kind, minutes: Math.round(whole * share), estimated: whole * share > 0 };
  }
  if (kind === 'audiobook') {
    const length = positive(one(row.media_items.media_audiobook).length_min);
    const listened = row.progress_unit === 'minutes' ? progress : 0;
    // Finished means the whole length; before that, never more than the length.
    const minutes = finished && length ? length : (length ? Math.min(listened, length) : listened);
    return { kind, minutes: Math.round(minutes), estimated: false };
  }
  if (kind === 'anime') {
    const anime = one(row.media_items.media_anime);
    const each = positive(anime.duration_min);
    const total = positive(anime.episodes);
    const watched = finished && total ? total : (row.progress_unit === 'episodes' ? (total ? Math.min(progress, total) : progress) : 0);
    const minutes = Math.round(hoursForItem('anime', { episodes: watched, durationMinutes: each }) * 60);
    return { kind, minutes, estimated: minutes > 0 };
  }
  if (kind === 'manga') return none;
  const played = row.progress_unit === 'hours' ? hoursForItem('game', { hoursPlayed: progress }) * 60 : 0;
  if (played) return { kind, minutes: Math.round(played), estimated: false };
  const mainStory = finished ? positive(one(row.media_items.media_game).time_to_beat_main_min) : 0;
  return { kind, minutes: Math.round(mainStory), estimated: mainStory > 0 };
}

/**
 * Time across a library, by kind.
 *
 * With a `year`, only what was finished in that year counts: an unfinished
 * row has no date to place it by, so it belongs to the all-time figure only.
 * A finished row with no finish date (an import that carried none) is in the
 * all-time figure and in no year.
 *
 * @param {StatsRow[]} rows
 * @param {{ year?: number|null }} [options]
 * @returns {{ byKind: Record<'book'|'audiobook'|'game'|'anime'|'manga', KindTotal>, minutes: number, estimated: boolean }}
 */
export function libraryMinutes(rows, { year = null } = {}) {
  const byKind = Object.fromEntries(LIBRARY_KINDS.map((k) => [k, { minutes: 0, items: 0, unknown: 0, estimated: false }]));
  for (const row of Array.isArray(rows) ? rows : []) {
    if (year != null && (row?.status !== 'finished' || calendarParts(row.finished_at)?.year !== year)) continue;
    const { kind, minutes, estimated } = libraryRowMinutes(row);
    const total = byKind[kind];
    if (!total || !row.status || row.status === 'planned') continue;
    if (minutes > 0) {
      total.minutes += minutes;
      total.items += 1;
      total.estimated = total.estimated || estimated;
    } else if (kind === 'manga') {
      total.items += 1; // no minutes to add, but it was read
    } else {
      total.unknown += 1;
    }
  }
  const totals = Object.values(byKind);
  return {
    byKind,
    minutes: totals.reduce((sum, t) => sum + t.minutes, 0),
    estimated: totals.some((t) => t.estimated),
  };
}

/**
 * One total across movies, TV and the library, for cross-media stats and
 * Year in Review. Screen minutes come from historyStats.js (movieMinutes for
 * films; the caller's episode count for TV) and are passed in, so this stays
 * free of TMDB.
 *
 * @param {{ movieMinutes?: number, tvMinutes?: number, library?: ReturnType<typeof libraryMinutes>|null }} parts
 * @returns {{ parts: Array<{ kind: string, minutes: number, estimated: boolean }>, minutes: number, estimated: boolean }}
 *   `parts` holds only the kinds with time in them, in STAT_KINDS order.
 */
export function combineMinutes({ movieMinutes = 0, tvMinutes = 0, library = null } = {}) {
  const all = {
    movie: { minutes: Math.round(positive(movieMinutes)), estimated: false },
    tv: { minutes: Math.round(positive(tvMinutes)), estimated: false },
    ...Object.fromEntries(LIBRARY_KINDS.map((k) => [k, {
      minutes: library?.byKind?.[k]?.minutes ?? 0, estimated: Boolean(library?.byKind?.[k]?.estimated),
    }])),
  };
  const parts = STAT_KINDS.map((kind) => ({ kind, ...all[kind] })).filter((p) => p.minutes > 0);
  return {
    parts,
    minutes: parts.reduce((sum, p) => sum + p.minutes, 0),
    estimated: parts.some((p) => p.estimated),
  };
}
