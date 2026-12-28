// The title page (Stage B; Figma "Web / Title / Movie", "TV" and "Anime" and
// their phone frames). DOM-free rules for what the page says about one movie
// or show: its kind, the facts line, the Details rows, which services go under
// "On your services", and which episode rows to draw. The words themselves are
// in copy/titleStageB.js. Shown only.

import { groupOffersByService } from './availability.js';
import { getEpisodeGuideState } from './episodeProgress.js';
import { runtimeLabel } from './homeStageB.js';
import { pickKind } from './onboardingPick5.js';
import { pointerAfterEpisode } from './watchingProgress.js';

/** @typedef {'movie' | 'tv'} TitleMediaType */
/** @typedef {import('./onboardingPick5.js').PickKind} TitleKind */

/**
 * What the page calls a title. A details payload carries `genres`, not
 * `genre_ids`, and no `media_type`, so both are filled in for pickKind. Anime
 * is a label only: the title is still saved as a movie or a show.
 * @param {any} details TMDB movie or TV details
 * @param {TitleMediaType} mediaType
 * @returns {TitleKind}
 */
export function titleStageBKind(details, mediaType) {
  return pickKind({
    genre_ids: (details?.genres ?? []).map(genre => genre?.id),
    original_language: details?.original_language,
    media_type: mediaType,
  });
}

/**
 * @typedef {{ kind: 'year' | 'runtime' | 'certification', value: string }
 *   | { kind: 'seasons' | 'episodes', value: number }} TitleFact
 */

/**
 * The line under the title: year, then length, then certification. Length is
 * the runtime for a movie, the season count for a show, and the episode count
 * for an anime series (Figma: "2023 · 28 episodes · TV-14"). A part with
 * nothing to say is left out.
 * @param {any} details
 * @param {TitleMediaType} mediaType
 * @param {{ certification?: string | null }} [opts]
 * @returns {TitleFact[]}
 */
export function titleFacts(details, mediaType, { certification = null } = {}) {
  /** @type {TitleFact[]} */
  const facts = [];
  const year = String(details?.release_date || details?.first_air_date || '').slice(0, 4);
  if (/^\d{4}$/.test(year)) facts.push({ kind: 'year', value: year });
  if (mediaType === 'movie') {
    const runtime = runtimeLabel(details?.runtime);
    if (runtime) facts.push({ kind: 'runtime', value: runtime });
  } else {
    const episodes = Number(details?.number_of_episodes) || 0;
    const seasons = Number(details?.number_of_seasons) || 0;
    if (titleStageBKind(details, mediaType) === 'anime' && episodes > 0) facts.push({ kind: 'episodes', value: episodes });
    else if (seasons > 0) facts.push({ kind: 'seasons', value: seasons });
  }
  if (certification) facts.push({ kind: 'certification', value: certification });
  return facts;
}

/**
 * "Mar 1, 2024" from a TMDB date. The parts are read as written, so a viewer
 * west of UTC does not see the day before.
 * @param {string | null | undefined} value yyyy-mm-dd
 * @returns {string}
 */
export function titleDateLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!match) return '';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** People in a title's Cast row, at most. */
export const TITLE_CAST_COUNT = 12;

/**
 * @typedef {{ id: number, name: string, character: string | null, profile_path: string | null, known_for_department: string }} TitleCastMember
 */

/**
 * The Cast row on a title page (web and iPhone): the first billed actors as
 * TMDB gave them (movie `credits`, series `aggregate_credits`), each with the
 * TMDB id from that response so it can be opened and followed.
 * @param {any} details
 * @returns {TitleCastMember[]}
 */
export function titleCast(details) {
  const cast = details?.credits?.cast ?? details?.aggregate_credits?.cast ?? [];
  /** @type {Set<number>} */
  const seen = new Set();
  /** @type {TitleCastMember[]} */
  const out = [];
  for (const person of cast) {
    if (out.length >= TITLE_CAST_COUNT) break;
    if (typeof person?.id !== 'number' || !person.name || seen.has(person.id)) continue;
    seen.add(person.id);
    out.push({
      id: person.id,
      name: person.name,
      character: person.character || person.roles?.[0]?.character || null,
      profile_path: person.profile_path ?? null,
      known_for_department: person.known_for_department || 'Acting',
    });
  }
  return out;
}

