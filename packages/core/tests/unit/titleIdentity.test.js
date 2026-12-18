import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import {
  matchesTitle, findTitle, hasTitle, withoutTitle, heldOnlyAsOtherType, statedMediaType, normalizeTitleText,
  saveListItem, deleteListItem, saveFavorite,
} from '../../userMedia.js';
import { readAllPages } from '../../pagedRead.js';
import { createKeyedQueue, readWatchingRows } from '../../useWatching.js';
import { readFollows, readPeopleFeed } from '../../usePeopleFollows.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

/* TMDB numbers movies and TV separately, so one number names two unrelated
 * titles. The watchlist, favourites and watching code used to match on the
 * number alone: a movie and a show sharing it were one saved title, and
 * removing one removed (or favouriting one overwrote) the other.
 *
 * The number below is arbitrary. Nothing here calls TMDB, and the tests only
 * need a movie row and a show row that share it. */

const SHARED = 4242;
const MOVIE = { id: 'row-movie', list_id: 'l1', user_id: 'u1', tmdb_id: SHARED, media_type: 'movie', title: 'The Film' };
const SHOW = { id: 'row-show', list_id: 'l1', user_id: 'u1', tmdb_id: SHARED, media_type: 'tv', title: 'The Show' };
const OTHER = { id: 'row-other', list_id: 'l1', user_id: 'u1', tmdb_id: 7, media_type: 'movie', title: 'Another' };

/** The key the tables have today, and the one they would have with media_type added. */
const LIST_KEY_TODAY = ['list_id', 'tmdb_id'];
const LIST_KEY_WITH_TYPE = ['list_id', 'tmdb_id', 'media_type'];
const FAV_KEY_TODAY = ['user_id', 'tmdb_id'];

function withClient(opts) {
  const client = createInMemorySupabase(opts);
  configure({ supabaseClient: client });
  return client;
}

/* ── In-memory matching (what isInList / isFavorite / removeFromList use) ── */

test('a movie and a show with the same number are two tracked titles', () => {
  const items = [MOVIE, SHOW, OTHER];
  assert.equal(findTitle(items, SHARED, 'movie'), MOVIE);
  assert.equal(findTitle(items, SHARED, 'tv'), SHOW);
});

test('membership with a type answers for that type only', () => {
  assert.equal(!!findTitle([MOVIE], SHARED, 'movie'), true);
  assert.equal(!!findTitle([MOVIE], SHARED, 'tv'), false, 'the movie being saved does not make the show saved');
  assert.equal(!!findTitle([SHOW], SHARED, 'tv'), true);
  assert.equal(!!findTitle([SHOW], SHARED, 'movie'), false);
});

test('removing one of the pair leaves the other', () => {
  assert.deepEqual(withoutTitle([MOVIE, SHOW, OTHER], SHARED, 'movie'), [SHOW, OTHER]);
  assert.deepEqual(withoutTitle([MOVIE, SHOW, OTHER], SHARED, 'tv'), [MOVIE, OTHER]);
});

test('old calls with only a number behave as before', () => {
  assert.equal(!!findTitle([SHOW], SHARED), true);
  assert.equal(!!findTitle([SHOW], String(SHARED)), true, 'a numeric string still matches');
  assert.equal(!!findTitle([OTHER], SHARED), false);
  assert.equal(!!findTitle([SHOW], SHARED, null), true);
  assert.equal(!!findTitle([SHOW], SHARED, 'not-a-type'), true, 'an unreadable type is treated as not given');
  assert.deepEqual(withoutTitle([MOVIE, OTHER], SHARED), [OTHER]);
});

test('"show" and "series" are read as tv, and a row with no readable type still matches', () => {
  assert.equal(matchesTitle(SHOW, SHARED, 'show'), true);
  assert.equal(matchesTitle(SHOW, SHARED, 'series'), true);
  assert.equal(matchesTitle({ tmdb_id: SHARED, media_type: null }, SHARED, 'tv'), true, 'nothing saved may become unreachable');
  assert.equal(matchesTitle(null, SHARED, 'tv'), false);
});

