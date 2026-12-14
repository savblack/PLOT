import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationFeed, notificationItem } from '../../notificationsStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const NOW = new Date(2026, 11, 15, 18, 0).getTime();
const at = (hoursAgo) => new Date(NOW - hoursAgo * 3600 * 1000).toISOString();
const row = (id, type, hoursAgo, extra = {}) => ({ id, type, created_at: at(hoursAgo), read_at: null, ...extra });

test('a new episode reads as one line, with the kind of news underneath', () => {
  const item = notificationItem(row('a', 'new_episode', 2, { tmdb_id: -1, media_type: 'tv', media_title: 'Quiet Days', season_number: 2, episode_number: 5 }));
  assert.equal(item.headline, 'Quiet Days: season 2, episode 5 is out');
  assert.equal(item.detail, 'New episode');
  assert.deepEqual(item.target, { type: 'title', tmdbId: -1, mediaType: 'tv' });
  assert.equal(item.kind, 'title');
});

test('several episodes on one day are one row', () => {
  const drop = (episode_number, episode_count) => notificationItem(row('a', 'new_episode', 2, { tmdb_id: -1, media_type: 'tv', media_title: 'Quiet Days', season_number: 3, episode_number, episode_count }));
  assert.equal(drop(1, 8).headline, 'Quiet Days: season 3 is out, 8 episodes');
  assert.equal(drop(4, 2).headline, 'Quiet Days: season 3, episodes 4 to 5 are out');
  assert.equal(drop(4, 2).detail, 'New episodes');
});

test('a movie coming out or reaching a service says where, and that you saved it', () => {
  const movie = (extra) => notificationItem(row('m', 'movie_release', 30, { tmdb_id: -2, media_type: 'movie', media_title: 'Past Summers', ...extra }));
  assert.equal(movie({ release_kind: 'theatrical' }).headline, 'Past Summers: in theaters now');
  assert.equal(movie({ release_kind: 'digital' }).headline, 'Past Summers: out to watch at home now');
  assert.equal(movie({}).detail, 'You saved this');
  assert.equal(movie({ type: 'streaming_arrival', release_kind: 'streaming', provider_name: 'Harbor+' }).headline, 'Past Summers: now on Harbor+');
  assert.equal(movie({ type: 'streaming_arrival', release_kind: 'free' }).headline, 'Past Summers: now free to watch');
  assert.deepEqual(movie({}).target, { type: 'title', tmdbId: -2, mediaType: 'movie' });
});

test('a row about a person leads with their name and opens them', () => {
  const item = notificationItem(row('p', 'new_follower', 1, { actor_display_name: 'Tom Reilly', actor_username: 'tom', actor_avatar_url: 'https://example.test/a.png' }));
  assert.equal(item.kind, 'person');
  assert.equal(item.headline, 'Tom Reilly started following you');
  assert.equal(item.name, 'Tom Reilly');
  assert.deepEqual(item.target, { type: 'person', username: 'tom', notification: 'new_follower' });
});

test('the weekly smart lists roll-up carries its lists', () => {
  const item = notificationItem(row('d', 'smart_list_digest', 1, { smart_list_digest: { count: 3, lists: [{ id: 'l1', name: 'Short comedies', count: 3 }], posters: [] } }));
  assert.equal(item.kind, 'digest');
  assert.equal(item.detail, 'Short comedies (3)');
  assert.deepEqual(item.target, { type: 'smartLists', lists: [{ id: 'l1', name: 'Short comedies', count: 3 }] });
});

test('the feed is today, then everything earlier, and requests are left to their card', () => {
  const feed = notificationFeed([
    row('a', 'new_episode', 2, { tmdb_id: -1, media_type: 'tv', media_title: 'Quiet Days', season_number: 1, episode_number: 2 }),
    row('r', 'follow_request', 3, { actor_username: 'lena' }),
    row('f1', 'new_follower', 26, { actor_username: 'tom' }),
    row('f2', 'new_follower', 27, { actor_username: 'jo' }),
    row('m', 'movie_release', 80, { tmdb_id: -2, media_type: 'movie', media_title: 'Past Summers' }),
  ], NOW);
  assert.deepEqual(feed.map(group => [group.key, group.items.map(item => item.id)]), [['today', ['a']], ['earlier', ['f1', 'f2', 'm']]]);
  assert.deepEqual(notificationFeed([], NOW), []);
  assert.deepEqual(notificationFeed([row('m', 'movie_release', 80, { tmdb_id: -2, media_type: 'movie' })], NOW).map(group => group.key), ['earlier']);
});
