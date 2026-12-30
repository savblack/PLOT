// Stage B Home (Figma "Stage B / Home", Dec 2026): the rules behind the new
// Home for web and iPhone. Everything here is pure so both apps derive the
// same screen from the same data. It only runs.
//
// Home has three faces:
//   - 'skipped'   a new account that added nothing in Pick 5
//   - 'new'       a new account still working through "Get set up"
//   - 'returning' everyone else: greeting, Up next, For You, Out this week
//
// "Get set up" replaces the old onboarding services step. Its three steps
// tick from real data (titles saved, services chosen, alerts on), never from
// a tap on the card.

import { pickKind } from './onboardingPick5.js';
import { continueShelf, libraryCard, releaseDay } from './mediaShelves.js';
import { statusLabel } from './mediaCatalog.js';
import { CATALOG_SEARCH } from './copy/searchPalette.js';
import { DISCOVER_VIEW } from './copy/discoverView.js';
import { HOME_STAGE_B } from './copy/homeStageB.js';
import { MEDIA } from './copy/media.js';
import { hidesTrackControls, typeGroupFor } from './freeType.js';

/** @typedef {'titles' | 'services' | 'alerts'} HomeSetupStepId */

/** Order on the card. */
export const HOME_SETUP_STEP_IDS = /** @type {const} */ (['titles', 'services', 'alerts']);

// The first step has no number (Savannah, 27 Dec 2026): one title, book or
// game ticks it, the same rule onboarding's Continue follows. It asked for five before.

/** Rows in Up next. */
export const HOME_UP_NEXT_LIMIT = 3;
/**
 * Rows in Up next when someone has both a show and a book, game or anime
 * under way, so neither pushes the other out.
 */
export const HOME_UP_NEXT_MIXED_LIMIT = 4;

/**
 * Per account, per device: whether the person closed the card. Like
 * finishingTouches.js, this module owns the key and the encoding; web reads
 * localStorage, mobile reads AsyncStorage.
 * @param {string} userId
 */
export function homeSetupKey(userId) {
  return `plot.homeSetup.${userId}`;
}

/**
 * @typedef {object} HomeSetupState
 * @property {boolean} dismissed the X on the card was pressed
 */

/**
 * @param {string | null | undefined} value
 * @returns {HomeSetupState}
 */
export function parseHomeSetup(value) {
  if (!value) return { dismissed: false };
  try {
    return { dismissed: JSON.parse(value)?.dismissed === true };
  } catch {
    return { dismissed: false };
  }
}

/** @param {HomeSetupState} state */
export function serialiseHomeSetup(state) {
  return JSON.stringify({ dismissed: state.dismissed === true });
}

/**
 * @typedef {object} HomeSetupStep
 * @property {HomeSetupStepId} id
 * @property {number} number 1-based position on the card
 * @property {boolean} done
 * @property {boolean} current the first step still to do
 */

/**
 * @param {{ titlesCount?: number, servicesCount?: number, alertsOn?: boolean, servicesStep?: boolean }} signals
 *   titlesCount: titles saved, being watched or logged, books and games included. servicesCount:
 *   streaming services on the profile. alertsOn: alerts reach this person. servicesStep: false
 *   where picking services is asked somewhere else (iPhone asks on the Top 10 chart;
 *   Savannah, 27 Dec 2026), so the card has two steps.
 * @returns {{ steps: HomeSetupStep[], doneCount: number, total: number, allDone: boolean, titlesCount: number }}
 */
export function deriveHomeSetup({ titlesCount = 0, servicesCount = 0, alertsOn = false, servicesStep = true } = {}) {
  const count = Math.max(0, Math.floor(Number(titlesCount) || 0));
  /** @type {Record<HomeSetupStepId, boolean>} */
  const done = {
    titles: count > 0,
    services: Number(servicesCount) > 0,
    alerts: alertsOn === true,
  };
  const ids = servicesStep ? HOME_SETUP_STEP_IDS : HOME_SETUP_STEP_IDS.filter(id => id !== 'services');
  const firstOpen = ids.find(id => !done[id]);
  const steps = ids.map((id, i) => ({ id, number: i + 1, done: done[id], current: id === firstOpen }));
  const doneCount = steps.filter(s => s.done).length;
  return { steps, doneCount, total: steps.length, allDone: doneCount === steps.length, titlesCount: count };
}