test('statedMediaType never guesses', () => {
  assert.equal(statedMediaType({ id: 1, media_type: 'tv' }), 'tv');
  assert.equal(statedMediaType({ id: 1, type: 'show' }), 'tv');
  assert.equal(statedMediaType({ id: 1 }), undefined, 'no fallback to movie');
  assert.equal(statedMediaType(null), undefined);
});

test('heldOnlyAsOtherType spots a typed remove aimed at the wrong title', () => {
  assert.equal(heldOnlyAsOtherType([SHOW], SHARED, 'movie'), true);
  assert.equal(heldOnlyAsOtherType([MOVIE, SHOW], SHARED, 'movie'), false);
  assert.equal(heldOnlyAsOtherType([SHOW], SHARED), false, 'no type given: the old number-only remove proceeds');
  assert.equal(heldOnlyAsOtherType([], SHARED, 'movie'), false, 'nothing loaded: let the typed delete run');
});

/* ── Old rows saved with the wrong type ──
 * Every save path has stored 'movie' for an item that arrived with no
 * media_type, so a show can sit in the table as a movie. The name is the
 * evidence that it is the same title and not the other one with that number. */

const LEGACY = { id: 'row-legacy', list_id: 'l1', user_id: 'u1', tmdb_id: SHARED, media_type: 'movie', title: 'Severance' };
const AS_SHOW = { id: SHARED, media_type: 'tv', name: 'Severance' };

test('a mistyped old row with a matching name reads as saved and is removable', () => {
  assert.equal(hasTitle([LEGACY], SHARED, AS_SHOW), true);
  assert.equal(findTitle([LEGACY], SHARED, AS_SHOW), LEGACY);
  assert.equal(heldOnlyAsOtherType([LEGACY], SHARED, AS_SHOW), false, 'the remove goes ahead');
  assert.deepEqual(withoutTitle([LEGACY, OTHER], SHARED, AS_SHOW), [OTHER]);
  // Spelling differences that are not differences.
  assert.equal(hasTitle([{ ...LEGACY, title: '  SEVERANCE! ' }], SHARED, AS_SHOW), true);
  assert.equal(hasTitle([{ ...LEGACY, title: 'Amélie' }], SHARED, { media_type: 'tv', title: 'Amelie' }), true);
  assert.equal(hasTitle([{ ...LEGACY, title: 'Original Name' }], SHARED, { media_type: 'tv', name: 'Translated', original_name: 'Original Name' }), true);
  assert.equal(normalizeTitleText(' The  Office: (US) '), 'the office us');
});

test('a true collision with different names stays two titles', () => {
  const show = { id: SHARED, media_type: 'tv', name: 'The Show' };
  assert.equal(hasTitle([MOVIE], SHARED, show), false, 'the film being saved does not make the show saved');
  assert.equal(findTitle([MOVIE], SHARED, show), undefined);
  assert.equal(heldOnlyAsOtherType([MOVIE], SHARED, show), true, 'a remove of the show must not touch the film');
  assert.deepEqual(withoutTitle([MOVIE, OTHER], SHARED, show), [MOVIE, OTHER]);
  // Both saved: each ref finds its own row, never the other's.
  assert.equal(findTitle([MOVIE, SHOW], SHARED, show), SHOW);
  assert.equal(findTitle([MOVIE, SHOW], SHARED, { media_type: 'movie', title: 'The Film' }), MOVIE);
  // A row of the stated type wins over a name match on the other type.
  const twin = { ...SHOW, id: 'row-twin', title: 'The Film' };
  assert.equal(findTitle([twin, MOVIE], SHARED, { media_type: 'movie', title: 'The Film' }), MOVIE);
});

