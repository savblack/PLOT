import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PICK_TARGET, appendPickTitles, filterPickTab, loadPickTitles, pickKey, pickKind, pickProgress, pickStatus, removePick, setPick, splitPicks,
} from '../../onboardingPick5.js';
import { STAGE_B_ENABLED, STAGE_B_IPHONE_ENABLED } from '../../features.js';
import { ONBOARDING_FLOW } from '../../copy/onboardingFlow.js';

// Made-up rows. Ids are negative on purpose: they are not TMDB ids.
const movie = (i, extra = {}) => ({ id: -i, media_type: 'movie', poster_path: `/m${i}.jpg`, ...extra });
const show = (i, extra = {}) => ({ id: -i, media_type: 'tv', poster_path: `/t${i}.jpg`, ...extra });
const anime = (i) => show(i, { genre_ids: [16, 10759], original_language: 'ja' });

// Stage B is on for both: the iPhone app since 18 Dec 2026 and the web app since
// 21 Dec 2026, with the web sites behind the maintenance page (Savannah). Neither
// moves without her yes.
test('Stage B is on for web and the iPhone app', () => {
  assert.equal(STAGE_B_ENABLED, true);
  assert.equal(STAGE_B_IPHONE_ENABLED, true);
});

test('anime is Japanese animation; everything else is its TMDB type', () => {
  assert.equal(pickKind(movie(1)), 'movie');
  assert.equal(pickKind(show(1)), 'tv');
  assert.equal(pickKind(anime(1)), 'anime');
  assert.equal(pickKind(movie(2, { genre_ids: [16], original_language: 'ja' })), 'anime');
  // Animation from elsewhere, and live action from Japan, are not anime.
  assert.equal(pickKind(show(3, { genre_ids: [16], original_language: 'en' })), 'tv');
  assert.equal(pickKind(movie(4, { genre_ids: [18], original_language: 'ja' })), 'movie');
});

test('a tab keeps only its kind, and All keeps everything', () => {
  const items = [movie(1), show(2), anime(3)];
  assert.equal(filterPickTab(items, 'all').length, 3);
  assert.deepEqual(filterPickTab(items, 'movie'), [items[0]]);
  assert.deepEqual(filterPickTab(items, 'tv'), [items[1]]);
  assert.deepEqual(filterPickTab(items, 'anime'), [items[2]]);
});

test('a movie and a show that share an id are two picks', () => {
  assert.notEqual(pickKey(movie(7)), pickKey(show(7)));
  let picks = setPick([], movie(7), 'want');
  picks = setPick(picks, show(7), 'seen');
  assert.equal(picks.length, 2);
  assert.equal(pickStatus(picks, movie(7)), 'want');
  assert.equal(pickStatus(picks, show(7)), 'seen');
});

test('the same answer takes a pick back; the other answer replaces it', () => {
  let picks = setPick([], movie(1), 'want');
  assert.equal(pickStatus(picks, movie(1)), 'want');
  picks = setPick(picks, movie(1), 'seen');
  assert.equal(picks.length, 1);
  assert.equal(pickStatus(picks, movie(1)), 'seen');
  picks = setPick(picks, movie(1), 'seen');
  assert.deepEqual(picks, []);
  assert.equal(pickStatus(picks, movie(1)), null);
  assert.deepEqual(removePick(setPick([], show(2), 'want'), show(2)), []);
});

test('Continue unlocks at five picks, or once an import is queued', () => {
  const picks = [1, 2, 3].map((i) => ({ item: movie(i), status: 'want' }));
  assert.deepEqual(pickProgress(picks), { count: 3, remaining: 2, ready: false });
  assert.deepEqual(pickProgress(picks, { importQueued: true }), { count: 3, remaining: 2, ready: true });
  const seven = Array.from({ length: 7 }, (_, i) => ({ item: movie(i + 1), status: 'seen' }));
  assert.deepEqual(pickProgress(seven), { count: PICK_TARGET, remaining: 0, ready: true });
  assert.deepEqual(pickProgress([]), { count: 0, remaining: PICK_TARGET, ready: false });
});

test('the save gets wanted and seen titles apart', () => {
  const picks = [{ item: movie(1), status: 'want' }, { item: show(2), status: 'seen' }, { item: movie(3), status: 'want' }];
  const { want, seen } = splitPicks(picks);
  assert.deepEqual(want.map((i) => i.id), [-1, -3]);
  assert.deepEqual(seen.map((i) => i.id), [-2]);
});

test('each tab loads from its own source and stamps the type', async () => {
  const calls = [];
  const tmdb = {
    getTrending: async (type, time, pages) => { calls.push(['trending', type, time, pages]); return { results: [{ id: -1, poster_path: '/a.jpg' }, { id: -2, poster_path: null }] }; },
    discoverTV: async (params) => { calls.push(['discover', params]); return { results: [{ id: -3, poster_path: '/c.jpg', genre_ids: [16], original_language: 'ja' }] }; },
  };
  const movies = await loadPickTitles(tmdb, 'movie');
  assert.deepEqual(movies, { ok: true, items: [{ id: -1, poster_path: '/a.jpg', media_type: 'movie' }] });
  const shows = await loadPickTitles(tmdb, 'tv');
  assert.equal(shows.items[0].media_type, 'tv');
  const animeLoad = await loadPickTitles(tmdb, 'anime');
  assert.equal(animeLoad.ok, true);
  assert.equal(pickKind(animeLoad.items[0]), 'anime');
  assert.deepEqual(calls[0], ['trending', 'movie', 'week', [1, 2, 3]]);
  assert.deepEqual(calls[2], ['discover', { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc', page: 1 }]);
  // The grid scrolls on: each later batch is the next stretch of the same list.
  await loadPickTitles(tmdb, 'tv', 2);
  await loadPickTitles(tmdb, 'anime', 2);
  await loadPickTitles(tmdb, 'all', 1);
  assert.deepEqual(calls[3], ['trending', 'tv', 'week', [7, 8, 9]]);
  assert.equal(calls[4][1].page, 3);
  assert.deepEqual(calls[5], ['trending', 'all', 'week', [4, 5, 6]]);
});

test('a load that failed says so instead of showing an empty grid', async () => {
  const down = { getTrending: async () => ({ results: [] }), discoverTV: async () => null };
  assert.deepEqual(await loadPickTitles(down, 'movie'), { ok: false, items: [] });
  assert.deepEqual(await loadPickTitles(down, 'anime'), { ok: false, items: [] });
  const throws = { getTrending: async () => { throw new Error('offline'); }, discoverTV: async () => { throw new Error('offline'); } };
  assert.deepEqual(await loadPickTitles(throws, 'tv'), { ok: false, items: [] });
});

test('a later batch joins on without repeats, and nothing new ends the list', () => {
  const shown = [movie(1), show(2)];
  const joined = appendPickTitles(shown, [show(2), movie(3), movie(3)]);
  assert.deepEqual(joined.items.map((i) => i.id), [-1, -2, -3]);
  assert.equal(joined.done, false);
  const ended = appendPickTitles(shown, [movie(1)]);
  assert.equal(ended.items, shown);
  assert.equal(ended.done, true);
  assert.equal(appendPickTitles(shown, []).done, true);
});

test('the button counts down, and the copy has no em dashes', () => {
  const P = ONBOARDING_FLOW.pick5;
  assert.equal(P.moreToGo(2), '2 more to go');
  assert.equal(P.caption('Title', P.kinds.tv), 'Title · TV');
  const strings = JSON.stringify(P, (_, v) => (typeof v === 'function' ? v('x', 'y') : v));
  assert.ok(!strings.includes('—'));
});
