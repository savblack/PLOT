// The profile pages (Figma "Web / Profile", "Web / Public profile" and their
// phone frames; Stage B). Pure rules, shared by web and iPhone: which shelves a
// profile shows and in what order, the tiles under the name, the line beside
// the handle, and which follow button a visitor gets.
//
// What may be seen is NOT decided here. usePublicProfile loads only what the
// database lets this viewer read, and publicProfileLayout applies the owner's
// section switches and the feature switches. This module only arranges the
// result, so the Stage B page can never show more than the live one.

import { pickKind } from './onboardingPick5.js';
import { publicProfileLayout } from './publicProfileLayout.js';

/** Shelves in page order: the two the Figma frames draw, then the rest of what the live profile shows. */
export const PROFILE_SHELF_IDS = /** @type {const} */ (['favourites', 'lists', 'topMovies', 'topTv', 'recent', 'watching', 'want']);
/** @typedef {typeof PROFILE_SHELF_IDS[number]} ProfileShelfId */

/** How many a shelf shows before "See all", the same cut the live profile makes. */
export const PROFILE_FAVOURITES_SHOWN = 10;
export const PROFILE_RECENT_SHOWN = 6;

/** The live sub-page behind a shelf's "See all" (/u/:username/<section>), or none. */
const SEE_ALL = { favourites: 'favourites', lists: 'lists', recent: 'history' };

/**
 * @typedef {object} ProfileCard
 * @property {string} key
 * @property {number} tmdbId
 * @property {'movie' | 'tv'} mediaType
 * @property {'movie' | 'tv' | 'anime'} kind
 * @property {string} title
 * @property {string | null} posterPath
 * @property {number | null} rank      place in a Top 5, else null
 * @property {string} watchedAt        ISO date for a history row, else ''
 */

/**
 * @typedef {object} ProfileListCard
 * @property {string} id
 * @property {string} name
 * @property {number} count
 * @property {(string | null)[]} covers  up to three poster paths
 * @property {ProfileCard[]} items
 */

/**
 * @typedef {object} ProfileShelf
 * @property {ProfileShelfId} id
 * @property {ProfileCard[]} cards        empty for the lists shelf
 * @property {ProfileListCard[]} lists    filled for the lists shelf only
 * @property {'favourites' | 'lists' | 'history' | null} seeAll
 */

/** @param {any} row @param {'movie' | 'tv'} [fallbackType] @returns {ProfileCard | null} */
export function profileCard(row, fallbackType = 'movie') {
  const tmdbId = Number(row?.tmdb_id ?? row?.id);
  if (!Number.isFinite(tmdbId) || tmdbId === 0) return null;
  const mediaType = row.media_type === 'tv' || row.media_type === 'movie' ? row.media_type : fallbackType;
  const rank = Number(row.rank);
  return {
    key: `${mediaType}:${tmdbId}`,
    tmdbId,
    mediaType,
    kind: pickKind({ ...row, media_type: mediaType }),
    title: row.title || row.name || '',
    posterPath: row.poster_path ?? null,
    rank: Number.isFinite(rank) && rank > 0 ? rank : null,
    watchedAt: String(row.watched_at || ''),
  };
}

const cards = (rows, fallbackType) => (rows || []).map(row => profileCard(row, fallbackType)).filter(Boolean);

/** @param {any} list @returns {ProfileListCard} */
export function profileListCard(list) {
  const items = cards(list?.items);
  return {
    id: String(list?.id ?? ''),
    name: list?.name || '',
    count: items.length,
    covers: items.slice(0, 3).map(item => item.posterPath),
    items,
  };
}

/**
 * The shelves to draw, in order, with the empty ones left out.
 * @param {Parameters<typeof publicProfileLayout>[0]} data  what usePublicProfile returned, plus `sections` and `locked`
 * @returns {{ shelves: ProfileShelf[], empty: boolean }}
 */
export function profileShelves(data = {}) {
  const layout = publicProfileLayout(data);
  const rows = {
    favourites: cards(layout.favourites).slice(0, PROFILE_FAVOURITES_SHOWN),
    topMovies: cards(layout.topMovies, 'movie'),
    topTv: cards(layout.topTv, 'tv'),
    recent: cards(layout.recent).slice(0, PROFILE_RECENT_SHOWN),
    watching: cards(layout.watching, 'tv'),
    want: cards(layout.wantToWatch),
  };
  const lists = layout.customLists.map(profileListCard).filter(list => list.count > 0);
  const shelves = PROFILE_SHELF_IDS
    .map(id => ({ id, cards: id === 'lists' ? [] : rows[id], lists: id === 'lists' ? lists : [], seeAll: SEE_ALL[id] ?? null }))
    .filter(shelf => shelf.cards.length > 0 || shelf.lists.length > 0);
  return { shelves, empty: shelves.length === 0 };
}

/**
 * @typedef {object} ProfileStat
 * @property {'watched' | 'followers' | 'following'} id
 * @property {number} value
 * @property {'followers' | 'following' | null} opens  the people list a tap opens, or none
 */

/**
 * The tiles under the name. The watched count is hidden on a locked profile,
 * as it is live. A visitor reads the follower count beside the handle (the
 * Figma frame), so it is not repeated as a tile there.
 * @param {{ watchCount?: number, followers?: number, following?: number, locked?: boolean, own?: boolean }} input
 * @returns {ProfileStat[]}
 */
export function profileStats({ watchCount = 0, followers = 0, following = 0, locked = false, own = false }) {
  /** @type {ProfileStat[]} */
  const tiles = [];
  if (!locked) tiles.push({ id: 'watched', value: Math.max(0, watchCount || 0), opens: null });
  if (own && followers > 0) tiles.push({ id: 'followers', value: followers, opens: 'followers' });
  if (following > 0) tiles.push({ id: 'following', value: following, opens: 'following' });
  return tiles;
}

/** The year an account was made, for "Joined 2024"; '' when unknown. @param {string | null | undefined} createdAt */
export function profileJoinedYear(createdAt) {
  const year = String(createdAt || '').slice(0, 4);
  return /^\d{4}$/.test(year) ? year : '';
}

/** The letter in the avatar circle when there is no photo. @param {string | null | undefined} name */
export function profileInitial(name) {
  return (String(name || '').trim().charAt(0) || '?').toUpperCase();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 3, 2026" for a history row, read in UTC as the live profile does; '' when unreadable. @param {string | null | undefined} iso */
export function profileWatchedDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** @typedef {'own' | 'signedOut' | 'following' | 'requested' | 'follow' | 'request' | 'none'} ProfileViewerState */

/**
 * Which buttons a viewer gets beside the name: their own tools, the sign-up
 * pair when signed out, or the follow button in its current state.
 * @param {{ viewerId?: string | null, profileId?: string | null, isPublic?: boolean, status?: string | null, canFollow?: boolean }} input
 * @returns {ProfileViewerState}
 */
export function profileViewerState({ viewerId = null, profileId = null, isPublic = false, status = null, canFollow = false }) {
  if (viewerId && profileId && viewerId === profileId) return 'own';
  if (!viewerId) return 'signedOut';
  if (!canFollow) return 'none';
  if (status === 'accepted') return 'following';
  if (status === 'pending') return 'requested';
  return isPublic ? 'follow' : 'request';
}