test('a caller with a type but no name: membership stays "saved", a remove does not touch the other type', () => {
  for (const ref of ['tv', { media_type: 'tv' }, { media_type: 'tv', title: '' }]) {
    assert.equal(hasTitle([LEGACY], SHARED, ref), true, 'reads as saved, as it did before types were checked');
    assert.equal(findTitle([LEGACY], SHARED, ref), undefined, 'but there is no row it may act on');
    assert.equal(heldOnlyAsOtherType([LEGACY], SHARED, ref), true, 'so a remove is refused');
    assert.deepEqual(withoutTitle([LEGACY], SHARED, ref), [LEGACY]);
  }
  assert.equal(hasTitle([], SHARED, 'tv'), false);
  assert.equal(hasTitle([OTHER], SHARED, 'tv'), false);
});

test('a caller with no type at all is number-only for every operation, with or without a name', () => {
  for (const ref of [undefined, null, { title: 'Anything' }]) {
    assert.equal(hasTitle([LEGACY], SHARED, ref), true);
    assert.equal(findTitle([LEGACY], SHARED, ref), LEGACY);
    assert.equal(heldOnlyAsOtherType([LEGACY], SHARED, ref), false);
    assert.deepEqual(withoutTitle([LEGACY, OTHER], SHARED, ref), [OTHER]);
  }
});

test('saveListItem: a 23505 from a mistyped old row with the same name is "already saved", and the row is left as stored', async () => {
  const client = withClient({ tables: { list_items: [LEGACY] }, unique: { list_items: LIST_KEY_TODAY } });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: AS_SHOW });

  assert.equal(result.error, null);
  assert.equal(result.data.id, 'row-legacy');
  assert.deepEqual(client.__db.tables.list_items, [LEGACY], 'media_type is not rewritten here');
});

test('saveFavorite: a mistyped old favourite with the same name is "already a favourite"', async () => {
  const legacyFav = { id: 'fav-legacy', user_id: 'u1', tmdb_id: SHARED, media_type: 'movie', title: 'Severance', poster_path: null, genre_ids: [] };
  const client = withClient({ tables: { user_favourites: [legacyFav] }, unique: { user_favourites: FAV_KEY_TODAY } });

  const result = await saveFavorite({ userId: 'u1', item: AS_SHOW });

  assert.equal(result.error, null);
  assert.equal(result.data.id, 'fav-legacy');
  assert.deepEqual(client.__db.tables.user_favourites, [legacyFav]);
});

/* ── list_items writes ── */

test('saveListItem: with today\'s key, the other type holding the number is a failed save, not "already saved"', async () => {
  const client = withClient({ tables: { list_items: [MOVIE] }, unique: { list_items: LIST_KEY_TODAY } });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: { id: SHARED, name: 'The Show', media_type: 'tv' } });

  assert.equal(result.data, null, 'the movie row must not be handed back as the saved show');
  assert.equal(result.error?.code, '23505', 'the caller gets the error and reports the failed save');
  assert.deepEqual(client.__db.tables.list_items, [MOVIE], 'the movie is untouched');
});

test('saveListItem: a true duplicate of the same type is still "already saved"', async () => {
  withClient({ tables: { list_items: [MOVIE] }, unique: { list_items: LIST_KEY_TODAY } });

  const result = await saveListItem({ listId: 'l1', userId: 'u1', item: { id: SHARED, title: 'The Film', media_type: 'movie' } });

  assert.equal(result.error, null);
  assert.equal(result.data.id, 'row-movie');
});

test('saveListItem: if the key gains media_type, both save, and a duplicate is still recovered', async () => {
  const client = withClient({ tables: { list_items: [MOVIE] }, unique: { list_items: LIST_KEY_WITH_TYPE } });

  const show = await saveListItem({ listId: 'l1', userId: 'u1', item: { id: SHARED, name: 'The Show', media_type: 'tv' } });
  assert.equal(show.error, null);
  assert.equal(show.data.media_type, 'tv');
  assert.equal(client.__db.tables.list_items.length, 2);

  // Two rows now share the number. The recovery read must not trip over that.
  const again = await saveListItem({ listId: 'l1', userId: 'u1', item: { id: SHARED, name: 'The Show', media_type: 'tv' } });
  assert.equal(again.error, null);
  assert.equal(again.data.id, show.data.id);
  assert.equal(client.__db.tables.list_items.length, 2);
});