/** @typedef {{ key: 'director' | 'runtime' | 'released', value: string, people?: Array<{ id: number, name: string, profile_path: string | null, known_for_department: string }> }} TitleDetailRow
 * `people` (director only): the directors as TMDB gave them, so each can be opened and followed. */

/**
 * The Details table. The frames draw it for a movie only: a show has its
 * season and episodes in that place.
 * @param {any} details
 * @param {TitleMediaType} mediaType
 * @returns {TitleDetailRow[]}
 */
export function titleDetailRows(details, mediaType) {
  if (mediaType !== 'movie' || !details) return [];
  /** @type {TitleDetailRow[]} */
  const rows = [];
  const directors = [...new Set((details.credits?.crew ?? []).filter(person => person?.job === 'Director' && person.name).map(person => person.name))].slice(0, 3);
  if (directors.length) {
    // Each director with a TMDB id can be opened and followed from the row.
    const people = directors.flatMap(name => {
      const person = (details.credits?.crew ?? []).find(p => p?.job === 'Director' && p.name === name && typeof p.id === 'number');
      return person ? [{ id: person.id, name, profile_path: person.profile_path ?? null, known_for_department: 'Directing' }] : [];
    });
    rows.push({ key: 'director', value: directors.join(', '), ...(people.length ? { people } : {}) });
  }
  const runtime = runtimeLabel(details.runtime);
  if (runtime) rows.push({ key: 'runtime', value: runtime });
  const released = titleDateLabel(details.release_date);
  if (released) rows.push({ key: 'released', value: released });
  return rows;
}

/** @typedef {'none' | 'want' | 'watching' | 'watched' | 'dnf'} TitleStatus */

/**
 * Where the viewer stands with a title. Watched wins over watching, which
 * wins over saved, the same order the old panel reads them in.
 * @param {{ inList?: boolean, isWatching?: boolean, watched?: boolean, dnf?: boolean }} state
 * @returns {TitleStatus}
 */
export function titleStatus({ inList = false, isWatching = false, watched = false, dnf = false } = {}) {
  if (watched) return dnf ? 'dnf' : 'watched';
  if (isWatching) return 'watching';
  return inList ? 'want' : 'none';
}

/** @typedef {'want' | 'watching' | 'watched' | 'dnf' | 'clear'} TitleStatusChoice */

/**
 * What the "Watch status" menu offers, in order, from where the viewer stands.
 * Every status is one tap away from every other, so a status picked by
 * mistake can be changed (Savannah, 26 Dec 2026: a movie had "I've watched"
 * and nothing else). A movie has no watching state. The status the title
 * already has is left out, and "Want to watch" is left out while its own
 * button is on the page (nothing chosen, or saved). `clear` is last and only
 * for a status that can be cleared. Read-only on the free plan: nothing that
 * adds, only Clear.
 * @param {{ status: TitleStatus, isMovie?: boolean, readOnly?: boolean }} input
 * @returns {TitleStatusChoice[]}
 */
export function titleStatusChoices({ status, isMovie = false, readOnly = false }) {
  const set = status === 'watching' || status === 'watched' || status === 'dnf';
  if (readOnly) return set ? ['clear'] : [];
  /** @type {TitleStatusChoice[]} */
  const all = ['want', 'watching', 'watched', 'dnf'];
  const choices = all.filter(choice => choice !== status
    && !(choice === 'watching' && isMovie)
    && !(choice === 'want' && !set));
  if (set) choices.push('clear');
  return choices;
}

const STREAMING_OFFERS = new Set(['Subscription', 'Free', 'Free with ads']);
const RENT_BUY_OFFERS = new Set(['Rent', 'Buy']);

