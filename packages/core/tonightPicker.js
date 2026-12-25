import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TV_KEYWORD_GENRES, tvKeywordIds, _resetKeywordGenreCache } from './keywordGenres.js';
import { tmdb, KIDS_GENRE_IDS } from './tmdb.js';
import { providerServiceName } from './availability.js';
import { supabase } from './supabase.js';
import { getConfig } from './config.js';
import { reportLoadFailure, FAILED_LOADS } from './actionFailures.js';
import { TONIGHT_PICKER, GENRE_MOODS } from './copy/tonightPicker.js';
import { MOOD_GENRES } from './moodGenres.js';

// Just Decide, the tonight picker (Premium). The viewer picks movie or TV first, then the
// options for that type (movie length, or TV format and episode length),
// genres, era, score, language, and whether to stay within their services,
// their watchlist, and away from kids and family titles. Go gives five
// options; Random select gives one. The genre catalog loads for the questions;
// title discovery and details requests wait until Go.
//
// Two sources, chosen by the "only my watchlist" box:
//   - watchlist: each saved title costs one details call (runtime and season
//     count are not stored on list_items), cached for the session; the walk
//     stops as soon as the pool is big enough to draw from.
//   - discover: one /discover/{movie,tv} page with every filter TMDB supports
//     applied on its side. TV season count is not a discover filter, so the
//     "1 season" / "multiple seasons" formats check details for a capped
//     number of results. Further pages load only when "pick again" runs out.
// Availability is re-read live rather than trusted from list_items.provider_ids,
// which is a snapshot from save time and often empty.
//
// Entitlement: Premium viewers get a shortlist every time. A Free viewer gets
// one real pick a day (the 'surprise' draw, a single title), then the upgrade
// gate. The allowance lives in the app's own storage, like the rest of the
// picker, so it is a nudge rather than a server-enforced limit.

/** Movie length budgets, in minutes. `null` means any length. */
export const PICKER_RUNTIMES = [90, 120, 150, null];

/** Average episode length budgets for TV, in minutes. `null` means any. */
export const PICKER_EPISODE_RUNTIMES = [30, 45, 60, null];

const thisYear = () => new Date().getFullYear();

/**
 * Release eras. Movies use primary_release_date, TV uses first_air_date.
 * @type {Array<{ id: string, gte?: () => string, lte?: () => string }>}
 */
export const PICKER_ERAS = [
  { id: 'any' },
  { id: 'recent', gte: () => `${thisYear() - 2}-01-01` },
  { id: '2010s', gte: () => '2010-01-01', lte: () => '2019-12-31' },
  { id: '2000s', gte: () => '2000-01-01', lte: () => '2009-12-31' },
  { id: '1990s', gte: () => '1990-01-01', lte: () => '1999-12-31' },
  { id: 'classic', lte: () => '1989-12-31' },
];

/**
 * Decades a typed request can name that have no chip of their own: "80s"
 * means 1980 to 1989, not everything before 1990. Never offered as a choice
 * (the chips stop at Before 1990), so a request with one still reads back.
 */
export const PICKER_DECADES = ['1980s', '1970s', '1960s', '1950s', '1940s', '1930s', '1920s'];

/**
 * An era by id: a chip's, or a typed decade's. Unknown ids are Any time.
 * @param {string} eraId
 * @returns {{ id: string, gte?: () => string, lte?: () => string }}
 */
export function pickerEra(eraId) {
  const chip = PICKER_ERAS.find(e => e.id === eraId);
  if (chip) return chip;
  if (PICKER_DECADES.includes(eraId)) return { id: eraId, gte: () => `${eraId.slice(0, 4)}-01-01`, lte: () => `${eraId.slice(0, 3)}9-12-31` };
  return PICKER_ERAS[0];
}

/** Minimum TMDB score (vote_average). `null` means any. */
export const PICKER_MIN_SCORES = [null, 6, 7, 8];

/** Original language (ISO 639-1, TMDB's with_original_language). `null` means any. */
export const PICKER_LANGUAGES = [null, 'en', 'fr', 'es', 'ko', 'ja', 'hi', 'it', 'de'];

/** How many titles each result mode shows: Go aims for five, Surprise me shows one. */
export const PICKER_MODES = { five: 5, surprise: 1 };

/** Questions, in order. Go and Surprise me work from any of them. */
export const PICKER_STEPS = ['type', 'length', 'kind', 'quality'];

/** Genres shown before "Show all": the ones people reach for first. */
const FEATURED_GENRES = {
  movie: [35, 53, 18, 28, 27, 10749, 80, 878, 99, 16],
  tv: [35, 18, 80, -53, 10759, 10765, 9648, -27, -10749, 99, 16, 10768, 37],
};

// Horror, Romance and Thriller for shows are keyword-backed (see
// keywordGenres.js). In the picker they are negative ids, never a TMDB genre
// id, whose absolute value is the movie genre they stand for.
/** @param {number} id */
export const isKeywordGenre = (id) => id < 0;
/** The spin always lasts at least this long, so it reads as a reveal, not a flicker. */
export const PICKER_MIN_SPIN_MS = 1400;

/**
 * Whether an upgraded saved request has all personal data needed to draw honestly.
 * @param {{ enabled: boolean, mode: 'five'|'surprise'|null, onlyWatchlist: boolean, watchlistReady: boolean }} state
 */
export function canResumePicker({ enabled, mode, onlyWatchlist, watchlistReady }) {
  return Boolean(enabled && mode && (!onlyWatchlist || watchlistReady));
}

/**
 * Hide result-bearing phases whenever the viewer no longer has access to them.
 * @param {{
 *   enabled: boolean,
 *   phase: 'setup'|'locked'|'spinning'|'results'|'empty'|'error',
 *   resultsOwner: string|null|undefined,
 *   userId: string|null|undefined,
 *   results: PickerCandidate[],
 *   canSpinAgain: boolean,
 * }} state
 * @returns {{ phase: 'setup'|'locked'|'spinning'|'results'|'empty'|'error', results: PickerCandidate[], canSpinAgain: boolean }}
 */
export function visiblePickerState({ enabled, phase, resultsOwner, userId, results, canSpinAgain }) {
  const ownsResults = enabled && resultsOwner === userId;
  const resultPhase = phase === 'spinning' || phase === 'results' || phase === 'empty' || phase === 'error';
  return {
    phase: !ownsResults && resultPhase ? 'setup' : phase,
    results: ownsResults ? results : [],
    canSpinAgain: ownsResults && canSpinAgain,
  };
}

// Discover returns shorts and concert clips at the low end; anything under
// this is not "a movie for tonight".
const MIN_FEATURE_RUNTIME = 60;
// Five-minute webisodes and clip shows are not an episode to settle in with.
const MIN_EPISODE_RUNTIME = 15;
// A high score on a handful of votes is noise; ask for more votes when a
// minimum score is set. TV needs a higher floor (long-running daily shows).
const MIN_VOTES = { movie: 20, tv: 50 };
const MIN_VOTES_WITH_SCORE = { movie: 150, tv: 100 };
// TMDB show types: 0 Documentary, 2 Miniseries, 4 Scripted. Leaves out news,
// reality, talk and video, which are not what "something to watch tonight" means.
const TV_TYPES_ANY = '0|2|4';
const TV_TYPE_MINISERIES = '2';
// News, talk and soap genres, same exclusions discoverByProviders uses for TV.
const TV_EXCLUDED_GENRES = [10763, 10767, 10766];
// Caps the watchlist walk so a huge watchlist does not spend the proxy budget
// (100 requests / 10s / IP). Newest saves first.
const WATCHLIST_DETAIL_LIMIT = 40;
// Enough matches to draw a few different sets of five from.
const POOL_TARGET = 15;
// Most discover results checked for season count per page.
const SEASON_CHECK_LIMIT = 12;
// How many extra pages one Go may fetch to fill all five slots before it
// settles for fewer. Tight filter combinations thin each page out.
const MAX_FETCHES_PER_DRAW = 5;
const CONCURRENCY = 3;
const GAP_MS = 120;

/**
 * @typedef {Object} PickerOptions
 * @property {'movie'|'tv'} mediaType
 * @property {number|null} maxRuntime Movie length.
 * @property {'any'|'miniseries'|'oneSeason'|'multiSeason'} tvFormat
 * @property {number|null} maxEpisodeRuntime TV average episode length.
 * @property {number[]} genreIds Any of these (TMDB genre ids from the genre catalog), or with `allMoods` one of
 *   each mood's.
 * @property {string} era One of PICKER_ERAS ids.
 * @property {number|null} minScore
 * @property {string|null} language
 * @property {boolean} onlyServices Limit to the viewer's streaming services.
 * @property {boolean} onlyWatchlist Limit to the viewer's watchlist.
 * @property {boolean} hideKids Leave out kids and family titles.
 * @property {PickerSubject[]} [subjects] What it is about, from a typed sentence ("movies about zoos",
 *   pickerFromText.js). TMDB keywords, all of which a pick must carry. Absent when nothing was asked for.
 * @property {PickerLike|null} [like] A title to find more like, from a typed sentence ("a show like Succession").
 *   Picks come from TMDB's recommendations for it first, then from titles sharing its keywords. Absent when not asked.
 * @property {boolean} [allMoods] From a typed sentence with two or more moods ("funny animated"): a pick has
 *   every mood, not any (pickerMoodGroups). When too few titles have them all, the draw fills the rest with
 *   titles that have the most of them. The chips leave it off: tapping a genre means "or this".
 * @property {PickerService|null} [service] One streaming service a typed sentence named ("on Netflix"): picks
 *   stream on it, in place of the viewer's own services. Absent when none was named.
 * @property {boolean} [kidsKeepAnimation] With hideKids, still allow animation. Smart lists set it: their weekly job
 *   (supabase/functions/_shared/smartListDigest.js) sends the same query and only hides Family and Kids.
 */

/**
 * A subject the viewer typed: their words, and the TMDB keyword ids that
 * stand for them (from a TMDB keyword search, never guessed).
 * @typedef {{ name: string, ids: number[] }} PickerSubject
 */

/**
 * A streaming service the viewer named: TMDB's name for it and every provider
 * id TMDB lists it under in their region (ad tiers included), all from TMDB's
 * provider list, never guessed.
 * @typedef {{ name: string, ids: number[] }} PickerService
 */

/**
 * A title the viewer asked for more like: what a TMDB title search found for
 * their words (the id is from that response, never guessed).
 * @typedef {{ id: number, mediaType: 'movie'|'tv', title: string, year: string|null }} PickerLike
 */