/**
 * Which Home someone sees. The card decides: while it is showing they are
 * new, and with nothing added yet they are on the 'skipped' face.
 *
 * `readOnly`: movies and TV are read-only on their free plan (freeType.js
 * screenReadOnly). The card and the save-from-the-shelf rail are all about
 * adding titles, which the database would refuse, so they get the returning
 * Home instead.
 * @param {{ setup: { allDone: boolean }, state: HomeSetupState, titlesCount?: number, readOnly?: boolean }} input
 * @returns {'skipped' | 'new' | 'returning'}
 */
export function homeStageBMode({ setup, state, titlesCount = 0, readOnly = false }) {
  if (readOnly || setup.allDone || state?.dismissed) return 'returning';
  return Number(titlesCount) > 0 ? 'new' : 'skipped';
}

/**
 * Titles someone has in Plot, counted once each across the three lists.
 * @param {...(Array<{ tmdb_id?: number, id?: number, media_type?: string }> | null | undefined)} lists
 */
export function countOwnTitles(...lists) {
  const seen = new Set();
  for (const list of lists) {
    for (const row of list ?? []) {
      const id = Number(row?.tmdb_id ?? row?.id);
      if (!Number.isFinite(id) || id === 0) continue;
      seen.add(`${row?.media_type === 'movie' ? 'movie' : 'tv'}:${id}`);
    }
  }
  return seen.size;
}