test('deleteListItem with a type removes that title only', async () => {
  const client = withClient({ tables: { list_items: [MOVIE, SHOW, OTHER] } });

  const { error } = await deleteListItem({ listId: 'l1', tmdbId: SHARED, userId: 'u1', mediaType: 'movie' });

  assert.equal(error, null);
  assert.deepEqual(client.__db.tables.list_items.map(r => r.id), ['row-show', 'row-other']);
});

test('deleteListItem without a type deletes by number, as before', async () => {
  const client = withClient({ tables: { list_items: [SHOW, OTHER] } });

  await deleteListItem({ listId: 'l1', tmdbId: SHARED, userId: 'u1' });

  assert.deepEqual(client.__db.tables.list_items.map(r => r.id), ['row-other']);
});

/* ── user_favourites writes ── */

test('saveFavorite never overwrites the other type\'s favourite', async () => {
  const movieFav = { id: 'fav-movie', user_id: 'u1', tmdb_id: SHARED, media_type: 'movie', title: 'The Film', poster_path: '/film.jpg', genre_ids: [18] };
  const client = withClient({ tables: { user_favourites: [movieFav] }, unique: { user_favourites: FAV_KEY_TODAY } });

  const result = await saveFavorite({ userId: 'u1', item: { id: SHARED, name: 'The Show', media_type: 'tv', poster_path: '/show.jpg' } });

  assert.equal(result.data, null);
  assert.equal(result.error?.code, '23505', 'reported as a failed save');
  assert.deepEqual(client.__db.tables.user_favourites, [movieFav], 'the movie is still the favourite, unchanged');
});

test('saveFavorite: already a favourite (same type) is success; a new one is inserted', async () => {
  const movieFav = { id: 'fav-movie', user_id: 'u1', tmdb_id: SHARED, media_type: 'movie', title: 'The Film', poster_path: null, genre_ids: [] };
  const client = withClient({ tables: { user_favourites: [movieFav] }, unique: { user_favourites: FAV_KEY_TODAY } });

  const same = await saveFavorite({ userId: 'u1', item: { id: SHARED, title: 'The Film', media_type: 'movie' } });
  assert.equal(same.error, null);
  assert.equal(same.data.id, 'fav-movie');

  const fresh = await saveFavorite({ userId: 'u1', item: { id: 7, title: 'Another', media_type: 'movie', genre_ids: [35] } });
  assert.equal(fresh.error, null);
  assert.equal(fresh.data.tmdb_id, 7);
  assert.deepEqual(fresh.data.genre_ids, [35]);
  assert.equal(client.__db.tables.user_favourites.length, 2);
});

test('saveFavorite surfaces a real write error', async () => {
  const client = withClient({ tables: { user_favourites: [] }, unique: { user_favourites: FAV_KEY_TODAY } });
  client.failNext('user_favourites', 'upsert', { code: '42501', message: 'permission denied' });

  const result = await saveFavorite({ userId: 'u1', item: { id: 7, title: 'Another', media_type: 'movie' } });

  assert.equal(result.error.code, '42501');
  assert.equal(result.data, null);
});

/* ── Reads past the 1,000-row cap ── */

test('readAllPages keeps reading until a short page, and throws rather than return part of a list', async () => {
  const calls = [];
  const rows = await readAllPages(async (from, to) => {
    calls.push([from, to]);
    return { data: Array.from({ length: from === 4 ? 1 : 2 }, (_, i) => from + i), error: null };
  }, 2);
  assert.deepEqual(rows, [0, 1, 2, 3, 4]);
  assert.deepEqual(calls, [[0, 1], [2, 3], [4, 5]]);

  await assert.rejects(
    readAllPages(async (from) => (from === 0 ? { data: [1, 2], error: null } : { data: null, error: { message: 'boom' } }), 2),
    { message: 'boom' },
  );
});