/**
 * @typedef {object} TitleOffer one chip under Where to watch
 * @property {number} providerId
 * @property {string} providerName
 * @property {string | null} logoPath
 * @property {string} offerType the first way the service offers it
 */

/**
 * Where to watch, in the frame's three groups. A service is one chip however
 * many ways it offers the title, and it appears once: under "On your
 * services" when the viewer has it, otherwise under the other streaming
 * services, otherwise under rent or buy. A service's ad tiers are the service
 * (groupOffersByService): Prime Video is one chip, not three.
 * @param {Array<{ providerId: number, providerName: string, logoPath?: string | null, offerType: string }>} offers offersFromTmdb()
 * @param {Array<{ id: number | string }> | null | undefined} services profile.streaming_providers
 * @returns {{ yours: TitleOffer[], others: TitleOffer[], rentBuy: TitleOffer[] }}
 */
export function splitTitleOffers(offers, services) {
  const mine = new Set((services ?? []).map(service => Number(service?.id)));
  const valid = (offers ?? []).filter(offer => Number.isFinite(Number(offer?.providerId)));
  const seen = new Set();
  /** @type {TitleOffer[]} */ const yours = [];
  /** @type {TitleOffer[]} */ const others = [];
  /** @type {TitleOffer[]} */ const rentBuy = [];
  /** @param {{ providerId: number, providerName: string, logoPath?: string | null, offerType: string }} offer */
  const chip = (offer) => ({ providerId: Number(offer.providerId), providerName: offer.providerName, logoPath: offer.logoPath ?? null, offerType: offer.offerType });
  for (const { offer, ids } of groupOffersByService(valid.filter(offer => STREAMING_OFFERS.has(offer.offerType)))) {
    ids.forEach(id => seen.add(id));
    (ids.some(id => mine.has(id)) ? yours : others).push(chip(offer));
  }
  for (const offer of valid) {
    const id = Number(offer.providerId);
    if (!RENT_BUY_OFFERS.has(offer.offerType) || seen.has(id)) continue;
    seen.add(id);
    rentBuy.push(chip(offer));
  }
  return { yours, others, rentBuy };
}

const DAY_MS = 86400000;
const THEATER_WINDOW_DAYS = 90;

/**
 * A released movie with nowhere to stream, rent or buy yet, inside its first
 * 90 days: it is in theaters. The same rule as the old panel.
 * @param {any} details
 * @param {TitleMediaType} mediaType
 * @param {boolean} hasOffers
 * @param {number} [now] ms
 */
export function titleInTheaters(details, mediaType, hasOffers, now = Date.now()) {
  if (mediaType !== 'movie' || hasOffers || details?.status !== 'Released' || !details.release_date) return false;
  const days = (now - new Date(details.release_date).getTime()) / DAY_MS;
  return days >= 0 && days <= THEATER_WINDOW_DAYS;
}

/**
 * The YouTube video to play as the title's trailer, from the details payload's
 * `videos`: an official Trailer first, then a Teaser, then any YouTube clip.
 * The same order as the old panel. A key that is not a YouTube id (11 URL-safe
 * characters) is passed over, because it is written into the player's page.
 * @param {any} details
 * @returns {string | null}
 */
export function titleTrailerKey(details) {
  return titleTrailerKeys(details)[0] ?? null;
}

/**
 * Every YouTube video worth trying as the trailer, best first: trailers, then
 * teasers, then anything else. A caller that finds one will not play (YouTube
 * refuses some videos outside its own site) moves on to the next.
 * @param {any} details
 * @param {number} [limit]
 * @returns {string[]}
 */