/**
 * The same, with what a draw reads from the title's TMDB details: its
 * keywords and genres, and TMDB's recommendations for it.
 * @typedef {PickerLike & { keywordIds?: number[], genreIds?: number[], recs?: any[] }} PickerLikeResolved
 */

/**
 * The "like" title of a request, well-formed or not at all. Only the four
 * stored fields: what a draw resolves is never kept.
 * @param {unknown} value
 * @returns {PickerLike|null}
 */
export function pickerLike(value) {
  const v = /** @type {any} */ (value);
  if (!v || typeof v !== 'object' || !Number.isInteger(v.id) || v.id <= 0) return null;
  if ((v.mediaType !== 'movie' && v.mediaType !== 'tv') || typeof v.title !== 'string' || !v.title.trim()) return null;
  return { id: v.id, mediaType: v.mediaType, title: v.title.trim().slice(0, 120), year: typeof v.year === 'string' && /^\d{4}$/.test(v.year) ? v.year : null };
}

/** Most of the title's keywords a "like" search asks TMDB for (any of them). */
const LIKE_KEYWORDS = 8;
/** Most of its genres the same search requires (all of them). */
const LIKE_GENRES = 2;

/** @type {Map<string, Promise<PickerLikeResolved>>} keyed `${type}:${id}`, for the session */
const likeCache = new Map();

/**
 * Read the title's keywords, genres and TMDB recommendations: one details
 * request, the same one a title page makes. Rejects when TMDB cannot be read;
 * a failure is not remembered.
 * @param {PickerLike} like
 * @param {{ getMovieDetails: (id: number) => Promise<any>, getTVDetails: (id: number) => Promise<any> }} [client]
 * @returns {Promise<PickerLikeResolved>}
 */
export function resolvePickerLike(like, client = tmdb) {
  const key = `${like.mediaType}:${like.id}`;
  if (!likeCache.has(key)) {
    const read = Promise.resolve()
      .then(() => (like.mediaType === 'tv' ? client.getTVDetails(like.id) : client.getMovieDetails(like.id)))
      .then((d) => {
        if (!d) throw new Error('Could not load the title from TMDB');
        return {
          keywordIds: (d.keywords?.results ?? d.keywords?.keywords ?? []).map(k => k.id),
          genreIds: (d.genres || []).map(g => g.id),
          recs: d.recommendations?.results ?? [],
        };
      });
    read.catch(() => likeCache.delete(key));
    likeCache.set(key, read);
  }
  return /** @type {Promise<any>} */ (likeCache.get(key)).then(found => ({ ...like, ...found }));
}

/** Whether a "like" request has anything to search wider with once the recommendations run out. @param {PickerOptions} options */
export const likeCanWiden = (options) => (/** @type {PickerLikeResolved} */ (options.like)?.keywordIds?.length ?? 0) > 0;

/** Most searches one page makes for a subject beside a keyword-backed mood (one per mood keyword). */
const SUBJECT_MOOD_QUERIES = 4;

/** Most subjects one request carries. */
export const PICKER_MAX_SUBJECTS = 2;

/**
 * The subjects of a request, well-formed or not at all.
 * @param {unknown} value
 * @returns {PickerSubject[]}
 */
export function pickerSubjects(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(s => s && typeof s === 'object' && typeof s.name === 'string' && s.name.trim()
      && Array.isArray(s.ids) && s.ids.length && s.ids.every(n => Number.isInteger(n) && n > 0))
    .slice(0, PICKER_MAX_SUBJECTS)
    .map(s => ({ name: s.name.trim().slice(0, 60), ids: s.ids.slice(0, 5) }));
}

/**
 * The service of a request, well-formed or not at all.
 * @param {unknown} value
 * @returns {PickerService|null}
 */
export function pickerService(value) {
  const v = /** @type {any} */ (value);
  if (!v || typeof v !== 'object' || typeof v.name !== 'string' || !v.name.trim()) return null;
  if (!Array.isArray(v.ids) || !v.ids.length || !v.ids.every(n => Number.isInteger(n) && n > 0)) return null;
  return { name: v.name.trim().slice(0, 60), ids: [...new Set(v.ids)].slice(0, 10) };
}

/** Most discover searches one page makes for "every mood" (one per pairing of the moods' genres). */
const ALL_MOODS_QUERIES = 6;

/**
 * The request's genres grouped by mood, for "every mood" matching. A mood's
 * genres are one group, and any of them counts for it (Gripping is Thriller,
 * Crime or Mystery). A genre that belongs to no mood is a group of its own.
 * MOOD_GENRES sets never overlap, so each genre is in one group.
 * @param {Pick<PickerOptions, 'genreIds'|'mediaType'>} options
 * @returns {number[][]}
 */
export function pickerMoodGroups(options) {
  /** @type {number[][]} */
  const groups = [];
  const at = new Map();
  for (const id of options.genreIds ?? []) {
    const mood = Object.keys(MOOD_GENRES).find(m => MOOD_GENRES[m][options.mediaType]?.includes(id));
    const key = mood ?? `genre:${id}`;
    if (!at.has(key)) { at.set(key, groups.length); groups.push([]); }
    groups[at.get(key)].push(id);
  }
  return groups;
}

/** Whether a pick must have every mood of the request (two or more, typed). @param {PickerOptions} options */
export const matchesAllMoods = (options) => !!options.allMoods && pickerMoodGroups(options).length > 1;

/**
 * Whether a title carries one genre of the request. A keyword-backed show
 * genre counts when the discover query that found it asked for it, or when
 * the title's keywords include one of the genre's.
 * @param {PickerCandidate} c
 * @param {number} id
 * @param {PickerOptions & { keywordGenres?: Record<number, number[]> }} options
 */
function hasPickerGenre(c, id, options) {
  return isKeywordGenre(id)
    ? !!c.kw_genres?.includes(id) || (options.keywordGenres?.[id] ?? []).some(k => c.keyword_ids?.includes(k))
    : (c.genre_ids || []).includes(id);
}

/**
 * How many of the request's moods a title has.
 * @param {PickerCandidate} c
 * @param {PickerOptions} options
 */
export function moodGroupsMatched(c, options) {
  return pickerMoodGroups(options).filter(group => group.some(id => hasPickerGenre(c, id, options))).length;
}

/**
 * Titles that have some of the request's moods but not all, best first: most
 * moods matched, then the order they came in (TMDB's popularity). Ones not
 * shown yet go before ones already shown. Titles with none are left out.
 * @template {PickerCandidate} T
 * @param {T[]} pool
 * @param {PickerOptions} options
 * @param {{ seen?: Set<number> }} [opts]
 * @returns {T[]}
 */
export function rankPartialMatches(pool, options, { seen = new Set() } = {}) {
  return pool
    .map((c, i) => ({ c, i, n: moodGroupsMatched(c, options), shown: seen.has(c.id) }))
    .filter(x => x.n > 0)
    .sort((a, b) => Number(a.shown) - Number(b.shown) || b.n - a.n || a.i - b.i)
    .map(x => x.c);
}

/** Every way to take one genre from each group: "funny gripping" is Comedy and Thriller, Comedy and Crime, ... @param {number[][]} groups */
function moodPairings(groups) {
  return groups.reduce((acc, group) => acc.flatMap(picked => group.map(id => [...picked, id])), /** @type {number[][]} */ ([[]]));
}

/**
 * @typedef {Object} PickerCandidate
 * @property {number} id TMDB id (from a TMDB response, never guessed)
 * @property {'movie'|'tv'} media_type
 * @property {string} title
 * @property {string|null} poster_path
 * @property {string|null} backdrop_path
 * @property {string|null} release_date First release (movie) or first air date (TV).
 * @property {number[]} genre_ids
 * @property {number|null} runtime Movie runtime or average episode length, when known.
 * @property {number|null} seasons TV season count, when known.
 * @property {boolean} miniseries TV only.
 * @property {number|null} vote_average
 * @property {Array<{id: number, name: string, logo_path: string|null}>} providers Matching services, when known.
 * @property {boolean} onWatchlist
 * @property {number[]} [keyword_ids] TMDB keyword ids, when details were fetched (TV).
 * @property {number[]} [kw_genres] Keyword-backed genres a discover query found this for.
 */

/** @returns {PickerOptions} */
export function defaultPickerOptions({ hasServices = false } = {}) {
  return {
    mediaType: 'movie',
    maxRuntime: null,
    tvFormat: 'any',
    maxEpisodeRuntime: null,
    genreIds: [],
    era: 'any',
    minScore: null,
    language: null,
    onlyServices: hasServices,
    onlyWatchlist: false,
    hideKids: true,
  };
}

// A Free viewer's answers, kept while they upgrade so they land back on
// their request (and, once Premium, straight on their picks). The storage
// mechanism is the platform's (web localStorage, mobile AsyncStorage); the key
// and the encoding live here so both platforms read the same thing.
export const SAVED_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

/** @param {string|null|undefined} userId */
export function savedRequestKey(userId) {
  return `plot.pickForMe.request.${userId || 'anon'}`;
}

/**
 * @param {{ options: PickerOptions, step: number, mode: 'five'|'surprise' }} request
 * @param {number} [now]
 * @returns {string}
 */
export function serialiseSavedRequest({ options, step, mode }, now = Date.now()) {
  return JSON.stringify({ v: 1, savedAt: now, options, step, mode });
}

/**
 * Decode a stored request. Anything unrecognised, stale or malformed comes
 * back null; known option keys are kept only when their type matches the
 * defaults, so an old or hand-edited value can never break the picker.
 * @param {string|null|undefined} value
 * @param {number} [now]
 * @returns {{ options: PickerOptions, step: number, mode: 'five'|'surprise' }|null}
 */
export function parseSavedRequest(value, now = Date.now()) {
  if (typeof value !== 'string') return null;
  let raw;
  try { raw = JSON.parse(value); } catch { return null; }
  if (!raw || raw.v !== 1 || typeof raw.savedAt !== 'number') return null;
  if (now - raw.savedAt > SAVED_REQUEST_TTL_MS || raw.savedAt > now + 60_000) return null;
  return { options: sanitiseOptions(raw.options), step: sanitiseStep(raw.step), mode: sanitiseMode(raw.mode) };
}

/**
 * Known option keys, kept only when their type matches the defaults, so an
 * old or hand-edited stored value can never break the picker.
 * @param {unknown} value
 * @returns {PickerOptions}
 */
