// The Calendar page (Figma "Web / Calendar" and "Mobile / Calendar"; Stage B).
// Pure rules, shared by web and iPhone: which dates each scope lists, what one
// row says, and the month grid beside the list. The dates themselves come
// from calendar.js (buildCalendarEvents), unchanged.

import { pickKind } from './onboardingPick5.js';

export const CALENDAR_SCOPES = /** @type {const} */ (['upcoming', 'released', 'all']);
/** @typedef {typeof CALENDAR_SCOPES[number]} CalendarScope */

/** How far back "Released" looks. */
export const RELEASED_DAYS = 60;

const DAY_MS = 86400000;
const utc = (dateStr) => Date.parse(`${dateStr}T00:00:00Z`);
const addDays = (dateStr, days) => new Date(utc(dateStr) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * @typedef {object} CalendarRow
 * @property {string} key
 * @property {string} date YYYY-MM-DD
 * @property {'episode' | 'cinema' | 'streaming' | 'reminder'} type
 * @property {number | null} tmdbId null for a TV-guide reminder, which has no title page
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind
 * @property {string} title
 * @property {string | null} posterPath
 * @property {number | null} season
 * @property {number | null} episode
 * @property {number | null} lastEpisode the end of a same-day batch ("Episodes 9 to 15"), else null
 * @property {string} episodeName
 * @property {string} place the network an episode airs on, when known
 */

/**
 * One calendar.js event as a row.
 * @param {any} event
 * @returns {CalendarRow}
 */
export function calendarRow(event) {
  const item = event.item ?? {};
  const mediaType = item.media_type === 'movie' ? 'movie' : 'tv';
  const tmdbId = Number(item.tmdb_id);
  const ep = item.episode ?? null;
  return {
    key: `${event.type}:${mediaType}:${item.tmdb_id ?? item.id}:${event.date}:${ep ? `${ep.season_number}x${ep.episode_number}` : ''}`,
    date: event.date,
    type: event.type,
    tmdbId: Number.isFinite(tmdbId) && tmdbId !== 0 ? tmdbId : null,
    mediaType,
    kind: pickKind({ ...item, media_type: mediaType }),
    title: item.title || item.name || '',
    posterPath: item.poster_path ?? null,
    season: ep ? Number(ep.season_number) : null,
    episode: ep ? Number(ep.episode_number) : null,
    lastEpisode: ep && Number(event.lastEpisode) > Number(ep.episode_number) ? Number(event.lastEpisode) : null,
    episodeName: ep?.name || '',
    place: item.network_name || '',
  };
}

/**
 * Saved movies that came out in the last RELEASED_DAYS days. calendar.js only
 * builds dates from today on, so "Released" reads the watchlist's own dates.
 * A movie whose two dates both passed is listed once, on the later one.
 * @param {any[]} watchlist
 * @param {string} todayStr
 * @returns {CalendarRow[]} newest first
 */
export function releasedRows(watchlist, todayStr) {
  const since = addDays(todayStr, -RELEASED_DAYS);
  const inWindow = (date) => typeof date === 'string' && date < todayStr && date >= since;
  /** @type {CalendarRow[]} */
  const rows = [];
  for (const item of watchlist ?? []) {
    if (!item || item.media_type === 'tv') continue;
    const streaming = inWindow(item.streaming_date) ? item.streaming_date : null;
    const cinema = inWindow(item.release_date) ? item.release_date : null;
    const date = streaming && cinema ? (streaming >= cinema ? streaming : cinema) : streaming ?? cinema;
    if (!date) continue;
    rows.push(calendarRow({ date, type: date === streaming ? 'streaming' : 'cinema', item }));
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/**
 * The days a scope lists. Upcoming runs from today forward; Released from
 * yesterday back; All is both in date order.
 * @param {{ events: any[], watchlist: any[], todayStr: string, scope: CalendarScope }} input
 * @returns {{ ds: string, rows: CalendarRow[] }[]}
 */
export function calendarDays({ events, watchlist, todayStr, scope }) {
  const upcoming = scope === 'released' ? [] : (events ?? []).filter(e => e?.date >= todayStr && e.item).map(calendarRow);
  const released = scope === 'upcoming' ? [] : releasedRows(watchlist, todayStr);
  const rows = scope === 'released' ? released : [...released].reverse().concat(upcoming);
  const days = new Map();
  for (const row of rows) {
    if (!days.has(row.date)) days.set(row.date, { ds: row.date, rows: [] });
    days.get(row.date).rows.push(row);
  }
  return [...days.values()];
}

/**
 * What a row says: the line under its title, and the tag at its end (where it
 * is out, or where it is coming). `now` marks a tag for something already out,
 * which the screen draws in the sage "available" colour.
 * @param {CalendarRow} row
 * @param {string} todayStr
 * @param {{ episode: (s: number, e: number) => string, episodes: (s: number, first: number, last: number) => string, inTheaters: string, streaming: string, reminder: string, on: (place: string) => string, comingTo: (place: string) => string, outNow: string }} copy CALENDAR_STAGE_B
 * @returns {{ sub: string, tag: string, now: boolean }}
 */
export function calendarRowText(row, todayStr, copy) {
  const sub = row.type === 'episode' && row.season != null && row.episode != null
    ? (row.lastEpisode ? copy.episodes(row.season, row.episode, row.lastEpisode) : copy.episode(row.season, row.episode))
    : row.type === 'cinema' ? copy.inTheaters
      : row.type === 'reminder' ? copy.reminder
        : copy.streaming;
  const now = row.date <= todayStr;
  let tag;
  if (row.type === 'cinema') tag = copy.inTheaters;
  else if (row.place) tag = now ? copy.on(row.place) : copy.comingTo(row.place);
  else tag = now ? copy.outNow : copy.streaming;
  return { sub, tag, now };
}

/**
 * "Fri, Dec 4" for a YYYY-MM-DD date, with the year once it is not this one.
 * Parsed as a plain calendar day, so the viewer's time zone cannot move it.
 * @param {string} dateStr
 * @param {string} todayStr
 * @param {string} [locale]
 */
export function calendarDayLabel(dateStr, todayStr, locale = 'en-US') {
  const t = utc(dateStr);
  if (!Number.isFinite(t)) return '';
  const sameYear = dateStr.slice(0, 4) === todayStr.slice(0, 4);
  return new Date(t).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}

/**
 * A month as weeks, Sunday first: each cell is a YYYY-MM-DD date or null.
 * @param {number} year
 * @param {number} month zero-based, as Date takes it
 * @returns {(string | null)[][]}
 */
export function monthWeeks(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  /** @type {(string | null)[]} */
  const cells = Array.from({ length: first.getUTCDay() }, () => null);
  for (let day = 1; day <= count; day += 1) cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** The month after (or before) one, as `{ year, month }`. @param {{ year: number, month: number }} at @param {number} step */
export function shiftMonth(at, step) {
  const d = new Date(Date.UTC(at.year, at.month + step, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/** "December 2026". @param {{ year: number, month: number }} at @param {string} [locale] */
export function monthTitle(at, locale = 'en-US') {
  return new Date(Date.UTC(at.year, at.month, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The first listed day on or after a date, so picking an empty day in the
 * month grid lands on the next one with something on it.
 * @param {{ ds: string }[]} days
 * @param {string} dateStr
 */
export function dayOnOrAfter(days, dateStr) {
  const sorted = [...days].sort((a, b) => a.ds.localeCompare(b.ds));
  return sorted.find(day => day.ds >= dateStr)?.ds ?? null;
}