export function titleTrailerKeys(details, limit = 3) {
  const videos = (Array.isArray(details?.videos?.results) ? details.videos.results : [])
    .filter(video => video?.site === 'YouTube' && /^[\w-]{11}$/.test(String(video.key || '')));
  const rank = (video) => (video.type === 'Trailer' ? 0 : video.type === 'Teaser' ? 1 : 2);
  const keys = videos.map((video, i) => ({ key: String(video.key), rank: rank(video), i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i).map(v => v.key);
  return [...new Set(keys)].slice(0, limit);
}

/**
 * Which writing buttons the title page offers. A review is about a viewing,
 * so it waits until the title is marked watched or "didn't finish". A private
 * note works on any title at any time. Neither is offered while movies and TV
 * are read-only on the free plan (a note already saved still shows), and the
 * note button waits for the viewer's notes to load, so it never says "Add"
 * over a note that exists. Both apps' title pages use this.
 * @param {{ status: TitleStatus, readOnly?: boolean, notesReady?: boolean }} input
 * @returns {{ review: boolean, note: boolean }}
 */
export function titleWriting({ status, readOnly = false, notesReady = false }) {
  if (readOnly) return { review: false, note: false };
  return { review: status === 'watched' || status === 'dnf', note: !!notesReady };
}

/**
 * @typedef {'needsWatched' | 'prompt' | 'none' | 'loading' | 'error'} TitleWritingEmpty
 *   Why a box has no text: `needsWatched` a review waits for watched or
 *   "didn't finish"; `prompt` nothing written yet, and it can be; `none`
 *   nothing written and read-only; `loading` / `error` the notes have not
 *   arrived.
 * @typedef {{ text: string, canEdit: boolean, empty: TitleWritingEmpty | null }} TitleWritingBox
 *   `empty` is null when there is text.
 */

/**
 * The review box and the private note box on the web title page. Both always
 * show, side by side, so an empty one says why it is empty. Who may write
 * follows titleWriting. A saved review or note always shows, read-only too.
 * @param {{
 *   status: TitleStatus, readOnly?: boolean,
 *   notes?: 'loading' | 'error' | 'ready',
 *   review?: string | null, note?: string | null,
 * }} input  `review` is the watched entry's note; `note` the private note.
 * @returns {{ review: TitleWritingBox, note: TitleWritingBox }}
 */
export function titleWritingBoxes({ status, readOnly = false, notes = 'loading', review = '', note = '' }) {
  const can = titleWriting({ status, readOnly, notesReady: notes === 'ready' });
  const reviewText = typeof review === 'string' && review.trim() ? review : '';
  // A note read before the notes loaded would be a guess: '' until they have.
  const noteText = notes === 'ready' && typeof note === 'string' && note.trim() ? note : '';
  /** @type {TitleWritingEmpty | null} */
  let reviewEmpty = null;
  if (!reviewText) reviewEmpty = readOnly ? 'none' : can.review ? 'prompt' : 'needsWatched';
  /** @type {TitleWritingEmpty | null} */
  let noteEmpty = null;
  if (!noteText) noteEmpty = notes === 'loading' ? 'loading' : notes === 'error' ? 'error' : readOnly ? 'none' : 'prompt';
  return {
    review: { text: reviewText, canEdit: can.review, empty: reviewEmpty },
    note: { text: noteText, canEdit: can.note, empty: noteEmpty },
  };
}

/**
 * The numbered seasons, in order. Season 0 (specials) is left to the full
 * episode guide behind "All episodes".
 * @param {any} details
 * @returns {number[]}
 */
export function titleSeasonNumbers(details) {
  const numbers = (details?.seasons ?? [])
    .map(season => Number(season?.season_number))
    .filter(number => Number.isInteger(number) && number > 0);
  if (numbers.length) return [...new Set(numbers)].sort((a, b) => a - b);
  const count = Number(details?.number_of_seasons);
  return Number.isInteger(count) && count > 0 ? Array.from({ length: count }, (_, i) => i + 1) : [];
}

/**
 * The season the page opens on: the one the viewer is in, or the first. A
 * pointer parked past the last season (caught up on a show that is still
 * being made) shows the last one.
 * @param {number[]} seasons titleSeasonNumbers()
 * @param {{ current_season?: number } | null | undefined} progress
 * @returns {number | null}
 */
export function titleOpeningSeason(seasons, progress) {
  if (!seasons.length) return null;
  const current = Number(progress?.current_season);
  if (!Number.isInteger(current) || current < 1) return seasons[0];
  if (seasons.includes(current)) return current;
  return current > seasons[seasons.length - 1] ? seasons[seasons.length - 1] : seasons[0];
}

/**
 * @typedef {object} TitleEpisodeRow
 * @property {number} number
 * @property {string} name empty when TMDB has no episode title
 * @property {string} date "Jan 31, 2025", or empty
 * @property {number | null} runtime minutes
 * @property {'watched' | 'next' | 'unwatched'} state
 */

/**
 * The few episode rows the page draws for a season: the one that is up next
 * with the one before and after it, or the first rows when nothing in this
 * season is up next. Watched state is the old guide's (the pointer, with the
 * per-episode ticks on top), so the page and "All episodes" always agree.
 * @param {any[]} episodes the season's episodes from TMDB
 * @param {{
 *   season: number,
 *   progress?: { current_season?: number, current_episode?: number } | null,
 *   episodeStates?: Record<string, boolean>,
 *   allWatched?: boolean,
 *   size?: number,
 * }} opts `allWatched`: the show is marked watched and nothing is being tracked.
 * @returns {TitleEpisodeRow[]}
 */
export function titleEpisodeRows(episodes, { season, progress = null, episodeStates = {}, allWatched = false, size = 3 }) {
  const all = (episodes ?? []).filter(episode => Number.isInteger(Number(episode?.episode_number)));
  const rows = all.map(episode => {
    const number = Number(episode.episode_number);
    const guide = getEpisodeGuideState({
      currentEpisode: Number(progress?.current_episode) || 0,
      currentSeason: Number(progress?.current_season) || 0,
      episodeNumber: number,
      selectedSeason: season,
      episodeStates,
    });
    /** @type {TitleEpisodeRow['state']} */
    const state = allWatched || guide.isWatched ? 'watched' : guide.isCurrent ? 'next' : 'unwatched';
    return { number, name: episode.name || '', date: titleDateLabel(episode.air_date), runtime: Number(episode.runtime) > 0 ? Number(episode.runtime) : null, state };
  });
  const next = rows.findIndex(row => row.state === 'next');
  const start = Math.max(0, Math.min(next < 0 ? 0 : next - 1, rows.length - size));
  return rows.slice(start, start + size);
}

/**
 * @typedef {{ type: 'sparse', watched: boolean }
 *   | { type: 'advance' }
 *   | { type: 'pointer', season: number, episode: number, finishedSeason: number | null }
 *   | { type: 'none' }} EpisodeTickPlan
 */

/**
 * Which write an episode tick is. The same branches as the old episode guide,
 * so a tick on the page lands exactly where a tick in "All episodes" would:
 * - episodes tracked one by one: flip that one episode;
 * - the episode that is up next: the usual "watched this one" step;
 * - any other unwatched episode: the pointer moves to just past it (and
 *   `finishedSeason` says a season was completed, for the series-finished check);
 * - a watched episode: the pointer comes back to it.
 * @param {{
 *   watched: boolean,
 *   season: number,
 *   episodeNumber: number,
 *   episodeCount: number,
 *   progress?: { current_season?: number, current_episode?: number } | null,
 *   sparse?: boolean,
 * }} args `sparse`: this show's episodes are tracked one by one.
 * @returns {EpisodeTickPlan}
 */
export function episodeTickPlan({ watched, season, episodeNumber, episodeCount, progress = null, sparse = false }) {
  if (sparse) return { type: 'sparse', watched: !watched };
  if (!progress) return { type: 'none' };
  if (watched) return { type: 'pointer', season, episode: episodeNumber, finishedSeason: null };
  if (season === Number(progress.current_season) && episodeNumber === Number(progress.current_episode)) return { type: 'advance' };
  const after = pointerAfterEpisode(season, episodeNumber, episodeCount);
  if (!after) return { type: 'none' };
  return { type: 'pointer', season: after.season, episode: after.episode, finishedSeason: after.season > season ? after.season : null };
}