function sanitiseOptions(value) {
  const defaults = defaultPickerOptions();
  const saved = value && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {};
  const options = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const v = saved[key];
    if (key === 'genreIds') {
      if (Array.isArray(v)) options.genreIds = v.filter(n => Number.isInteger(n));
    } else if (key === 'maxRuntime' || key === 'maxEpisodeRuntime' || key === 'minScore' || key === 'language') {
      if (v === null || typeof v === typeof (key === 'language' ? '' : 0)) options[key] = v;
    } else if (typeof v === typeof defaults[key]) {
      options[key] = v;
    }
  }
  if (options.mediaType !== 'movie' && options.mediaType !== 'tv') options.mediaType = 'movie';
  // Optional, so a request without one keeps the shape it always had.
  const subjects = pickerSubjects(saved.subjects);
  if (subjects.length) options.subjects = subjects;
  const like = pickerLike(saved.like);
  if (like) options.like = like;
  if (saved.allMoods === true) options.allMoods = true;
  const service = pickerService(saved.service);
  if (service) options.service = service;
  if (typeof saved.era === 'string' && PICKER_DECADES.includes(saved.era)) options.era = saved.era;
  return options;
}

const sanitiseStep = (step) => (Number.isInteger(step) ? Math.max(0, Math.min(PICKER_STEPS.length - 1, step)) : PICKER_STEPS.length - 1);
const sanitiseMode = (mode) => (mode === 'surprise' ? 'surprise' : 'five');
const sanitiseStr = (v) => (typeof v === 'string' ? v : null);
const sanitiseNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Picks as they are stored: only the fields the results view renders, only
 * well-formed rows, never more than a full draw.
 * @param {unknown} value
 * @returns {PickerCandidate[]}
 */
function sanitiseResults(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(r => r && typeof r === 'object' && Number.isInteger(r.id) && (r.media_type === 'movie' || r.media_type === 'tv') && typeof r.title === 'string')
    .slice(0, PICKER_MODES.five)
    .map(r => ({
      id: r.id,
      media_type: r.media_type,
      title: r.title,
      poster_path: sanitiseStr(r.poster_path),
      backdrop_path: sanitiseStr(r.backdrop_path),
      release_date: sanitiseStr(r.release_date),
      genre_ids: Array.isArray(r.genre_ids) ? r.genre_ids.filter(n => Number.isInteger(n)) : [],
      runtime: sanitiseNum(r.runtime),
      seasons: sanitiseNum(r.seasons),
      miniseries: r.miniseries === true,
      vote_average: sanitiseNum(r.vote_average),
      providers: [],
      onWatchlist: r.onWatchlist === true,
    }));
}

// Where the page was, so leaving and coming back finds the same answers and
// picks. It lasts this long after the last change; Regenerate, changing an
// answer or opening a saved search replaces it.
export const PICKER_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

/** @param {string|null|undefined} userId */
export function pickerSessionKey(userId) {
  return `plot.pickForMe.session.${userId || 'anon'}`;
}

/**
 * @param {{ options: PickerOptions, step: number, phase: string, mode: 'five'|'surprise', results: PickerCandidate[], canSpinAgain: boolean }} session
 * @param {number} [now]
 */
export function serialiseSession({ options, step, phase, mode, results, canSpinAgain }, now = Date.now()) {
  // Only settled screens come back; a spin or the pop-up returns to the questions.
  const kept = phase === 'results' || phase === 'empty' ? phase : 'setup';
  return JSON.stringify({
    v: 1, savedAt: now, options, step, mode, phase: kept,
    results: kept === 'results' ? sanitiseResults(results) : [], canSpinAgain: kept === 'results' && !!canSpinAgain,
  });
}

/**
 * @param {string|null|undefined} value
 * @param {number} [now]
 * @returns {{ options: PickerOptions, step: number, mode: 'five'|'surprise', phase: 'setup'|'results'|'empty', results: PickerCandidate[], canSpinAgain: boolean }|null}
 */
export function parseSession(value, now = Date.now()) {
  if (typeof value !== 'string') return null;
  let raw;
  try { raw = JSON.parse(value); } catch { return null; }
  if (!raw || raw.v !== 1 || typeof raw.savedAt !== 'number') return null;
  if (now - raw.savedAt > PICKER_SESSION_TTL_MS || raw.savedAt > now + 60_000) return null;
  const results = sanitiseResults(raw.results);
  let phase = raw.phase === 'results' || raw.phase === 'empty' ? raw.phase : 'setup';
  if (phase === 'results' && !results.length) phase = 'setup';
  return {
    options: sanitiseOptions(raw.options), step: sanitiseStep(raw.step), mode: sanitiseMode(raw.mode),
    phase, results: phase === 'results' ? results : [], canSpinAgain: phase === 'results' && raw.canSpinAgain === true,
  };
}

// Saved searches: a viewer keeps a request and the picks it gave, to come
// back to later. Kept on the device, newest first.
export const SAVED_SEARCH_LIMIT = 10;

/** @param {string|null|undefined} userId */
export function savedSearchesKey(userId) {
  return `plot.pickForMe.saved.${userId || 'anon'}`;
}

/**
 * @typedef {{ id: string, savedAt: number, label: string, options: PickerOptions, mode: 'five'|'surprise', results: PickerCandidate[] }} SavedSearch
 */

/**
 * @param {string|null|undefined} value
 * @returns {SavedSearch[]}
 */
export function parseSavedSearches(value) {
  if (typeof value !== 'string') return [];
  let raw;
  try { raw = JSON.parse(value); } catch { return []; }
  if (!raw || raw.v !== 1 || !Array.isArray(raw.items)) return [];
  return raw.items
    .filter(i => i && typeof i.id === 'string' && typeof i.savedAt === 'number' && typeof i.label === 'string')
    .map(i => ({ id: i.id, savedAt: i.savedAt, label: i.label, options: sanitiseOptions(i.options), mode: sanitiseMode(i.mode), results: sanitiseResults(i.results) }))
    .filter(i => i.results.length)
    .slice(0, SAVED_SEARCH_LIMIT);
}

/** @param {SavedSearch[]} items */
export function serialiseSavedSearches(items) {
  return JSON.stringify({ v: 1, items });
}

/**
 * The saved list with this search at the top. Saving the same picks again
 * replaces the earlier copy; the oldest drop off past the limit.
 * @param {SavedSearch[]} items
 * @param {{ label: string, options: PickerOptions, mode: 'five'|'surprise', results: PickerCandidate[] }} search
 * @param {number} [now]
 * @returns {SavedSearch[]}
 */
export function addSavedSearch(items, { label, options, mode, results }, now = Date.now()) {
  const kept = sanitiseResults(results);
  const sig = savedSearchSignature(kept);
  const entry = { id: `s${now.toString(36)}`, savedAt: now, label, options: sanitiseOptions(options), mode: sanitiseMode(mode), results: kept };
  return [entry, ...items.filter(i => savedSearchSignature(i.results) !== sig)].slice(0, SAVED_SEARCH_LIMIT);
}

/**
 * When a search was saved, e.g. "26 Sep", in the viewer's locale.
 * @param {number} savedAt
 */