/** "2h 46m", "58m". Empty when there is no runtime. @param {number | null | undefined} minutes */
export function runtimeLabel(minutes) {
  const total = Math.round(Number(minutes) || 0);
  if (total < 1) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * @typedef {object} HomeUpNextRow
 * @property {string} key
 * @property {number} tmdbId
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind the label on the eyebrow
 * @property {string} title
 * @property {string | null} posterPath
 * @property {number | null} season the episode the check marks (shows being watched)
 * @property {number | null} episode
 * @property {number | null} runtime minutes, movies only, when known
 * @property {number} progress 0 to 1
 * @property {'watching' | 'saved'} source
 */

/**
 * Up next: the shows someone is partway through (an episode out and
 * unwatched) first, then titles saved and not started, newest save first.
 * A title never appears twice.
 *
 * @param {{
 *   continueItems?: import('./continueWatching.js').ContinueItem[],
 *   watching?: Array<{ tmdb_id: number }>,
 *   watchlist?: any[],
 *   kindById?: Map<number, 'tv' | 'anime'>,
 *   limit?: number,
 * }} input `kindById` lets the caller label a show being watched as anime
 *   when it holds the details; without it a show is TV.
 * @returns {HomeUpNextRow[]}
 */
export function homeUpNextRows({ continueItems = [], watching = [], watchlist = [], kindById, limit = HOME_UP_NEXT_LIMIT } = {}) {
  /** @type {HomeUpNextRow[]} */
  const rows = [];
  const taken = new Set();
  for (const item of continueItems) {
    if (rows.length >= limit) return rows;
    const key = `tv:${item.tmdbId}`;
    if (taken.has(key)) continue;
    taken.add(key);
    rows.push({
      key,
      tmdbId: item.tmdbId,
      mediaType: 'tv',
      kind: kindById?.get(item.tmdbId) ?? 'tv',
      title: item.title,
      posterPath: item.posterPath ?? null,
      season: item.season,
      episode: item.episode,
      runtime: null,
      progress: item.progress,
      source: 'watching',
    });
  }
  // A show being watched with nothing new out is not "saved and not started".
  for (const row of watching) taken.add(`tv:${Number(row?.tmdb_id)}`);
  for (const item of watchlist) {
    if (rows.length >= limit) break;
    const tmdbId = Number(item?.tmdb_id ?? item?.id);
    const mediaType = item?.media_type === 'movie' ? 'movie' : 'tv';
    const key = `${mediaType}:${tmdbId}`;
    if (!Number.isFinite(tmdbId) || tmdbId === 0 || taken.has(key)) continue;
    taken.add(key);
    rows.push({
      key,
      tmdbId,
      mediaType,
      kind: pickKind({ ...item, media_type: mediaType }),
      title: item.title || item.name || '',
      posterPath: item.poster_path ?? null,
      // A saved show starts at its first episode.
      season: mediaType === 'tv' ? 1 : null,
      episode: mediaType === 'tv' ? 1 : null,
      runtime: mediaType === 'movie' && Number(item.runtime) > 0 ? Number(item.runtime) : null,
      progress: 0,
      source: 'saved',
    });
  }
  return rows;
}

/**
 * The title "Because you saved …" names: the newest saved show, else the
 * newest saved title of any kind. Null with nothing saved.
 * @param {any[]} watchlist newest first
 * @returns {{ id: number, media_type: 'movie' | 'tv', title: string } | null}
 */
export function savedSeed(watchlist) {
  const rows = (watchlist ?? []).filter(item => { const id = Number(item?.tmdb_id ?? item?.id); return Number.isFinite(id) && id !== 0; });
  const pick = rows.find(item => item.media_type === 'tv') ?? rows[0];
  if (!pick) return null;
  return {
    id: Number(pick.tmdb_id ?? pick.id),
    media_type: pick.media_type === 'movie' ? 'movie' : 'tv',
    title: pick.title || pick.name || '',
  };
}

/**
 * Titles for a "save more" rail: TMDB results minus what someone already has,
 * each stamped with a media type and limited to posters worth showing.
 * @param {any[]} results TMDB list results
 * @param {{ owned?: Set<string>, fallbackType?: 'movie' | 'tv', limit?: number }} [opts]
 *   `owned` holds `${media_type}:${id}` keys (recommendations.js recKey).
 */
export function railTitles(results, { owned = new Set(), fallbackType = 'tv', limit = 12 } = {}) {
  const out = [];
  const seen = new Set();
  for (const item of results ?? []) {
    const mediaType = item?.media_type === 'movie' || item?.media_type === 'tv' ? item.media_type : fallbackType;
    const id = Number(item?.id);
    const key = `${mediaType}:${id}`;
    if (!Number.isFinite(id) || id === 0 || seen.has(key) || owned.has(key) || !item.poster_path) continue;
    seen.add(key);
    out.push({ ...item, id, media_type: mediaType, title: item.title || item.name || '' });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The names in "On Max, Netflix and Apple TV+": up to three of someone's
 * services, in their saved order.
 * @param {Array<{ provider_name?: string, name?: string } | string>} services
 * @param {number} [limit]
 * @returns {string[]}
 */
export function serviceNames(services, limit = 3) {
  const names = [];
  for (const s of services ?? []) {
    const name = typeof s === 'string' ? s : s?.provider_name || s?.name;
    if (name && !names.includes(name)) names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD plus days, in plain calendar arithmetic. @param {string} dateStr @param {number} days */
function addDays(dateStr, days) {
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(t)) return dateStr;
  return new Date(t + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * "Thu" for a YYYY-MM-DD date. Parsed as a plain calendar day, so the viewer's
 * time zone cannot move it.
 * @param {string} dateStr
 * @param {string} [locale]
 */
export function weekdayShort(dateStr, locale = 'en-US') {
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' });
}

/**
 * @typedef {object} HomeReleaseCard
 * @property {string} key
 * @property {number} tmdbId
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind
 * @property {string} title
 * @property {string | null} posterPath
 * @property {string} label the calendar's own label ("S6 E3", "Streaming")
 * @property {string} date YYYY-MM-DD
 */

/**
 * "Out this week": the next release of each title on someone's lists in the
 * seven days from today, soonest first. One card per title.
 * @param {any[]} events calendar.js events
 * @param {string} todayStr
 * @param {{ limit?: number, days?: number }} [opts]
 * @returns {HomeReleaseCard[]}
 */
export function outThisWeek(events, todayStr, { limit = 12, days = 7 } = {}) {
  const until = addDays(todayStr, days - 1);
  const seen = new Set();
  /** @type {HomeReleaseCard[]} */
  const cards = [];
  const inRange = (events ?? [])
    .filter(e => e?.date && e.date >= todayStr && e.date <= until && e.item)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const event of inRange) {
    const tmdbId = Number(event.item.tmdb_id);
    const mediaType = event.item.media_type === 'movie' ? 'movie' : 'tv';
    const key = `${mediaType}:${tmdbId}`;
    if (!Number.isFinite(tmdbId) || tmdbId === 0 || seen.has(key)) continue;
    seen.add(key);
    cards.push({
      key,
      tmdbId,
      mediaType,
      kind: pickKind({ ...event.item, media_type: mediaType }),
      title: event.item.title || '',
      posterPath: event.item.poster_path ?? null,
      label: event.type === 'episode' ? String(event.label || '') : '',
      date: event.date,
    });
    if (cards.length >= limit) break;
  }
  return cards;
}

/**
 * @typedef {object} HomeForYouPick
 * @property {any} item a TMDB title with id, media_type, title, poster_path
 * @property {string | null} because the title this pick follows from, when known
 */

/**
 * The picks Home's For You card deals from: the ranked recommendations first
 * (each knows which title it follows from), then the daily "because" shelf,
 * then what is popular. A title someone already has is never dealt.
 * @param {{ forYou?: any[], because?: { seed: { title: string }, items: any[] } | null, popular?: any[], owned?: Set<string>, limit?: number }} input
 * @returns {HomeForYouPick[]}
 */
export function homeForYouPicks({ forYou = [], because = null, popular = [], owned = new Set(), limit = 10 } = {}) {
  /** @type {HomeForYouPick[]} */
  const picks = [];
  const seen = new Set();
  const add = (item, why) => {
    if (picks.length >= limit || !item) return;
    const mediaType = item.media_type === 'movie' ? 'movie' : 'tv';
    const id = Number(item.id);
    const key = `${mediaType}:${id}`;
    if (!Number.isFinite(id) || id === 0 || seen.has(key) || owned.has(key)) return;
    seen.add(key);
    picks.push({ item: { ...item, id, media_type: mediaType, title: item.title || item.name || '' }, because: why || null });
  };
  for (const item of forYou) add(item, item._because);
  for (const item of because?.items ?? []) add(item, because?.seed?.title);
  for (const item of popular) add(item, null);
  return picks;
}

/**
 * The first of someone's services a title streams on in their region, from a
 * details payload that carries `watch/providers`. Null when it is on none of
 * them, or when they have picked none.
 * @param {any} details
 * @param {string} region ISO country code
 * @param {Array<{ id: number, name: string }>} services profile.streaming_providers
 * @returns {string | null}
 */
export function serviceForTitle(details, region, services) {
  const offers = details?.['watch/providers']?.results?.[region];
  if (!offers || !services?.length) return null;
  const mine = new Map(services.map(s => [Number(s.id), s.name]));
  for (const bucket of ['flatrate', 'free', 'ads']) {
    for (const provider of offers[bucket] ?? []) {
      const name = mine.get(Number(provider?.provider_id));
      if (name) return name;
    }
  }
  return null;
}

/**
 * @typedef {object} HomeUpNextDetail
 * @property {string | null} episodeName
 * @property {number | null} runtime minutes: the episode's, or the movie's
 * @property {string | null} service
 * @property {'tv' | 'anime' | null} kind from the show's details, when read
 */

/**
 * What a row's details add, from payloads the caller fetched.
 * @param {HomeUpNextRow} row
 * @param {{ details?: any, season?: any }} payloads
 * @param {{ region: string, services: Array<{ id: number, name: string }> }} opts
 * @returns {HomeUpNextDetail}
 */
export function upNextDetail(row, { details, season }, { region, services }) {
  const service = serviceForTitle(details, region, services);
  if (row.mediaType === 'movie') {
    return { episodeName: null, runtime: Number(details?.runtime) > 0 ? Number(details.runtime) : row.runtime, service, kind: null };
  }
  const ep = (season?.episodes ?? []).find(e => Number(e?.episode_number) === row.episode);
  const genres = (details?.genres ?? []).map(g => g?.id);
  return {
    episodeName: typeof ep?.name === 'string' && ep.name.trim() ? ep.name.trim() : null,
    runtime: Number(ep?.runtime) > 0 ? Number(ep.runtime) : null,
    service,
    kind: details ? pickKind({ media_type: 'tv', genre_ids: genres, original_language: details.original_language }) : null,
  };
}

/**
 * The two lines of text on an Up next row. Wording comes from the copy
 * catalog the caller passes (copy/homeStageB.js and the kind labels), so this
 * stays free of strings.
 * @param {HomeUpNextRow} row
 * @param {HomeUpNextDetail | undefined} detail
 * @param {{ isNew: boolean, kinds: Record<'movie' | 'tv' | 'anime', string>, copy: { episode: (s: number, e: number) => string, nextEpisode: string, onWatchlist: string, ready: string, minutes: (n: number) => string } }} opts
 * @returns {{ eyebrow: string, meta: string }}
 */
export function upNextText(row, detail, { isNew, kinds, copy }) {
  const kind = kinds[detail?.kind ?? row.kind];
  const runtime = detail?.runtime ?? row.runtime;
  if (row.mediaType === 'movie') {
    const length = runtimeLabel(runtime);
    return {
      eyebrow: [kind, length].filter(Boolean).join(' · '),
      meta: [isNew ? copy.ready : copy.onWatchlist, detail?.service].filter(Boolean).join(' · '),
    };
  }
  const lead = detail?.episodeName
    || (row.source === 'watching' ? copy.nextEpisode : isNew ? copy.ready : copy.onWatchlist);
  return {
    eyebrow: [kind, row.season && row.episode ? copy.episode(row.season, row.episode) : ''].filter(Boolean).join(' · '),
    meta: [lead, row.source === 'watching' && runtime ? copy.minutes(runtime) : '', detail?.service].filter(Boolean).join(' · '),
  };
}

/**
 * @typedef {object} HomeMediaRow A book, audiobook, game, anime or manga
 *   (a library row, mediaLibrary.js) on Home.
 * @property {string} key `media:${libraryId}`
 * @property {'media'} source
 * @property {string} libraryId the library row, for a progress change
 * @property {string} mediaItemId the catalog item it opens
 * @property {'book' | 'audiobook' | 'game' | 'anime' | 'manga'} kind
 * @property {string} title
 * @property {string | null} coverUrl the whole address, drawn as the same upright poster as a movie
 * @property {string} meta "Book · Reading", the kind and status (libraryCard)
 * @property {string} kindLabel "Book", the word for what it is (the eyebrow)
 * @property {string} status "Reading", the status in the kind's own word
 * @property {number | null} percent how far through, when it can be known
 * @property {boolean} readOnly the free plan keeps something else, so no write controls
 */

/**
 * Books, games and anime under way, for Up next: the library's "continue"
 * shelf (most recently touched first), each shaped like a Library poster.
 * @param {import('./mediaLibrary.js').LibraryRow[]} rows loadMediaLibrary rows
 * @param {{ access?: import('./freeType.js').TypeAccess | null }} [opts]
 * @returns {HomeMediaRow[]}
 */
export function homeMediaUpNext(rows, { access = null } = {}) {
  return continueShelf(rows).map(({ row, percent }) => {
    const card = libraryCard(row);
    return {
      key: `media:${row.id}`,
      source: /** @type {const} */ ('media'),
      libraryId: row.id,
      mediaItemId: row.media_item_id,
      kind: /** @type {HomeMediaRow['kind']} */ (card.kind),
      title: card.title,
      coverUrl: card.coverUrl,
      meta: card.meta,
      kindLabel: CATALOG_SEARCH.kind[card.kind] ?? '',
      status: statusLabel(card.kind, row.status) ?? '',
      percent,
      readOnly: hidesTrackControls(access, card.kind ?? ''),
    };
  });
}

/**
 * The one mixed Up next shelf (Savannah, 23 Dec 2026): shows partway
 * through, and books, games and anime under way, together, then titles saved
 * and not started. Neither side crowds the other out: under way rows take
 * turns, a show first, and the shelf grows by one when both sides have
 * something under way (HOME_UP_NEXT_MIXED_LIMIT).
 *
 * Someone whose free plan keeps books, games or anime sees their own media
 * first: it is the part of Home they can act on. Every row says whether its
 * write controls are hidden (`readOnly`, freeType.js hidesTrackControls).
 *
 * @param {{
 *   screenRows?: HomeUpNextRow[],
 *   mediaRows?: HomeMediaRow[],
 *   access?: import('./freeType.js').TypeAccess | null,
 *   limit?: number,
 * }} input `screenRows` from homeUpNextRows (ask it for at least
 *   HOME_UP_NEXT_MIXED_LIMIT), `mediaRows` from homeMediaUpNext.
 * @returns {Array<(HomeUpNextRow & { readOnly: boolean }) | HomeMediaRow>}
 */
export function homeUpNextMixed({ screenRows = [], mediaRows = [], access = null, limit } = {}) {
  const screen = screenRows.map(row => ({ ...row, readOnly: hidesTrackControls(access, row.mediaType) }));
  const watching = screen.filter(row => row.source === 'watching');
  const saved = screen.filter(row => row.source !== 'watching');
  const kept = access?.freeType && access.freeType !== 'screen' ? access.freeType : null;
  const media = kept
    ? [...mediaRows.filter(row => typeGroupFor(row.kind) === kept), ...mediaRows.filter(row => typeGroupFor(row.kind) !== kept)]
    : mediaRows;
  const max = limit ?? (watching.length && media.length ? HOME_UP_NEXT_MIXED_LIMIT : HOME_UP_NEXT_LIMIT);
  /** @type {Array<(HomeUpNextRow & { readOnly: boolean }) | HomeMediaRow>} */
  const under = [];
  if (kept) under.push(...media, ...watching);
  else {
    for (let i = 0; i < Math.max(watching.length, media.length); i += 1) {
      if (watching[i]) under.push(watching[i]);
      if (media[i]) under.push(media[i]);
    }
  }
  return [...under, ...saved].slice(0, max);
}

/**
 * @typedef {object} HomeMediaRelease A saved book, game or anime coming out
 *   this week, for "Out this week".
 * @property {string} key `media:${libraryId}`
 * @property {'media'} source
 * @property {string} mediaItemId
 * @property {'book' | 'audiobook' | 'game' | 'anime' | 'manga'} kind
 * @property {string} title
 * @property {string | null} coverUrl
 * @property {string} date YYYY-MM-DD
 */

/**
 * Saved books, games and anime that come out in the seven days from today,
 * soonest first. Only a day the catalog really knows counts (releaseDay): a
 * book's bare publication year is never a release day. Finished and dropped
 * ones are left out.
 * @param {import('./mediaLibrary.js').LibraryRow[]} rows
 * @param {string} todayStr YYYY-MM-DD in the viewer's own calendar
 * @param {{ days?: number }} [opts]
 * @returns {HomeMediaRelease[]}
 */
export function homeMediaReleases(rows, todayStr, { days = 7 } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayStr ?? ''))) return [];
  const until = addDays(todayStr, days - 1);
  /** @type {HomeMediaRelease[]} */
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!['planned', 'in_progress', 'paused'].includes(row?.status)) continue;
    const date = releaseDay(row.media_items);
    if (!date || date < todayStr || date > until) continue;
    const card = libraryCard(row);
    out.push({
      key: `media:${row.id}`,
      source: 'media',
      mediaItemId: row.media_item_id,
      kind: /** @type {HomeMediaRelease['kind']} */ (card.kind),
      title: card.title,
      coverUrl: card.coverUrl,
      date,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * "Out this week" with books, games and anime in it: both kinds of card in
 * date order, a movie or show first on the same day.
 * @param {HomeReleaseCard[]} screenCards from outThisWeek
 * @param {HomeMediaRelease[]} mediaCards from homeMediaReleases
 * @param {{ limit?: number }} [opts]
 * @returns {Array<HomeReleaseCard | HomeMediaRelease>}
 */
export function mergeReleases(screenCards, mediaCards, { limit = 12 } = {}) {
  /** @type {Array<HomeReleaseCard | HomeMediaRelease>} */
  const all = [...(screenCards ?? []), ...(mediaCards ?? [])];
  // Array sort is stable, so on the same day the movie and TV cards keep their lead.
  return all.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}

/**
 * How many books, games and anime someone has saved, for the "Add a book or
 * game" tip (appHints.js `mediaCount`). Undefined until the library has been
 * read, so the tip never shows on a guess.
 * @param {{ active?: boolean, loading?: boolean, error?: any, rows?: any[] } | null | undefined} media useMediaLibrary's answer
 * @returns {number | undefined}
 */
export function homeMediaCount(media) {
  if (!media?.active || media.loading || media.error) return undefined;
  return Array.isArray(media.rows) ? media.rows.length : undefined;
}

/**
 * The heading and line for Home's "On this day" card. tmdb.getOnThisDay
 * returns a film released on today's date (`anniversary_years`) or, when no
 * notable film shares the date, a well-liked film from a recent year
 * (`archive_year`). The second was not released today, so it is headed
 * "From the archive" and says only its year, never "On this day".
 * @param {{ release_date?: string | null, anniversary_years?: number | null } | null | undefined} day
 * @returns {{ heading: string, line: string }}
 */
export function onThisDayLabels(day) {
  const year = day?.release_date ? Number(String(day.release_date).slice(0, 4)) : null;
  if (day?.anniversary_years) {
    return { heading: HOME_STAGE_B.page.badges.onThisDay, line: year ? HOME_STAGE_B.page.releasedThisDay(year) : '' };
  }
  return { heading: MEDIA.fromTheArchive, line: year ? DISCOVER_VIEW.releasedIn(year) : '' };
}
