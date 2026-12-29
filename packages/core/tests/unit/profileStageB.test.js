import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILE_FAVOURITES_SHOWN, PROFILE_RECENT_SHOWN, profileCard, profileInitial, profileJoinedYear, profileListCard,
  profileShelves, profileStats, profileViewerState, profileWatchedDate,
} from '../../profileStageB.js';
import { FAVOURITES_ENABLED } from '../../features.js';
import { PROFILE_STAGE_B } from '../../copy/profileStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const row = (id, extra = {}) => ({ tmdb_id: id, media_type: 'movie', title: `T${id}`, poster_path: null, ...extra });
const rows = (from, count, extra) => Array.from({ length: count }, (_, i) => row(-(from + i), extra));

test('profileCard reads a row, labels anime, and refuses one without an id', () => {
  const card = profileCard(row(-1, { rank: 2, watched_at: '2026-12-03' }));
  assert.deepEqual([card.key, card.kind, card.rank, card.watchedAt], ['movie:-1', 'movie', 2, '2026-12-03']);
  assert.equal(profileCard(row(-2, { media_type: 'tv', genre_ids: [16], original_language: 'ja' })).kind, 'anime');
  // A watching row carries no media type; the shelf says it is a show.
  assert.equal(profileCard({ tmdb_id: -3, title: 'S' }, 'tv').mediaType, 'tv');
  assert.equal(profileCard({ title: 'No id' }), null);
  assert.equal(profileCard(null), null);
});

test('profileListCard counts its titles and takes three covers', () => {
  const card = profileListCard({ id: 7, name: 'Cozy rewatches', items: rows(1, 4, { poster_path: '/p.jpg' }) });
  assert.deepEqual([card.id, card.name, card.count, card.covers.length], ['7', 'Cozy rewatches', 4, 3]);
});

test('profileShelves keeps the page order, drops empty shelves and caps the long ones', () => {
  const { shelves, empty } = profileShelves({
    favourites: rows(1, 14),
    customLists: [{ id: 'a', name: 'A', items: rows(20, 2) }, { id: 'b', name: 'Empty', items: [] }],
    recent: rows(30, 9, { watched_at: '2026-12-01' }),
    watching: [{ tmdb_id: -50, title: 'Show' }],
    wantToWatch: rows(60, 2),
  });
  assert.equal(empty, false);
  const ids = shelves.map(shelf => shelf.id);
  assert.deepEqual(ids, [...(FAVOURITES_ENABLED ? ['favourites'] : []), 'lists', 'recent', 'watching', 'want']);
  const by = Object.fromEntries(shelves.map(shelf => [shelf.id, shelf]));
  if (FAVOURITES_ENABLED) assert.equal(by.favourites.cards.length, PROFILE_FAVOURITES_SHOWN);
  assert.deepEqual([by.lists.lists.length, by.lists.seeAll], [1, 'lists']);
  assert.deepEqual([by.recent.cards.length, by.recent.seeAll], [PROFILE_RECENT_SHOWN, 'history']);
  assert.equal(by.watching.cards[0].mediaType, 'tv');
  assert.equal(by.want.seeAll, null);
});

test('profileShelves shows nothing on a locked profile and honors the sections the owner switched off', () => {
  const data = { recent: rows(1, 2), watching: rows(5, 1), wantToWatch: rows(8, 1), customLists: [{ id: 'a', name: 'A', items: rows(20, 1) }] };
  assert.deepEqual(profileShelves({ ...data, locked: true }), { shelves: [], empty: true });
  const shown = profileShelves({ ...data, sections: ['watching'] }).shelves.map(shelf => shelf.id);
  assert.deepEqual(shown, ['lists', 'watching']);
  assert.equal(profileShelves().empty, true);
});

test('profileStats hides the watched count when locked and puts followers beside the handle for a visitor', () => {
  assert.deepEqual(profileStats({ watchCount: 412, followers: 3, following: 2, own: true }).map(tile => [tile.id, tile.value, tile.opens]),
    [['watched', 412, null], ['followers', 3, 'followers'], ['following', 2, 'following']]);
  assert.deepEqual(profileStats({ watchCount: 286, followers: 48, following: 0 }).map(tile => tile.id), ['watched']);
  assert.deepEqual(profileStats({ watchCount: 286, followers: 48, following: 5, locked: true }).map(tile => tile.id), ['following']);
  assert.deepEqual(profileStats({ own: true }).map(tile => [tile.id, tile.value]), [['watched', 0]]);
});

test('profileJoinedYear, profileInitial and profileWatchedDate read what they are given', () => {
  assert.equal(profileJoinedYear('2024-03-09T10:00:00Z'), '2024');
  assert.equal(profileJoinedYear(null), '');
  assert.equal(profileJoinedYear('soon'), '');
  assert.equal(profileInitial(' savannah'), 'S');
  assert.equal(profileInitial(''), '?');
  assert.equal(profileWatchedDate('2026-12-03'), 'Dec 3, 2026');
  assert.equal(profileWatchedDate('2026-01-01T00:30:00Z'), 'Jan 1, 2026');
  assert.equal(profileWatchedDate('nonsense'), '');
  assert.equal(profileWatchedDate(''), '');
});

test('profileViewerState picks the buttons beside the name', () => {
  assert.equal(profileViewerState({ viewerId: 'a', profileId: 'a', canFollow: false }), 'own');
  assert.equal(profileViewerState({ profileId: 'a' }), 'signedOut');
  assert.equal(profileViewerState({ viewerId: 'b', profileId: 'a', canFollow: true, isPublic: true }), 'follow');
  assert.equal(profileViewerState({ viewerId: 'b', profileId: 'a', canFollow: true, isPublic: false }), 'request');
  assert.equal(profileViewerState({ viewerId: 'b', profileId: 'a', canFollow: true, status: 'pending' }), 'requested');
  assert.equal(profileViewerState({ viewerId: 'b', profileId: 'a', canFollow: true, status: 'accepted' }), 'following');
  assert.equal(profileViewerState({ viewerId: 'b', profileId: 'a', canFollow: false }), 'none');
});

test('copy: every shelf but Favorites has a heading, and no em dashes', () => {
  for (const id of ['lists', 'topMovies', 'topTv', 'recent', 'watching', 'want']) assert.ok(PROFILE_STAGE_B.shelves[id], id);
  assert.equal(PROFILE_STAGE_B.followerCount(1), '1 follower');
  assert.equal(PROFILE_STAGE_B.followerCount(48), '48 followers');
  assert.equal(PROFILE_STAGE_B.joined('2024'), 'Joined 2024');
  const text = JSON.stringify(PROFILE_STAGE_B, (_, value) => (typeof value === 'function' ? value('x', 2, 3) : value));
  assert.equal(text.includes('—'), false);
});