export function savedSearchDate(savedAt) {
  return new Date(savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Which picks a search holds, order-insensitive. @param {Array<{id:number, media_type:string}>} results */
export function savedSearchSignature(results) {
  return results.map(r => `${r.media_type}:${r.id}`).sort().join('|');
}

/**
 * The saved-search label: the viewer's sentence without "Find me", e.g.
 * "A movie under 2 hours, that's funny or tense."
 * @param {Array<{ text: string }>} parts pickerSentence output
 */
export function savedSearchLabel(parts) {
  const text = parts.map(p => p.text).join(' ').replace(new RegExp(`^${TONIGHT_PICKER.sentence.start}\\s+`), '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Genres to offer for a type: that type's catalog, minus kids/family when
 * those are being left out (picking a genre the filter then drops is a trap).
 * @param {{ movie?: Array<{id:number,name:string}>, tv?: Array<{id:number,name:string}> }} catalog
 * @param {PickerOptions} options
 */
export function pickerGenres(catalog, options) {
  const base = catalog?.[options.mediaType] ?? [];
  const keywordGenres = options.mediaType === 'tv'
    ? Object.keys(TV_KEYWORD_GENRES).map(Number)
      .map(id => (catalog?.movie ?? []).find(g => g.id === id))
      .filter(Boolean)
      .map(g => ({ id: -g.id, name: g.name, mood: GENRE_MOODS[g.id] ?? null }))
    : [];
  const list = [...base, ...keywordGenres];
  const featured = FEATURED_GENRES[options.mediaType] ?? [];
  const rank = (id) => { const i = featured.indexOf(id); return i === -1 ? featured.length : i; };
  return list
    .filter(g => !(options.mediaType === 'tv' && TV_EXCLUDED_GENRES.includes(g.id))
      && !(options.hideKids && KIDS_GENRE_IDS.has(g.id)))
    .map(g => ({ ...g, mood: g.mood ?? GENRE_MOODS[g.id] ?? null }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
}

/**
 * Which results heading applies: 3:30pm to midnight local is night.
 * @param {Date} [now]
 * @returns {'night'|'day'}
 */
export function pickerTimeOfDay(now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= 15 * 60 + 30 ? 'night' : 'day';
}

/**
 * The sentence under the questions, as parts. `filled` parts are answers;
 * `placeholder` parts are unanswered questions shown greyed out.
 * @param {PickerOptions} options
 * @param {{ genres?: Array<{id: number, name: string, mood?: string|null}>, hasServices?: boolean }} [ctx]
 * @returns {Array<{ text: string, kind: 'plain'|'filled'|'placeholder' }>}
 */
export function pickerSentence(options, { genres = [], hasServices = false } = {}) {
  const S = TONIGHT_PICKER.sentence;
  const parts = [{ text: S.start, kind: 'plain' }];
  const tv = options.mediaType === 'tv';
  parts.push({ text: tv ? (S.tvFormat[options.tvFormat] ?? S.type.tv) : S.type.movie, kind: 'filled' });
  if (tv) {
    parts.push(options.maxEpisodeRuntime
      ? { text: `${S.episodes(options.maxEpisodeRuntime)},`, kind: 'filled' }
      : { text: `${S.anyLength},`, kind: 'placeholder' });
  } else {
    parts.push(options.maxRuntime
      ? { text: `${S.runtime(options.maxRuntime)},`, kind: 'filled' }
      : { text: `${S.anyLength},`, kind: 'placeholder' });
  }
  const moods = options.genreIds
    .map(id => genres.find(g => g.id === id))
    .filter(Boolean)
    .map(g => (g.mood || g.name).toLowerCase());
  // Every mood (typed): "funny and animated". Otherwise any of them.
  const kind = matchesAllMoods(options) ? joinWithAnd([...new Set(moods)])
    : moods.length > 2 ? `${moods.slice(0, -1).join(', ')} ${S.or} ${moods.at(-1)}` : moods.join(` ${S.or} `);
  if (kind) parts.push({ text: S.thats, kind: 'plain' }, { text: `${kind},`, kind: 'filled' });
  else parts.push({ text: `${S.anyKind},`, kind: 'placeholder' });
  for (const subject of pickerSubjects(options.subjects)) parts.push({ text: `${S.about(subject.name)},`, kind: 'filled' });
  if (pickerLike(options.like)) parts.push({ text: `${S.like(options.like.title)},`, kind: 'filled' });
  if (options.era !== 'any' && S.era[options.era]) parts.push({ text: `${S.era[options.era]},`, kind: 'filled' });
  if (options.minScore) parts.push({ text: `${S.rated(options.minScore)},`, kind: 'filled' });
  if (options.language) parts.push({ text: `${S.inLanguage(TONIGHT_PICKER.languages[options.language])},`, kind: 'filled' });
  if (options.onlyWatchlist) parts.push({ text: `${S.fromWatchlist},`, kind: 'filled' });
  const service = pickerService(options.service);
  if (service) parts.push({ text: S.onService(service.name), kind: 'filled' });
  else if (options.onlyServices && hasServices) parts.push({ text: S.onServices, kind: 'filled' });
  // Close the sentence: drop a trailing comma, end with a full stop.
  const last = parts[parts.length - 1];
  last.text = `${last.text.replace(/,$/, '')}.`;
  return parts;
}

/**
 * Short filters summary for the collapsed Filters row.
 * @param {PickerOptions} options
 * @param {{ hasServices?: boolean }} [ctx]
 */
export function pickerFiltersSummary(options, { hasServices = false } = {}) {
  const T = TONIGHT_PICKER;
  const parts = [];
  if (options.onlyServices && hasServices) parts.push(T.summary.services);
  if (options.onlyWatchlist) parts.push(T.summary.watchlist);
  if (options.hideKids) parts.push(T.summary.noKids);
  if (options.language) parts.push(T.languages[options.language]);
  return parts.length ? parts.join(' · ') : T.filtersNone;
}

/**
 * One-line answer per question, for the desktop Questions card.
 * @param {PickerOptions} options
 * @param {{ genres?: Array<{id: number, name: string}> }} [ctx]
 */
export function pickerAnswers(options, { genres = [] } = {}) {
  const T = TONIGHT_PICKER;
  const tv = options.mediaType === 'tv';
  const length = tv
    ? [options.tvFormat !== 'any' ? T.tvFormats[options.tvFormat] : null, options.maxEpisodeRuntime ? T.episodeRuntime(options.maxEpisodeRuntime) : null].filter(Boolean).join(', ')
    : (options.maxRuntime ? T.runtimes(options.maxRuntime) : '');
  const kind = options.genreIds.map(id => genres.find(g => g.id === id)?.name).filter(Boolean).join(', ');
  const quality = [options.era !== 'any' ? T.eras[options.era] : null, options.minScore ? T.score(options.minScore) : null].filter(Boolean).join(', ');
  return {
    type: T.mediaTypes[options.mediaType].label,
    length: length || T.anyAnswer,
    kind: kind || T.anyAnswer,
    quality: quality || T.anyAnswer,
  };
}

/**
 * TMDB provider ids from `profile.streaming_providers`. Entries without a
 * numeric id (older rows, Storybook fixtures) are skipped.
 * @param {Array<{id?: number|string}>|null|undefined} streamingProviders
 * @returns {number[]}
 */
export function pickerProviderIds(streamingProviders) {
  return [...new Set((streamingProviders || [])
    .map(p => Number(p?.id))
    .filter(id => Number.isFinite(id) && id > 0))];
}

/**
 * Flatrate providers for a region from a details payload's `watch/providers`.
 * @param {any} details
 * @param {string} region
 * @returns {Array<{id: number, name: string, logo_path: string|null}>}
 */
export function regionFlatrate(details, region) {
  const flatrate = details?.['watch/providers']?.results?.[region]?.flatrate ?? [];
  return flatrate.map(p => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path ?? null }));
}

/**
 * Why the top pick was picked, in the viewer's own answers: the moods it
 * matches, then the length and era they asked for, then whether it was on
 * their watchlist. Only what they asked for, never a claim about their taste
 * (see the copy module's header). Null when they asked for nothing in
 * particular and it isn't on their watchlist.
 * @param {PickerCandidate & { kw_genres?: number[] }} item
 * @param {PickerOptions} options
 * @param {{ genres?: Array<{id: number, name: string, mood?: string|null}> }} [ctx]
 * @returns {string|null}
 */
export function pickReason(item, options, { genres = [] } = {}) {
  const S = TONIGHT_PICKER.sentence;
  const R = TONIGHT_PICKER.reason;
  if (!item || !options) return null;
  const has = new Set([...(item.genre_ids || []), ...(item.kw_genres || [])]);
  const moods = (options.genreIds || [])
    .filter(id => has.has(id))
    .map(id => genres.find(g => g.id === id))
    .filter(Boolean)
    .map(g => (g.mood || g.name).toLowerCase());
  const asked = [];
  if (moods.length) asked.push(joinWithAnd(moods));
  // Every pick carries every subject: discover asked TMDB for them, and a
  // watchlist title without them is not in the pool (matchesOptions).
  const about = pickerSubjects(options.subjects).map(subject => subject.name);
  if (options.mediaType === 'tv' && options.maxEpisodeRuntime) asked.push(S.episodes(options.maxEpisodeRuntime));
  if (options.mediaType !== 'tv' && options.maxRuntime && S.runtime(options.maxRuntime)) asked.push(S.runtime(options.maxRuntime));
  if (options.era && options.era !== 'any' && S.era[options.era]) asked.push(S.era[options.era]);
  if (options.minScore) asked.push(S.rated(options.minScore));
  // Last, so they read on from the rest ("funny, under 2 hours, about zoos");
  // with nothing before them they need a noun ("something like Succession").
  const tail = [];
  if (about.length) tail.push(S.about(joinWithAnd(about)));
  if (pickerLike(options.like)) tail.push(S.like(options.like.title));
  if (tail.length) asked.push(asked.length ? tail.join(', ') : R.something(tail.join(', ')));
  const lines = [];
  if (asked.length) lines.push(R.asked(asked.join(', ')));
  if (item.onWatchlist) lines.push(R.onWatchlist);
  return lines.length ? lines.join(' ') : null;
}

/**
 * "A", "A and B", "A, B and C".
 * @param {string[]} words
 */
export function joinWithAnd(words) {
  if (words.length < 2) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} ${TONIGHT_PICKER.sentence.and} ${words.at(-1)}`;
}

/**
 * The streaming services a pick is on in the viewer's region, their own
 * services first. Uses the same cached details call the picker already makes,
 * so a pick it checked costs nothing. Null when the details can't be read.
 * @param {{ id: number, media_type?: string }} item
 * @param {{ region: string, providerIds?: number[], client?: any }} ctx
 * @returns {Promise<Array<{id: number, name: string, logo_path: string|null}>|null>}
 */
export async function loadPickProviders(item, { region, providerIds = [], client = tmdb }) {
  if (!item?.id || !region) return null;
  const slim = await slimDetails(client, item.media_type === 'tv' ? 'tv' : 'movie', item.id);
  if (!slim) return null;
  const mine = new Set(providerIds);
  return regionFlatrate({ 'watch/providers': slim.watchProviders }, region)
    .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
}

/**
 * The top pick's where-to-watch line, or null while it loads.
 * @param {Array<{name: string}>|null|undefined} providers
 * @returns {string|null}
 */
export function pickWhereToWatch(providers) {
  if (!providers) return null;
  const W = TONIGHT_PICKER.whereToWatch;
  if (!providers.length) return W.none;
  // One name per service: TMDB lists an ad tier ("Netflix Standard with Ads")
  // beside the service itself, which read as "Netflix and Netflix Standard
  // with Ads". The plain name is enough to know where to look.
  const names = [...new Set(providers.map(p => providerBaseName(p.name)))];
  return W.streaming(joinWithAnd(names.slice(0, 3)));
}

/**
 * A provider's name without its plan or ad tier, so two tiers of one service
 * collapse to one. Free ad-supported services ("Pluto TV") keep their name.
 * @param {string} name
 */
export function providerBaseName(name) {
  return providerServiceName(name);
}

const ANIMATION_GENRE_ID = 16;

/**
 * Genres "Hide kids and family" leaves out. TMDB tags many family films only
 * as Animation (Howl's Moving Castle is Animation, Fantasy, Adventure), so in
 * Decide animation goes too, unless the viewer picked Animation themselves.
 * @param {Pick<PickerOptions, 'hideKids'|'genreIds'|'kidsKeepAnimation'>} options
 * @returns {Set<number>}
 */
export function hiddenKidsGenreIds(options) {
  if (!options.hideKids) return new Set();
  const ids = new Set(KIDS_GENRE_IDS);
  if (!options.kidsKeepAnimation && !options.genreIds.includes(ANIMATION_GENRE_ID)) ids.add(ANIMATION_GENRE_ID);
  return ids;
}

/** @param {string} eraId */
function eraRange(eraId) {
  const era = pickerEra(eraId);
  return { gte: era.gte?.() ?? null, lte: era.lte?.() ?? null };
}

/** Whether the TV format can only be checked against details (season count). */
export const formatNeedsDetails = (options) =>
  options.mediaType === 'tv' && (options.tvFormat === 'oneSeason' || options.tvFormat === 'multiSeason');

/** Every keyword id resolved for the chosen keyword-backed genres. @param {PickerOptions & { keywordGenres?: Record<number, number[]> }} options */
function keywordIdsFor(options) {
  const ids = options.genreIds.filter(isKeywordGenre).flatMap(id => options.keywordGenres?.[id] ?? []);
  return [...new Set(ids)];
}

/**
 * Keyword ids for each chosen keyword-backed genre (keyed by its negative id).
 * @param {number[]} genreIds
 * @param {{ searchKeyword: (q: string) => Promise<any> }} [client]
 * @returns {Promise<Record<number, number[]>>}
 */
export async function resolveKeywordGenres(genreIds, client = tmdb) {
  const chosen = genreIds.filter(isKeywordGenre);
  const lists = await Promise.all(chosen.map(id => tvKeywordIds(-id, client)));
  return Object.fromEntries(chosen.map((id, i) => [id, lists[i]]));
}

/**
 * TMDB /discover/{movie,tv} params for a set of options.
 * @param {PickerOptions} options
 * @param {{ providerIds: number[], region: string, page?: number, andKeywordId?: number }} ctx
 *   `andKeywordId`: one keyword of a keyword-backed mood, required together with the typed subject
 *   (loadDiscoverPage asks once per keyword).
 */
export function discoverParams(options, { providerIds, region, page = 1, andKeywordId }) {
  const tv = options.mediaType === 'tv';
  const { gte, lte } = eraRange(options.era);
  const dateKey = tv ? 'first_air_date' : 'primary_release_date';
  const without = [...(tv ? TV_EXCLUDED_GENRES : []), ...hiddenKidsGenreIds(options)];
  /** @type {Record<string, string|number>} */
  const params = {
    sort_by: 'popularity.desc',
    'vote_count.gte': options.minScore ? MIN_VOTES_WITH_SCORE[options.mediaType] : MIN_VOTES[options.mediaType],
    page,
  };
  if (tv) {
    params['with_runtime.gte'] = MIN_EPISODE_RUNTIME;
    if (options.maxEpisodeRuntime) params['with_runtime.lte'] = options.maxEpisodeRuntime;
    params.with_type = options.tvFormat === 'miniseries' ? TV_TYPE_MINISERIES : TV_TYPES_ANY;
  } else {
    params['with_runtime.gte'] = MIN_FEATURE_RUNTIME;
    if (options.maxRuntime) params['with_runtime.lte'] = options.maxRuntime;
  }
  // Pipe is OR in TMDB: any of the chosen genres. without_genres is comma (none of).
  // Keyword-backed genres go in with_keywords; loadDiscoverPage queries them
  // apart from real genres, since TMDB would AND the two.
  // With allMoods, loadDiscoverPage hands in one genre per mood, and all of
  // them are required: comma is AND.
  const allMoods = matchesAllMoods(options);
  const real = options.genreIds.filter(id => !isKeywordGenre(id));
  if (real.length) params.with_genres = real.join(allMoods ? ',' : '|');
  const keywordIds = keywordIdsFor(options);
  if (keywordIds.length) params.with_keywords = keywordIds.join('|');
  // A typed subject: every one of them (comma is AND), any id of each. TMDB
  // cannot mix AND and OR in one with_keywords, so one id stands for each
  // subject when there is more than one thing to require. Beside a
  // keyword-backed mood that is the subject AND one of the mood's keywords.
  const subjects = pickerSubjects(options.subjects);
  if (subjects.length && andKeywordId) params.with_keywords = [...subjects.map(s => s.ids[0]), andKeywordId].join(',');
  else if (subjects.length) params.with_keywords = subjects.length > 1 ? subjects.map(s => s.ids[0]).join(',') : subjects[0].ids.join('|');
  // Every mood, two of them keyword-backed or one beside a subject ("a scary
  // romantic show"): all are required, so one keyword stands for each, as
  // for subjects above.
  const kwGenres = options.genreIds.filter(isKeywordGenre);
  if (allMoods && (kwGenres.length > 1 || (kwGenres.length && subjects.length))) {
    params.with_keywords = [...subjects.map(s => s.ids[0]), ...kwGenres.map(id => options.keywordGenres?.[id]?.[0])]
      .filter(Boolean).join(',');
  }
  // "Like Succession", once its details are read (resolvePickerLike): any of
  // its keywords, and its genres when it is the same kind of title and no
  // mood was asked for (movie and TV genre ids differ; keywords are shared).
  // A typed subject keeps with_keywords, and so does a keyword-backed mood
  // ("a scary show like Succession"): the mood is what was asked for, and the
  // title's genres still shape the search.
  const like = /** @type {PickerLikeResolved|null|undefined} */ (options.like);
  if (like?.keywordIds?.length && !subjects.length && !keywordIds.length) params.with_keywords = like.keywordIds.slice(0, LIKE_KEYWORDS).join('|');
  if (like?.genreIds?.length && !real.length && like.mediaType === options.mediaType) params.with_genres = like.genreIds.slice(0, LIKE_GENRES).join(',');
  if (without.length) params.without_genres = [...new Set(without)].join(',');
  if (gte) params[`${dateKey}.gte`] = gte;
  if (lte) params[`${dateKey}.lte`] = lte;
  if (options.minScore) params['vote_average.gte'] = options.minScore;
  if (options.language) params.with_original_language = options.language;
  if (options.onlyServices) {
    params.watch_region = region;
    params.with_watch_providers = providerIds.join('|');
    params.with_watch_monetization_types = 'flatrate';
  }
  return params;
}

/**
 * Whether a title with known details matches every option.
 * @param {PickerCandidate & { original_language?: string|null }} c
 * @param {PickerOptions} options
 * @param {number[]} providerIds
 * @param {{ checkServices?: boolean }} [opts] Discover results already matched services on TMDB's side.
 */
export function matchesOptions(c, options, providerIds, { checkServices = true } = {}) {
  if (options.mediaType === 'tv') {
    if (c.runtime != null && c.runtime < MIN_EPISODE_RUNTIME) return false;
    if (options.maxEpisodeRuntime && (c.runtime == null || c.runtime > options.maxEpisodeRuntime)) return false;
    if (options.tvFormat === 'miniseries' && !c.miniseries) return false;
    if (options.tvFormat === 'oneSeason' && c.seasons !== 1) return false;
    if (options.tvFormat === 'multiSeason' && !(c.seasons >= 2)) return false;
  } else {
    if (!c?.runtime || c.runtime < MIN_FEATURE_RUNTIME) return false;
    if (options.maxRuntime && c.runtime > options.maxRuntime) return false;
  }
  const kids = hiddenKidsGenreIds(options);
  if (kids.size && c.genre_ids.some(id => kids.has(id))) return false;
  if (matchesAllMoods(options)) {
    if (moodGroupsMatched(c, options) < pickerMoodGroups(options).length) return false;
  } else if (options.genreIds.length && !options.genreIds.some(id => hasPickerGenre(c, id, options))) return false;
  // Subjects: checked where the title's keywords are known (a watchlist
  // title's details). A discover result has none listed and was already
  // matched by TMDB.
  if (c.keyword_ids && !pickerSubjects(options.subjects).every(s => s.ids.some(k => c.keyword_ids?.includes(k)))) return false;
  const { gte, lte } = eraRange(options.era);
  if (gte && (!c.release_date || c.release_date < gte)) return false;
  if (lte && (!c.release_date || c.release_date > lte)) return false;
  if (options.minScore && (c.vote_average ?? 0) < options.minScore) return false;
  if (options.language && c.original_language && c.original_language !== options.language) return false;
  if (checkServices && options.onlyServices) {
    const wanted = new Set(providerIds);
    if (!(c.providers || []).some(p => wanted.has(p.id))) return false;
  }
  return true;
}

/**
 * Draw `count` titles, preferring ones not shown yet so "pick again" always
 * changes the answer while there is anything new to show.
 * @template {{ id: number }} T
 * @param {T[]} pool
 * @param {number} count
 * @param {{ seen?: Set<number>, rng?: () => number }} [opts]
 * @returns {T[]}
 */
export function drawFromPool(pool, count, { seen = new Set(), rng = Math.random } = {}) {
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const fresh = shuffle(pool.filter(c => !seen.has(c.id)));
  if (fresh.length >= count) return fresh.slice(0, count);
  const used = shuffle(pool.filter(c => seen.has(c.id)));
  return [...fresh, ...used].slice(0, count);
}

/** @type {Map<string, any>} keyed `${type}:${id}` */
const detailsCache = new Map();
/** Test seam. */
export const _resetPickerCache = () => { detailsCache.clear(); likeCache.clear(); _resetKeywordGenreCache(); };

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/** TV episode length: TMDB's episode_run_time is often empty now, so fall back to recent episodes. */
const tvEpisodeRuntime = (d) =>
  d.episode_run_time?.[0] ?? d.last_episode_to_air?.runtime ?? d.next_episode_to_air?.runtime ?? null;

async function slimDetails(client, type, id) {
  const key = `${type}:${id}`;
  if (detailsCache.has(key)) return detailsCache.get(key);
  try {
    const d = type === 'tv' ? await client.getTVDetails(id) : await client.getMovieDetails(id);
    if (!d) return null;
    const slim = {
      runtime: type === 'tv' ? tvEpisodeRuntime(d) : (d.runtime ?? null),
      seasons: type === 'tv' ? (d.number_of_seasons ?? null) : null,
      miniseries: type === 'tv' && d.type === 'Miniseries',
      genre_ids: (d.genres || []).map(g => g.id),
      backdrop_path: d.backdrop_path ?? null,
      release_date: (type === 'tv' ? d.first_air_date : d.release_date) ?? null,
      vote_average: d.vote_average ?? null,
      original_language: d.original_language ?? null,
      watchProviders: d['watch/providers'] ?? null,
      keyword_ids: (d.keywords?.results ?? d.keywords?.keywords ?? []).map(k => k.id),
    };
    detailsCache.set(key, slim);
    return slim;
  } catch {
    return null;
  }
}

/** Fetch details for `items` a few at a time, pacing only real network calls.
 * Smart lists reuse it for their own titles (smartLists.js). */
export async function walkDetails(client, type, items, { gapMs, until }) {
  const out = [];
  for (let i = 0; i < items.length && !until(out); i += CONCURRENCY) {
    const batch = items.slice(i, i + CONCURRENCY);
    const uncached = batch.filter(m => !detailsCache.has(`${type}:${m.id}`)).length;
    const slims = await Promise.all(batch.map(m => slimDetails(client, type, m.id)));
    batch.forEach((m, j) => out.push({ item: m, slim: slims[j] }));
    if (gapMs && uncached && i + CONCURRENCY < items.length && !until(out)) await sleep(gapMs);
  }
  return out;
}

/**
 * Watchlist titles of the chosen type that match the options, newest saves
 * first, stopping once `target` match.
 * @returns {Promise<{ pool: PickerCandidate[], exhausted: boolean }>}
 */
export async function loadWatchlistPool({
  watchlistItems, options, providerIds, region, excludeIds = new Set(),
  client = tmdb, gapMs = GAP_MS, target = POOL_TARGET,
}) {
  const type = options.mediaType;
  const saved = (watchlistItems || [])
    .filter(i => (i.media_type || 'movie') === type && i.tmdb_id && !excludeIds.has(Number(i.tmdb_id)))
    .slice()
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, WATCHLIST_DETAIL_LIMIT)
    .map(i => ({ ...i, id: Number(i.tmdb_id) }));

  const pool = [];
  const walked = await walkDetails(client, type, saved, {
    gapMs,
    until: (done) => {
      // Re-derive the match count as the walk grows; cheap for 40 rows.
      pool.length = 0;
      for (const { item, slim } of done) {
        if (!slim) continue;
        const c = {
          id: item.id,
          media_type: type,
          title: item.title,
          poster_path: item.poster_path ?? null,
          backdrop_path: slim.backdrop_path,
          release_date: slim.release_date ?? item.release_date ?? null,
          genre_ids: slim.genre_ids.length ? slim.genre_ids : (item.genre_ids || []),
          runtime: slim.runtime,
          seasons: slim.seasons,
          miniseries: slim.miniseries,
          vote_average: slim.vote_average,
          original_language: slim.original_language,
          keyword_ids: slim.keyword_ids,
          providers: regionFlatrate({ 'watch/providers': slim.watchProviders }, region)
            .filter(p => providerIds.includes(p.id)),
          onWatchlist: true,
        };
        if (matchesOptions(c, options, providerIds)) pool.push(c);
      }
      return pool.length >= target;
    },
  });
  return { pool: pool.slice(), exhausted: walked.length >= saved.length };
}

/**
 * TMDB's recommendations for the "like" title that fit the rest of the
 * request, minus watched titles. Empty when the request is for the other kind
 * of title ("a movie like Succession"): recommendations are same-kind only,
 * and the draw goes on to the wider keyword search.
 *
 * A recommendation lists its genres, date, score and language, so those are
 * checked as they are. Length, format, services, a subject and the TV moods
 * that are keywords need each title's details, fetched a few at a time and
 * only when the request asks for one of them.
 * @returns {Promise<{ pool: PickerCandidate[] }>}
 */
export async function loadLikePool({
  options, providerIds, region, excludeIds = new Set(), savedIds = new Set(),
  client = tmdb, gapMs = GAP_MS,
}) {
  const like = /** @type {PickerLikeResolved|null|undefined} */ (options.like);
  const type = options.mediaType;
  if (!like?.recs?.length || like.mediaType !== type) return { pool: [] };
  const kids = hiddenKidsGenreIds(options);
  const real = options.genreIds.filter(id => !isKeywordGenre(id));
  const allMoods = matchesAllMoods(options);
  const moodGroups = pickerMoodGroups(options);
  const { gte, lte } = eraRange(options.era);
  const date = (r) => (type === 'tv' ? r.first_air_date : r.release_date) || null;
  const base = like.recs
    .filter(r => r?.id && r.poster_path && r.id !== like.id && !excludeIds.has(r.id))
    .filter(r => !(r.genre_ids || []).some(id => kids.has(id)))
    .filter(r => (allMoods
      // Every mood: each mood made of real genres is checked here; one with a
      // keyword-backed genre waits for the details (needsDetails below).
      ? moodGroups.every(group => group.some(isKeywordGenre) || group.some(id => (r.genre_ids || []).includes(id)))
      : !real.length || real.some(id => (r.genre_ids || []).includes(id))))
    .filter(r => (!gte || (date(r) && date(r) >= gte)) && (!lte || (date(r) && date(r) <= lte)))
    .filter(r => !options.minScore || (r.vote_average ?? 0) >= options.minScore)
    .filter(r => !options.language || !r.original_language || r.original_language === options.language)
    .map(r => ({
      id: r.id,
      media_type: type,
      title: r.title ?? r.name,
      poster_path: r.poster_path,
      backdrop_path: r.backdrop_path ?? null,
      release_date: date(r),
      genre_ids: r.genre_ids || [],
      runtime: null,
      seasons: null,
      miniseries: false,
      vote_average: r.vote_average ?? null,
      providers: [],
      onWatchlist: savedIds.has(r.id),
    }));
  const needsDetails = options.onlyServices || formatNeedsDetails(options) || pickerSubjects(options.subjects).length > 0
    || options.genreIds.some(isKeywordGenre) || (type === 'tv' ? options.maxEpisodeRuntime : options.maxRuntime) != null;
  if (!needsDetails) return { pool: base };

  const fits = (done) => done.filter(d => d.slim).map(({ item, slim }) => ({
    ...item,
    backdrop_path: slim.backdrop_path ?? item.backdrop_path,
    genre_ids: slim.genre_ids.length ? slim.genre_ids : item.genre_ids,
    runtime: slim.runtime,
    seasons: slim.seasons,
    miniseries: slim.miniseries,
    original_language: slim.original_language,
    keyword_ids: slim.keyword_ids,
    providers: regionFlatrate({ 'watch/providers': slim.watchProviders }, region).filter(p => providerIds.includes(p.id)),
  })).filter(c => matchesOptions(c, options, providerIds));
  const walked = await walkDetails(client, type, base, { gapMs, until: (done) => fits(done).length >= POOL_TARGET });
  return { pool: fits(walked) };
}

/**
 * One discover page for the options, minus watched titles. For season-count
 * formats, checks details for up to SEASON_CHECK_LIMIT results.
 * @returns {Promise<{ pool: PickerCandidate[], totalPages: number, totalResults: number }>}
 */
export async function loadDiscoverPage({
  options: asked, providerIds, region, page = 1, excludeIds = new Set(), savedIds = new Set(),
  client = tmdb, gapMs = GAP_MS,
}) {
  const options = asked;
  const type = options.mediaType;
  const fetchPage = type === 'tv' ? client.discoverTV : client.discoverMovies;
  // Real genres and keyword-backed ones are separate queries, merged: TMDB
  // would AND with_genres and with_keywords, but the viewer asked for either.
  const real = options.genreIds.filter(id => !isKeywordGenre(id));
  const keyword = options.genreIds.filter(isKeywordGenre);
  /** @type {Array<PickerOptions & { andKeywordId?: number }>} */
  let queries = keyword.length && real.length
    ? [{ ...options, genreIds: real }, { ...options, genreIds: keyword }]
    : [options];
  // A typed subject beside a keyword-backed mood ("a scary show about zoos").
  // with_keywords is one list, all AND or all OR, and this needs both: the
  // subject AND any of the mood's keywords. So the mood's query becomes one
  // per keyword, each "subject AND that keyword", merged like the rest.
  if (keyword.length && pickerSubjects(options.subjects).length) {
    const moodQuery = { ...options, genreIds: keyword };
    queries = [
      ...(real.length ? [{ ...options, genreIds: real }] : []),
      ...keywordIdsFor(moodQuery).slice(0, SUBJECT_MOOD_QUERIES).map(id => ({ ...moodQuery, andKeywordId: id })),
    ];
    // TMDB has no keyword for the mood: it matches nothing, as below.
    if (!queries.length) queries = [moodQuery];
  }
  // Every mood ("funny animated"): one search per way of taking a genre from
  // each mood, each requiring all of its genres, merged. Replaces the splits
  // above, which are for "any of them".
  if (matchesAllMoods(options)) {
    queries = moodPairings(pickerMoodGroups(options)).slice(0, ALL_MOODS_QUERIES).map(genreIds => ({ ...options, genreIds }));
  }
  const pages = await Promise.all(queries.map(async (q) => {
    const kw = q.genreIds.filter(isKeywordGenre);
    // A keyword genre TMDB has no keyword for matches nothing, rather than
    // dropping the filter and returning everything.
    if (kw.length && !keywordIdsFor(q).length) return { results: [], total_pages: 0, kwGenres: kw };
    const res = await fetchPage(discoverParams(q, { providerIds, region, page, andKeywordId: q.andKeywordId })).catch(() => null);
    if (!res) throw new Error('Could not load titles from TMDB');
    return { ...res, kwGenres: kw };
  }));
  const seenIds = new Set();
  const results = pages.flatMap(p => (p.results ?? []).map(r => ({ ...r, kwGenres: p.kwGenres })))
    .filter(r => r?.id && !seenIds.has(r.id) && seenIds.add(r.id));
  const kids = hiddenKidsGenreIds(options);
  let pool = results
    .filter(r => !(r.genre_ids || []).some(id => kids.has(id)))
    // Never the title they asked for more like.
    .filter(r => r?.id && r.poster_path && !excludeIds.has(r.id) && !(options.like?.id === r.id && options.like.mediaType === type))
    .map(r => ({
      id: r.id,
      media_type: type,
      title: r.title ?? r.name,
      poster_path: r.poster_path,
      backdrop_path: r.backdrop_path ?? null,
      release_date: (type === 'tv' ? r.first_air_date : r.release_date) ?? null,
      genre_ids: r.genre_ids || [],
      runtime: null,
      seasons: null,
      miniseries: type === 'tv' && options.tvFormat === 'miniseries',
      vote_average: r.vote_average ?? null,
      providers: [],
      onWatchlist: savedIds.has(r.id),
      // From a keyword query, so it matches those genres by construction.
      kw_genres: r.kwGenres,
    }));

  if (formatNeedsDetails(options)) {
    const checked = await walkDetails(client, type, pool.slice(0, SEASON_CHECK_LIMIT), {
      gapMs,
      until: (done) => done.filter(d => d.slim && matchesOptions(
        { ...d.item, seasons: d.slim.seasons, runtime: d.slim.runtime ?? d.item.runtime }, options, providerIds, { checkServices: false },
      )).length >= POOL_TARGET,
    });
    pool = checked
      .filter(d => d.slim)
      .map(d => ({ ...d.item, seasons: d.slim.seasons, runtime: d.slim.runtime, miniseries: d.slim.miniseries }))
      .filter(c => matchesOptions(c, options, providerIds, { checkServices: false }));
  }
  return {
    pool,
    totalPages: Math.min(Math.max(1, ...pages.map(p => p.total_pages ?? 1)), 500),
    // What TMDB reports for the query, for smart lists' live count. Two merged
    // queries (genres and keyword genres) can overlap, so this is an upper bound.
    totalResults: pages.reduce((n, p) => n + (Number(p.total_results) || 0), 0),
  };
}

/** Title ids the viewer has already watched, per type, so the picker does not suggest them. */
export async function loadWatchedIds(userId, client = supabase) {
  const out = { movie: new Set(), tv: new Set() };
  const pageSize = 1000;
  for (let from = 0;; from += pageSize) {
    const { data, error } = await client
      .from('history')
      .select('tmdb_id, media_type')
      .eq('user_id', userId)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    for (const r of data || []) (r.media_type === 'tv' ? out.tv : out.movie).add(Number(r.tmdb_id));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

/**
 * @typedef {{
 *   getItem: (key: string) => string|null|Promise<string|null>,
 *   setItem: (key: string, value: string) => unknown,
 *   removeItem: (key: string) => unknown,
 * }} PickerStorage
 */

/**
 * The tonight_picks_drawn payload. Shapes of the request, never the genre ids
 * themselves: enough to see which setups come back empty, without mirroring
 * the viewer's taste into analytics.
 * @param {any} options picker options
 * @param {{ mode: string, resultCount: number, reroll: boolean, hasServices: boolean }} draw
 */
export function pickerDrawPayload(options, { mode, resultCount, reroll, hasServices }) {
  return {
    mode,
    media_type: options.mediaType,
    result_count: resultCount,
    reroll,
    only_watchlist: !!options.onlyWatchlist,
    only_services: !!(options.onlyServices && hasServices),
    genre_count: options.genreIds?.length ?? 0,
    // A typed subject ("about zoos"): how many, never the words.
    subject_count: pickerSubjects(options.subjects).length,
    // "Like Succession" was part of the request. Never the title.
    has_like: !!pickerLike(options.like),
    // The card's one-of rows (Nov 16), so their use can be counted.
    min_score: options.minScore ?? null,
    max_minutes: (options.mediaType === 'tv' ? options.maxEpisodeRuntime : options.maxRuntime) ?? null,
    era: options.era ?? 'any',
  };
}

/**
 * State for the picker: the request's options and the picks drawn for them.
 * The genre catalog loads straight away, but title discovery and details
 * requests wait until go(). `enabled` (Premium) only decides whether a search
 * can be saved on the device; how many requests an account may make a day is
 * counted on the server (useDescribeSearch.js), not here.
 * @param {{
 *   enabled: boolean,
 *   storage?: PickerStorage|null,
 *   userId?: string|null,
 *   watchlistItems: any[],
 *   watchlistReady?: boolean,
 *   streamingProviders: any[]|null|undefined,
 *   region: string,
 * }} opts
 */
export function useTonightPicker({ enabled, storage = null, userId, watchlistItems, watchlistReady = true, streamingProviders, region }) {
  const providerIds = useMemo(() => pickerProviderIds(streamingProviders), [streamingProviders]);
  const hasServices = providerIds.length > 0;

  const [options, setOptions] = useState(() => defaultPickerOptions({ hasServices }));
  const [phase, setPhase] = useState(/** @type {'setup'|'locked'|'spinning'|'results'|'empty'|'error'} */ ('setup'));
  const [mode, setMode] = useState(/** @type {'five'|'surprise'} */ ('five'));
  const [step, setStep] = useState(0);
  const [results, setResults] = useState(/** @type {PickerCandidate[]} */ ([]));
  const [resultsOwner, setResultsOwner] = useState(/** @type {string|null|undefined} */ (userId));
  const [canSpinAgain, setCanSpinAgain] = useState(false);
  const [catalog, setCatalog] = useState(/** @type {{ movie: any[], tv: any[] }} */ ({ movie: [], tv: [] }));

  const hasWatchlist = (watchlistItems || []).some(i => (i.media_type || 'movie') === options.mediaType);

  // The pool for the current options, plus what has been shown from it.
  const run = useRef({ key: '', pool: [], seen: new Set(), page: 0, totalPages: 1, target: 0, exhausted: false });
  const drawVersion = useRef(0);
  const watched = useRef(/** @type {{ userId: string|null|undefined, ids: { movie: Set<number>, tv: Set<number> } }|null} */ (null));
  const watchlistKey = useMemo(() => (watchlistItems || [])
    .map(item => `${item.media_type || 'movie'}:${item.tmdb_id || ''}:${item.created_at || ''}`)
    .sort()
    .join('|'), [watchlistItems]);

  // Services can load after the first render; default the box on once they do.
  const servicesDefaulted = useRef(hasServices);
  useEffect(() => {
    if (hasServices && !servicesDefaulted.current) {
      servicesDefaulted.current = true;
      setOptions(o => ({ ...o, onlyServices: true }));
    }
  }, [hasServices]);

  // Free viewers answer the questions too, so the genre list loads for everyone.
  useEffect(() => {
    let alive = true;
    tmdb.getGenreCatalog()
      .then(c => { if (alive && c) setCatalog({ movie: c.movie ?? [], tv: c.tv ?? [] }); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // What comes back on open, once per viewer: answers kept from the upgrade
  // pop-up win (with Premium, `resume` then draws them; see the effect after
  // go()); otherwise the page as it was left, if that was recent. Saved
  // searches load alongside.
  const storageKey = savedRequestKey(userId);
  const sessionKey = pickerSessionKey(userId);
  const savedKey = savedSearchesKey(userId);
  const [resume, setResume] = useState(/** @type {'five'|'surprise'|null} */ (null));
  const [restoredKey, setRestoredKey] = useState(/** @type {string|null} */ (storage ? null : storageKey));
  const [saved, setSaved] = useState(/** @type {SavedSearch[]} */ ([]));
  // Picks already on screen when a session or saved search opens, so the
  // next Regenerate shows something new.
  const restoredSeen = useRef(/** @type {number[]} */ ([]));
  useEffect(() => {
    if (!storage) return undefined;
    let alive = true;
    const get = (key) => Promise.resolve().then(() => storage.getItem(key)).catch(() => null);
    Promise.all([get(storageKey), get(sessionKey), get(savedKey)]).then(([requestValue, sessionValue, savedValue]) => {
      if (!alive) return;
      setSaved(parseSavedSearches(savedValue));
      const request = parseSavedRequest(requestValue);
      const session = request ? null : parseSession(sessionValue);
      if (!request && requestValue != null) Promise.resolve(storage.removeItem(storageKey)).catch(() => {});
      if (request) {
        servicesDefaulted.current = true;
        setOptions(request.options);
        setStep(request.step);
        setMode(request.mode);
        setResume(request.mode);
      } else if (session) {
        servicesDefaulted.current = true;
        setOptions(session.options);
        setStep(session.step);
        setMode(session.mode);
        setResults(session.results);
        setCanSpinAgain(session.canSpinAgain);
        setResultsOwner(userId);
        setPhase(session.phase);
        restoredSeen.current = session.results.map(r => r.id);
      }
      setRestoredKey(storageKey);
    });
    return () => { alive = false; };
  }, [storage, storageKey, sessionKey, savedKey, userId]);

  const genres = useMemo(() => pickerGenres(catalog, options), [catalog, options]);

  const setOption = useCallback((key, value) => setOptions(o => {
    const next = { ...o, [key]: value };
    // Genre ids differ between the movie and TV catalogs.
    if (key === 'mediaType' && value !== o.mediaType) next.genreIds = [];
    // Drop any kids/family genre the viewer had picked before hiding them.
    if (key === 'hideKids' && value) next.genreIds = o.genreIds.filter(id => !KIDS_GENRE_IDS.has(id));
    return next;
  }), []);
  // A tapped genre means "or this", so a typed "every mood" ends here.
  const toggleGenre = useCallback((id) => setOptions(({ allMoods: _allMoods, ...o }) => ({
    ...o,
    genreIds: o.genreIds.includes(id) ? o.genreIds.filter(g => g !== id) : [...o.genreIds, id],
  })), []);

  const draw = useCallback(async (nextMode) => {
    const count = PICKER_MODES[nextMode];
    // A service named in a typed sentence ("on Netflix") stands in for the
    // viewer's own: the same filter, with that service's ids.
    const service = pickerService(options.service);
    const ids = service ? service.ids : providerIds;
    const opts = {
      ...options,
      onlyServices: service ? true : options.onlyServices && hasServices,
      onlyWatchlist: options.onlyWatchlist,
    };
    const key = JSON.stringify([userId, opts, region, watchlistKey]);
    if (opts.genreIds.some(isKeywordGenre)) opts.keywordGenres = await resolveKeywordGenres(opts.genreIds);
    if (opts.like) opts.like = await resolvePickerLike(opts.like);
    if (run.current.key !== key) {
      run.current = { key, pool: [], seen: new Set(restoredSeen.current), page: 0, totalPages: 1, target: 0, exhausted: false, likeLoaded: false, partial: null };
      restoredSeen.current = [];
    }
    const cur = run.current;
    if (!watched.current || watched.current.userId !== userId) {
      watched.current = {
        userId,
        ids: userId ? await loadWatchedIds(userId) : { movie: new Set(), tv: new Set() },
      };
    }
    const excludeIds = watched.current.ids[opts.mediaType];
    const savedIds = new Set((watchlistItems || [])
      .filter(i => (i.media_type || 'movie') === opts.mediaType)
      .map(i => Number(i.tmdb_id)));

    // Grow a pool only when there is not enough new to show. Tight filters
    // can come back thin from one page, so keep fetching (up to a cap) to
    // fill every slot before settling for fewer.
    const grow = async (state, o, unseen, want) => {
      for (let tries = 0; unseen() < want && tries < MAX_FETCHES_PER_DRAW; tries++) {
        if (o.onlyWatchlist) {
          if (state.exhausted) break;
          state.target += POOL_TARGET;
          const { pool, exhausted } = await loadWatchlistPool({
            watchlistItems, options: o, providerIds: ids, region, excludeIds, target: state.target,
          });
          state.pool = pool;
          state.exhausted = exhausted;
        } else {
          // "Like Succession": TMDB's recommendations for it first. Only when
          // they run short does the draw widen to titles sharing its keywords,
          // and never to a search with nothing of the title in it.
          if (o.like && !state.likeLoaded) {
            state.likeLoaded = true;
            const { pool } = await loadLikePool({ options: o, providerIds: ids, region, excludeIds, savedIds });
            state.pool = pool;
            continue;
          }
          if (o.like && !likeCanWiden(o)) { state.totalPages = state.page; break; }
          if (state.page >= state.totalPages) break;
          state.page += 1;
          const { pool, totalPages } = await loadDiscoverPage({
            options: o, providerIds: ids, region, page: state.page, excludeIds, savedIds,
          });
          const have = new Set(state.pool.map(c => c.id));
          state.pool = [...state.pool, ...pool.filter(c => !have.has(c.id))];
          state.totalPages = totalPages;
        }
      }
    };
    const moreIn = (state) => (opts.onlyWatchlist ? !state.exhausted : state.page < state.totalPages);

    await grow(cur, opts, () => cur.pool.filter(c => !cur.seen.has(c.id)).length, count);
    let picked = drawFromPool(cur.pool, count, { seen: cur.seen });
    let more = cur.pool.length > picked.length || moreIn(cur);

    // Every mood was asked for and too few titles have them all: the ones
    // that do come first, then titles with the most of them, so the page is
    // never empty while something matches part of the request.
    if (picked.length < count && matchesAllMoods(opts)) {
      cur.partial ??= { pool: [], page: 0, totalPages: 1, target: 0, exhausted: false, likeLoaded: false };
      const part = cur.partial;
      const whole = new Set(cur.pool.map(c => c.id));
      const extra = () => part.pool.filter(c => !whole.has(c.id));
      const need = count - picked.length;
      await grow(part, { ...opts, allMoods: false }, () => extra().filter(c => !cur.seen.has(c.id)).length, need);
      const fill = rankPartialMatches(extra(), opts, { seen: cur.seen }).slice(0, need);
      picked = [...picked, ...fill];
      more = cur.pool.length + extra().length > picked.length || moreIn(cur) || moreIn(part);
    }
    picked.forEach(c => cur.seen.add(c.id));
    // Regenerate is only worth offering if it can show something different.
    return { picked, canSpinAgain: more };
  }, [options, hasServices, region, userId, watchlistItems, watchlistKey, providerIds]);

  const report = useCallback((action, props = {}) => {
    try { getConfig().onTonightPicker?.({ action, ...props }); } catch { /* analytics is best-effort */ }
  }, []);

  // `reroll` marks the Regenerate button, so a first draw and "show me
  // others" are separable; everything else about the draw is identical.
  const go = useCallback(async (nextMode = 'five', { reroll = false } = {}) => {
    // Who may draw, and how often, is not decided here: the daily allowance
    // is counted on the account (useDescribeSearch.js, record_search_request)
    // before a request reaches go().
    const version = ++drawVersion.current;
    setMode(nextMode);
    setResume(null);
    if (storage) Promise.resolve(storage.removeItem(storageKey)).catch(() => {});
    setResultsOwner(userId);
    setPhase('spinning');
    const started = Date.now();
    let picked = [];
    let more = false;
    let failed = false;
    let failure = null;
    try {
      ({ picked, canSpinAgain: more } = await draw(nextMode));
    } catch (e) {
      failed = true;
      failure = e;
    }
    const wait = PICKER_MIN_SPIN_MS - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    if (version !== drawVersion.current) return;
    setResults(picked);
    setCanSpinAgain(more);
    setPhase(failed ? 'error' : picked.length ? 'results' : 'empty');
    if (failed) {
      reportLoadFailure(FAILED_LOADS.TONIGHT_PICKS, failure);
    } else {
      report('drawn', pickerDrawPayload(options, { mode: nextMode, resultCount: picked.length, reroll, hasServices }));
    }
  }, [draw, storage, storageKey, options, userId, report, hasServices]);

  // Back from upgrading with a kept request: draw it without another tap.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-off draw once storage and the Premium check agree
    if (canResumePicker({ enabled, mode: resume, onlyWatchlist: options.onlyWatchlist, watchlistReady })) go(resume);
  }, [enabled, resume, options.onlyWatchlist, watchlistReady, go]);

  // Keep the page as it is for PICKER_SESSION_TTL_MS, rewritten on every
  // change, but only once the stored copy has been read back.
  useEffect(() => {
    if (!storage || restoredKey !== storageKey || phase === 'spinning') return;
    // Never file another viewer's picks under this viewer's key.
    const owns = resultsOwner === userId;
    const session = { options, step, mode, phase: owns ? phase : 'setup', results: owns ? results : [], canSpinAgain: owns && canSpinAgain };
    Promise.resolve(storage.setItem(sessionKey, serialiseSession(session))).catch(() => {});
  }, [storage, restoredKey, storageKey, sessionKey, options, step, phase, mode, results, canSpinAgain, resultsOwner, userId]);

  const writeSaved = useCallback((next) => {
    setSaved(next);
    if (storage) Promise.resolve(storage.setItem(savedKey, serialiseSavedSearches(next))).catch(() => {});
  }, [storage, savedKey]);

  // A whole request set in one go, then drawn: a typed sentence
  // (pickerFromText.js). go() draws the options it closed over, so the draw
  // waits for the render that has the new ones. The mode sits in a ref until
  // then; `next` is always a new object, so that render always comes.
  const requested = useRef(/** @type {'five'|'surprise'|null} */ (null));
  const applyRequest = useCallback((/** @type {PickerOptions} */ next, /** @type {'five'|'surprise'} */ nextMode = 'five') => {
    servicesDefaulted.current = true;
    requested.current = nextMode;
    setOptions({ ...next });
  }, []);
  useEffect(() => {
    const nextMode = requested.current;
    if (!nextMode) return;
    requested.current = null;
    go(nextMode);
  }, [options, go]);

  const spinAgain = useCallback(() => go(mode, { reroll: true }), [go, mode]);
  const backToOptions = useCallback(() => setPhase('setup'), []);
  const goToStep = useCallback((i) => {
    setStep(Math.max(0, Math.min(PICKER_STEPS.length - 1, i)));
    setPhase('setup');
  }, []);
  const nextStep = useCallback(() => setStep(i => Math.min(PICKER_STEPS.length - 1, i + 1)), []);
  const prevStep = useCallback(() => setStep(i => Math.max(0, i - 1)), []);

  const sentence = useMemo(() => pickerSentence(options, { genres, hasServices }), [options, genres, hasServices]);

  const visibleResults = useMemo(() => (resultsOwner === userId ? results : []), [resultsOwner, userId, results]);
  const savedSig = useMemo(() => new Set(saved.map(i => savedSearchSignature(i.results))), [saved]);
  const isSaved = visibleResults.length > 0 && savedSig.has(savedSearchSignature(visibleResults));
  const saveSearch = useCallback(() => {
    if (!enabled || !visibleResults.length) return;
    writeSaved(addSavedSearch(saved, { label: savedSearchLabel(sentence), options, mode, results: visibleResults }));
    report('search_saved', { mode, result_count: visibleResults.length });
  }, [enabled, visibleResults, saved, sentence, options, mode, writeSaved, report]);
  const removeSavedSearch = useCallback((id) => writeSaved(saved.filter(i => i.id !== id)), [saved, writeSaved]);
  // The results' Save button: saves, or un-saves picks already saved.
  const toggleSaveSearch = useCallback(() => {
    if (!isSaved) { saveSearch(); return; }
    const sig = savedSearchSignature(visibleResults);
    writeSaved(saved.filter(i => savedSearchSignature(i.results) !== sig));
  }, [isSaved, saveSearch, visibleResults, saved, writeSaved]);
  const openSavedSearch = useCallback((id) => {
    const item = saved.find(i => i.id === id);
    if (!item || !enabled) return;
    drawVersion.current += 1;
    servicesDefaulted.current = true;
    setOptions(item.options);
    setStep(PICKER_STEPS.length - 1);
    setMode(item.mode);
    setResults(item.results);
    setCanSpinAgain(true);
    setResultsOwner(userId);
    setPhase('results');
    run.current = { ...run.current, key: '' };
    restoredSeen.current = item.results.map(r => r.id);
    report('saved_search_opened', { mode: item.mode, result_count: item.results.length });
  }, [saved, enabled, userId, report]);
  // Call from the result card's open handler. The panel opening is each app's
  // job; knowing it came from a pick, and which one, is the picker's.
  const openPick = useCallback((item) => {
    const index = visibleResults.findIndex(r => r.id === item?.id);
    report('opened', {
      tmdb_id: item?.id,
      media_type: item?.media_type || options.mediaType,
      mode,
      position: index + 1 || undefined,
    });
  }, [visibleResults, options.mediaType, mode, report]);
  const filtersSummary = useMemo(() => pickerFiltersSummary(options, { hasServices }), [options, hasServices]);
  const answers = useMemo(() => pickerAnswers(options, { genres }), [options, genres]);

  const visible = visiblePickerState({ enabled: true, phase, resultsOwner, userId, results, canSpinAgain });
  // The top pick's reason and where to watch (Nov 19). Providers load once per
  // pick; a pick from the watchlist pool already carries the viewer's own.
  const top = visible.phase === 'results' ? visible.results[0] ?? null : null;
  const topReason = useMemo(() => (top ? pickReason(top, options, { genres }) : null), [top, options, genres]);
  const [topProviders, setTopProviders] = useState(/** @type {{ id: number|null, providers: Array<{id: number, name: string, logo_path: string|null}>|null }} */ ({ id: null, providers: null }));
  const topKey = top ? `${top.media_type}:${top.id}` : null;
  useEffect(() => {
    if (!top) return undefined;
    let live = true;
    loadPickProviders(top, { region, providerIds })
      .then(providers => { if (live) setTopProviders({ id: topKey, providers: providers ?? [] }); })
      .catch(() => { if (live) setTopProviders({ id: topKey, providers: null }); });
    return () => { live = false; };
    // topKey stands in for top: a new array from a re-render is the same pick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topKey, region, providerIds]);
  const topWhere = topProviders.id === topKey ? pickWhereToWatch(topProviders.providers) : null;

  return {
    options, setOption, toggleGenre, genres,
    hasServices, hasWatchlist,
    phase: visible.phase,
    mode, results: visible.results, canSpinAgain: visible.canSpinAgain,
    step, goToStep, nextStep, prevStep,
    sentence, filtersSummary, answers,
    topReason, topWhere,
    go, applyRequest, spinAgain, backToOptions, openPick,
    // Saving a search is Premium.
    canSave: enabled,
    savedSearches: enabled ? saved : [], isSaved, toggleSaveSearch, removeSavedSearch, openSavedSearch,
  };
}

/**
 * The meta line under a Just Decide result: year, then the show's format or
 * season count, runtime (per episode for a show) and score. Web and mobile
 * both render it on the top pick and on each card.
 *
 * @param {{ media_type?: string, release_date?: string | null, miniseries?: boolean, seasons?: number | null, runtime?: number | null, vote_average?: number | null }} item
 * @returns {string}
 */
export function pickResultMeta(item) {
  const T = TONIGHT_PICKER;
  const tv = item.media_type === 'tv';
  return [
    (item.release_date || '').slice(0, 4),
    tv && item.miniseries ? T.miniseries : null,
    tv && !item.miniseries && item.seasons ? T.seasons(item.seasons) : null,
    item.runtime ? (tv ? T.episodeMinutes(item.runtime) : T.minutes(item.runtime)) : null,
    item.vote_average ? T.score10(item.vote_average) : null,
  ].filter(Boolean).join(' · ');
}
