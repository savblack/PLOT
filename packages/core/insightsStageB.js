// Insights (Stage B; Figma "Web / Insights" and "Mobile / Insights"): the
// page's figures, shaped from the numbers the live Insights page already
// works out (insights.js, historyStats.js). Shared by web and iPhone. Nothing
// here reads the network: it is handed history rows and TMDB details.
import {
  averageStars, favouriteWeekday, formatDuration, genreCounts, movieMinutes, streaks,
} from './historyStats.js';
import {
  FREE_PERIODS, INSIGHT_PERIODS, TYPE_MIN_TITLES, hotTakes, latelyShifts, periodEntries, samePeriodLastYear,
  watchingType, weekdayCounts, yearOverYear,
} from './insights.js';
import { pickKind } from './onboardingPick5.js';
import { ratingToStars } from './ratings.js';

/** The kinds the bars count, in the order a tie keeps. */
export const INSIGHT_KINDS = /** @type {const} */ (['tv', 'movie', 'anime']);
/** How many genres "Your taste" names. */
export const INSIGHT_TASTE_GENRES = 6;

/**
 * @typedef {{ id: string, count: number, share: number }} InsightBar  share is 0-1 of the longest bar
 * @typedef {{ id: 'watched' | 'movies' | 'night' | 'streak' | 'stars', value: number | string | null, delta: number | null }} InsightTile
 * @typedef {{ key: string, tmdbId: number, mediaType: 'movie' | 'tv', title: string, you: number, crowd: number }} InsightTake
 */

/** @param {Array<{ id: string, count: number }>} counts @returns {InsightBar[]} */
function bars(counts) {
  const max = Math.max(0, ...counts.map(c => c.count));
  return counts.map(c => ({ ...c, share: max ? c.count / max : 0 }));
}

/**
 * Titles per kind, most first. Counts titles, not hours: a TV row is one
 * title, and Plot does not guess how long a whole series ran.
 * @param {any[]} rows @returns {InsightBar[]}
 */
export function insightKindBars(rows) {
  const counts = new Map(INSIGHT_KINDS.map(kind => [kind, 0]));
  for (const row of rows) counts.set(pickKind(row), (counts.get(pickKind(row)) ?? 0) + 1);
  return bars(INSIGHT_KINDS.map(id => ({ id, count: counts.get(id) ?? 0 })).sort((a, b) => b.count - a.count));
}

/**
 * Titles per weekday, Sunday first.
 * @param {any[]} rows @returns {InsightBar[]}
 */
export function insightWeekdayBars(rows) {
  return bars(weekdayCounts(rows).map((count, weekday) => ({ id: String(weekday), count })));
}

/**
 * The genres watched most, by name. Genres TMDB's list does not name are skipped.
 * @param {any[]} rows @param {(id: number) => string | null} genreName
 * @param {number} [limit]
 * @returns {Array<{ id: number, name: string }>}
 */
export function insightTasteGenres(rows, genreName, limit = INSIGHT_TASTE_GENRES) {
  return genreCounts(rows)
    .map(g => ({ id: g.id, name: genreName(g.id) }))
    .filter(g => g.name)
    .slice(0, limit);
}

/**
 * How many titles in ten were finished, or null with too few to say.
 * @param {any[]} rows @param {number} [min]
 * @returns {number | null}
 */
export function insightFinishRate(rows, min = TYPE_MIN_TITLES) {
  if (rows.length < min) return null;
  return Math.round((rows.filter(row => !row.dnf).length / rows.length) * 10);
}

/**
 * The four tiles: how many, how long in movies, the usual night, and the best
 * streak (Free) or the average rating (Premium), as on the live page. A null
 * value is a figure there is not enough history for.
 * @param {{ rows: any[], details?: Map<string, any>, premium?: boolean, now?: Date, compare?: { titles: number, stars: number | null } | null }} input
 * @returns {InsightTile[]}
 */
export function insightTiles({ rows, details = new Map(), premium = false, now = new Date(), compare = null }) {
  const minutes = movieMinutes(rows, details);
  const night = favouriteWeekday(rows);
  const best = streaks(rows, now).best;
  const average = averageStars(rows);
  return [
    { id: 'watched', value: rows.length, delta: premium ? compare?.titles ?? null : null },
    { id: 'movies', value: minutes.counted ? formatDuration(minutes.minutes) : null, delta: null },
    { id: 'night', value: night && night.total >= 3 ? night.name : null, delta: null },
    premium
      ? { id: 'stars', value: average ? average.stars : null, delta: compare?.stars ?? null }
      : { id: 'streak', value: best > 1 ? best : null, delta: null },
  ];
}

/**
 * The period a viewer may sit on: a Free viewer never stays on All time.
 * @param {'month' | 'year' | 'all'} period @param {boolean} premium
 */
export function insightPeriodFor(period, premium) {
  return premium || FREE_PERIODS.includes(period) ? period : INSIGHT_PERIODS.YEAR;
}

/**
 * Where this device keeps the last watching type the Insights page worked out,
 * by name. The Library's Insights card shows it without repeating the page's
 * lookups (the type needs TMDB details for a year of history).
 * @param {string} userId
 */
export const insightsTypeKey = (userId) => `plot.insights.type.${userId}`;

/**
 * Everything the page draws for one period.
 * @param {{
 *   entries: any[],
 *   period: 'month' | 'year' | 'all',
 *   premium?: boolean,
 *   now?: Date,
 *   details?: Map<string, any>,
 *   genreName?: (id: number) => string | null,
 * }} input  `entries` is every history row; `details` is TMDB's details by detailsKey.
 */
export function insightsSummary({ entries, period, premium = false, now = new Date(), details = new Map(), genreName = () => null }) {
  const rows = periodEntries(entries, period, now);
  const compare = yearOverYear(rows, samePeriodLastYear(entries, period, now));
  const type = watchingType(entries, { now, details, genreName });
  return {
    count: rows.length,
    // The watching type by name, for the Library's Insights card (insightsTypeKey).
    type: type ? { id: type.id, name: type.name } : null,
    tiles: insightTiles({ rows, details, premium, now, compare }),
    kindBars: insightKindBars(rows),
    taste: {
      genres: insightTasteGenres(rows, genreName),
      finishRate: insightFinishRate(rows),
      line: type?.line ?? null,
    },
    // Premium's own cards. Null (or empty) for a Free viewer, who sees the Premium card instead.
    weekdayBars: premium && rows.length ? insightWeekdayBars(rows) : null,
    shifts: premium ? latelyShifts(entries, { now, genreName }) : null,
    takes: /** @type {InsightTake[]} */ (premium ? hotTakes(rows, details).map(t => ({
      key: String(t.entry.id ?? `${t.entry.media_type}:${t.entry.tmdb_id}`),
      tmdbId: t.entry.tmdb_id,
      mediaType: t.entry.media_type === 'tv' ? 'tv' : 'movie',
      title: t.entry.title,
      you: ratingToStars(t.entry.rating),
      crowd: t.crowdStars,
    })) : []),
  };
}