test('readWatchingRows returns every show past 1,000, each once', async () => {
  const mine = Array.from({ length: 2300 }, (_, i) => ({
    id: `w-${String(i).padStart(5, '0')}`, user_id: 'u1', tmdb_id: i + 1, title: `Show ${i}`, updated_at: '2026-01-01T00:00:00Z',
  }));
  const theirs = [{ id: 'w-x', user_id: 'u2', tmdb_id: 1, title: 'Not mine', updated_at: '2026-01-01T00:00:00Z' }];
  withClient({ tables: { watching_progress: [...mine, ...theirs] } });

  const rows = await readWatchingRows('u1');

  assert.equal(rows.length, 2300);
  assert.equal(new Set(rows.map(r => r.id)).size, 2300, 'no row repeated across pages');
  assert.ok(rows.every(r => r.user_id === 'u1'));
});

test('readWatchingRows throws when a later page fails', async () => {
  const client = withClient({
    tables: { watching_progress: Array.from({ length: 1000 }, (_, i) => ({ id: `w-${i}`, user_id: 'u1', tmdb_id: i + 1 })) },
  });
  client.beforeNext('watching_progress', 'select', () => client.failNext('watching_progress', 'select', { message: 'connection reset' }));

  await assert.rejects(readWatchingRows('u1'), { message: 'connection reset' });
});

test('readFollows and readPeopleFeed read past 1,000 and surface a failed read', async () => {
  const follows = Array.from({ length: 1200 }, (_, i) => ({ user_id: 'u1', tmdb_person_id: i + 1, name: `Person ${i % 50}`, profile_path: null, known_for: null }));
  const feed = Array.from({ length: 1500 }, (_, i) => ({
    tmdb_person_id: (i % 3) + 1, media_type: i % 2 ? 'tv' : 'movie', tmdb_id: i + 1, season_number: 0, release_date: '2026-12-01',
  }));
  const client = withClient({ tables: { person_alerts: follows, people_feed: [...feed, { tmdb_person_id: 1, media_type: 'movie', tmdb_id: 99999, season_number: 0, release_date: '2020-01-01' }] } });

  assert.equal((await readFollows('u1')).length, 1200);

  const rows = await readPeopleFeed([1, 2, 3], '2026-10-01');
  assert.equal(rows.length, 1500, 'the old title is out of range; everything else is read');
  assert.equal(new Set(rows.map(r => `${r.tmdb_person_id}:${r.media_type}:${r.tmdb_id}`)).size, 1500);

  client.failNext('person_alerts', 'select', { message: 'offline' });
  await assert.rejects(readFollows('u1'), { message: 'offline' });
});

/* ── Episode ticks ── */

test('two quick ticks on one show advance two episodes, each written once', async () => {
  const queue = createKeyedQueue();
  let pointer = 1;         // what the hook's ref holds
  const writes = [];
  // One tick: read the pointer, wait on the network, write pointer + 1.
  const tick = () => queue('show', async () => {
    const from = pointer;
    await new Promise(resolve => setTimeout(resolve, 5));
    writes.push(from + 1);
    pointer = from + 1;
    return pointer;
  });

  const [first, second] = await Promise.all([tick(), tick()]);

  assert.deepEqual([first, second], [2, 3]);
  assert.deepEqual(writes, [2, 3], 'not [2, 2]: the second tap starts from where the first landed');
});

test('ticks on different shows do not wait for each other, and a failed tick does not block the next', async () => {
  const queue = createKeyedQueue();
  const order = [];
  const slow = queue('a', async () => { await new Promise(r => setTimeout(r, 20)); order.push('a'); });
  const fast = queue('b', async () => { order.push('b'); });
  await Promise.all([slow, fast]);
  assert.deepEqual(order, ['b', 'a']);

  const failed = queue('a', async () => { throw new Error('nope'); });
  const after = queue('a', async () => 'ran');
  await assert.rejects(failed, { message: 'nope' });
  assert.equal(await after, 'ran');
});
