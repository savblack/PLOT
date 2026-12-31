import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_SCOPE_PREFIXES, REACH_CEILING, anilistIsOnTmdb, resultRank, resultReach, weaveCatalogResults } from '@plot/core/search.js';
import { classifySearchResults, demotePlaceholderTitles, isPlaceholderTitle, matchLibrary, mergeSearchResults, parseSearchQuery, parseSearchScope, pickLeadingMatch, pushRecentSearch, rankSearchResults } from '@plot/core/search.js';

test('classifySearchResults keeps playable movie and tv results', () => {
  const result = classifySearchResults([
    { id: 1, media_type: 'movie', title: 'Inception', poster_path: '/x.jpg' },
    { id: 2, media_type: 'person', name: 'Christopher Nolan' },
  ]);

  assert.equal(result.emptyMode, 'none');
  assert.deepEqual(result.filtered.map(item => item.id), [1]);
});

test('classifySearchResults shows title guidance when only person results remain', () => {
  const result = classifySearchResults([
    { id: 2, media_type: 'person', name: 'Christopher Nolan' },
  ]);

  assert.equal(result.emptyMode, 'title-guidance');
  assert.deepEqual(result.filtered, []);
});

test('classifySearchResults keeps the generic empty state for non-person misses', () => {
  const result = classifySearchResults([
    { id: 3, media_type: 'collection', name: 'Unknown Collection' },
  ]);

  assert.equal(result.emptyMode, 'generic');
  assert.deepEqual(result.filtered, []);
});

test('parseSearchQuery reads type and year intent out of a typed query', () => {
  assert.deepEqual(parseSearchQuery('7 up tv series'), {
    title: '7 up', mediaType: 'tv', year: null, rawQuery: '7 up tv series',
  });
  assert.deepEqual(parseSearchQuery('the bear 2022'), {
    title: 'the bear', mediaType: null, year: 2022, rawQuery: 'the bear 2022',
  });
});

test('rankSearchResults puts the exact title above a more popular near-miss', () => {
  const ranked = rankSearchResults([
    { id: 1, media_type: 'tv', name: 'The Office Movers', popularity: 500 },
    { id: 2, media_type: 'tv', name: 'The Office', popularity: 9 },
  ], { title: 'the office', rawQuery: 'the office tv show', mediaType: 'tv' });

  assert.deepEqual(ranked.map(r => r.id), [2, 1]);
});

test('parseSearchScope reads the @ and / prefixes and leaves everything else alone', () => {
  // The full rule, with accounts and people both searchable.
  const all = ALL_SCOPE_PREFIXES;
  assert.deepEqual(parseSearchScope('@sam', all), { scope: 'friends', term: 'sam' });
  assert.deepEqual(parseSearchScope('/ damon', all), { scope: 'people', term: 'damon' });
  assert.deepEqual(parseSearchScope('  dune 2021 ', all), { scope: 'all', term: 'dune 2021' });
  assert.deepEqual(parseSearchScope('', all), { scope: 'all', term: '' });
  assert.deepEqual(parseSearchScope('@', all), { scope: 'friends', term: '' });
});

test('with public profiles hidden, @ is searched as typed; / still means people', () => {
  assert.deepEqual(parseSearchScope('@sam', { '/': 'people' }), { scope: 'all', term: '@sam' });
  assert.deepEqual(parseSearchScope('/ damon', { '/': 'people' }), { scope: 'people', term: 'damon' });
  // Public profiles are back on (28 Dec 2026): by default @ means friends again.
  assert.deepEqual(parseSearchScope('@sam'), { scope: 'friends', term: 'sam' });
  assert.deepEqual(parseSearchScope('/ damon'), { scope: 'people', term: 'damon' });
  // A prefix that is not in use at all is just text.
  assert.deepEqual(parseSearchScope('/ damon', {}), { scope: 'all', term: '/ damon' });
});

const buckets = {
  collections: [{ id: 1, name: 'A Collection' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }],
  titles: Array.from({ length: 10 }, (_, i) => ({ id: 100 + i, media_type: i % 2 ? 'tv' : 'movie', title: `T${i}` }))
    .concat([{ id: 999, media_type: 'person', name: 'Not a title' }]),
  people: [{ id: 7, name: 'Someone' }, { id: 8, name: 'Adult', adult: true }, { id: 9, name: 'Other' }],
  friends: [{ id: 'u1', username: 'one' }, { id: 'u2' }, { id: 'u3', username: 'three' }],
};

test('mergeSearchResults orders franchise, titles, people, friends and caps each bucket', () => {
  const items = mergeSearchResults(buckets);
  const kinds = items.map(i => i.kind);
  assert.deepEqual(kinds.slice(0, 2), ['collection', 'collection']);
  assert.equal(kinds.filter(k => k === 'title').length, 8);
  assert.deepEqual(kinds.slice(-4), ['person', 'person', 'friend', 'friend']);
  // Keys are unique across kinds even when TMDB ids collide.
  assert.equal(new Set(items.map(i => i.key)).size, items.length);
  // Non-title media and adult people are dropped; a friend without a username too.
  assert.ok(!items.some(i => i.data.id === 999));
  assert.ok(!items.some(i => i.data.name === 'Adult'));
  assert.ok(!items.some(i => i.data.id === 'u2'));
});

test('mergeSearchResults keeps a franchise whose name differs from the search only by articles', () => {
  const items = mergeSearchResults({
    collections: [{ id: 1, name: 'The Fast and the Furious Collection' }],
    titles: [{ id: 10, media_type: 'movie', title: 'The Fast and the Furious' }],
  }, { term: 'fast and furious' });
  assert.deepEqual(items.map(i => i.kind), ['collection', 'title']);
});

test('mergeSearchResults drops a franchise whose name does not contain the search', () => {
  const items = mergeSearchResults({
    collections: [{ id: 1, name: 'Dune Collection' }, { id: 2, name: 'The Princess Diaries Collection' }],
    titles: [{ id: 10, media_type: 'movie', title: 'Dune' }],
  }, { term: 'dune' });
  assert.deepEqual(items.map(i => i.data.name || i.data.title), ['Dune Collection', 'Dune']);
});

test('mergeSearchResults honours a scope and skips the caps for it', () => {
  const friends = mergeSearchResults({ ...buckets, friends: Array.from({ length: 6 }, (_, i) => ({ id: `u${i}`, username: `u${i}` })) }, { scope: 'friends' });
  assert.equal(friends.length, 6);
  assert.ok(friends.every(i => i.kind === 'friend'));
  const people = mergeSearchResults(buckets, { scope: 'people' });
  assert.deepEqual(people.map(i => i.data.id), [7, 9]);
});

test('demotePlaceholderTitles moves poster-less, dateless or unvoted stubs after real titles', () => {
  const real = { id: 1, poster_path: '/p.jpg', release_date: '2016-07-28', vote_count: 4000 };
  const stubNoDate = { id: 2, poster_path: null, release_date: '', vote_count: 40 };
  const stubFewVotes = { id: 3, poster_path: null, release_date: '2022-01-01', vote_count: 2 };
  const datedVoted = { id: 4, poster_path: null, release_date: '2022-01-01', vote_count: 20 };
  assert.deepEqual(demotePlaceholderTitles([stubNoDate, real, stubFewVotes, datedVoted]).map(r => r.id), [1, 4, 2, 3]);
  assert.equal(isPlaceholderTitle(datedVoted), false);
});

test('pickLeadingMatch lifts an exact person or friend only when no title answers the query', () => {
  const people = [{ id: 1, name: 'Greta Gerwig' }];
  const friends = [{ id: 'u1', username: 'gretag', display_name: 'Greta' }];
  assert.deepEqual(pickLeadingMatch({ titles: [{ title: 'Greta' }], people, friends }, 'greta gerwig'), { kind: 'person', data: people[0] });
  // A friend's exact username wins over a person.
  assert.deepEqual(pickLeadingMatch({ titles: [], people, friends }, 'gretag'), { kind: 'friend', data: friends[0] });
  // A title that answers the query keeps its place.
  assert.equal(pickLeadingMatch({ titles: [{ title: 'Dune', poster_path: '/d.jpg', release_date: '2021-10-22', vote_count: 12000 }], people: [{ id: 2, name: 'Dune' }] }, 'dune'), null);
  assert.equal(pickLeadingMatch({ titles: [], people, friends }, 'ger'), null);
  // An obscure title that happens to carry the name does not block the lift;
  // only a title people have actually rated does.
  const obscure = { title: 'Greta Gerwig', poster_path: '/g.jpg', release_date: '2024-01-01', vote_count: 3 };
  assert.deepEqual(pickLeadingMatch({ titles: [obscure], people, friends }, 'greta gerwig'), { kind: 'person', data: people[0] });
});

test('mergeSearchResults puts the leading match first, once, and skips excluded titles', () => {
  const items = mergeSearchResults({
    titles: [{ id: 5, media_type: 'movie', title: 'Frances Ha' }, { id: 6, media_type: 'movie', title: 'Barbie' }],
    people: [{ id: 1, name: 'Greta Gerwig' }, { id: 2, name: 'Greta Garbo' }],
  }, { term: 'greta gerwig', exclude: ['movie-6'] });
  assert.deepEqual(items.map(i => i.key), ['person-1', 'title-movie-5', 'person-2']);
});

test('matchLibrary finds the viewer’s own titles, one row per title, best match first', () => {
  const rows = [
    { tmdb_id: 1, media_type: 'tv', title: 'Severance', status: 'watching' },
    { tmdb_id: 2, media_type: 'movie', title: 'The Severed Sun', status: 'saved' },
    { tmdb_id: 1, media_type: 'tv', title: 'Severance', status: 'watched' },
    { tmdb_id: 3, media_type: 'movie', title: 'Dune', status: 'watched' },
  ];
  const items = matchLibrary('sever', rows);
  assert.deepEqual(items.map(i => i.key), ['library-tv-1', 'library-movie-2']);
  assert.equal(items[0].data.status, 'watching');
  assert.deepEqual(matchLibrary('s', rows), []);
});

test('pushRecentSearch dedupes case-insensitively, keeps the newest first and caps the list', () => {
  let recent = [];
  for (const term of ['Dune', 'severance', 'DUNE', 'bourne', 'the bear', 'alien', 'wicked']) recent = pushRecentSearch(recent, term);
  assert.deepEqual(recent, ['wicked', 'alien', 'the bear', 'bourne', 'DUNE']);
  assert.deepEqual(pushRecentSearch(['dune'], ' d '), ['dune']);
});

// Made-up titles and inline ids throughout: nothing here names a catalog row.
const title = (id, name) => ({ kind: 'title', key: `title-movie-${id}`, data: { id, media_type: 'movie', title: name } });
const order = (items) => items.map(item => `${item.kind}:${item.data.title || item.data.name}`);
// The same, with the numbers its source gave (made up here, on TMDB's scale).
const screen = (id, name, more = {}) => ({ kind: 'title', key: `title-movie-${id}`, data: { id, media_type: 'movie', title: name, ...more } });

test('weaveCatalogResults puts a book above movies that answer the search less well', () => {
  const items = [title(1, 'Night Garden Returns'), title(2, 'The Other Night Garden Story')];
  const woven = weaveCatalogResults(items, [{ id: 'b1', kind: 'book', title: 'Night Garden' }], 'night garden');
  assert.deepEqual(order(woven), ['catalog:Night Garden', 'title:Night Garden Returns', 'title:The Other Night Garden Story']);
  assert.equal(woven[0].key, 'catalog-b1');
});

test('weaveCatalogResults takes turns when books and movies match equally well', () => {
  const items = [title(1, 'Night Garden One'), title(2, 'Night Garden Two'), title(3, 'Night Garden Three')];
  const books = [{ id: 'b1', kind: 'book', title: 'Night Garden Book' }, { id: 'b2', kind: 'game', title: 'Night Garden Game' }];
  assert.deepEqual(order(weaveCatalogResults(items, books, 'night garden')), [
    'title:Night Garden One', 'catalog:Night Garden Book', 'title:Night Garden Two', 'catalog:Night Garden Game', 'title:Night Garden Three',
  ]);
});

test('weaveCatalogResults never reorders the movies among themselves', () => {
  // The second movie answers better than the first; its source put it second, and it stays second.
  const items = [title(1, 'Night Garden: The Long Version'), title(2, 'Night Garden'), title(3, 'Night Garden Again')];
  const woven = weaveCatalogResults(items, [{ id: 'b1', kind: 'book', title: 'Night Garden' }], 'night garden');
  assert.deepEqual(order(woven).filter(row => row.startsWith('title:')), ['title:Night Garden: The Long Version', 'title:Night Garden', 'title:Night Garden Again']);
  // The book answers as well as the best movie still to come, so the two take
  // turns from the top: it does not jump a run it only ties with.
  assert.deepEqual(order(woven), ['title:Night Garden: The Long Version', 'catalog:Night Garden', 'title:Night Garden', 'title:Night Garden Again']);
});

test('a weak first movie does not hold the well-known ones under a run of books', () => {
  const items = [
    screen(1, 'Night Garden', { vote_count: 0, popularity: 30 }),
    screen(2, 'Night Garden and the First Year', { vote_count: 30000 }),
    screen(3, 'Night Garden and the Second Year', { vote_count: 24000 }),
  ];
  const catalog = [
    { id: 'b1', kind: 'book', title: 'Night Garden and the First Year', reach: 25000 },
    { id: 'b2', kind: 'book', title: 'Night Garden and the Second Year', reach: 7000 },
  ];
  assert.deepEqual(weaveCatalogResults(items, catalog, 'night garden').map(item => item.key), [
    'title-movie-1', 'catalog-b1', 'title-movie-2', 'title-movie-3', 'catalog-b2',
  ]);
});

test('weaveCatalogResults leaves franchises first and people last, and skips a result with no id', () => {
  const items = [
    { kind: 'collection', key: 'collection-9', data: { id: 9, name: 'Night Garden Collection' } },
    title(1, 'Something Else Entirely'),
    { kind: 'person', key: 'person-5', data: { id: 5, name: 'Night Gardener' } },
  ];
  const woven = weaveCatalogResults(items, [{ id: 'b1', kind: 'book', title: 'Night Garden' }, { id: null, kind: 'book', title: 'No id yet' }], 'night garden');
  assert.deepEqual(woven.map(item => item.kind), ['collection', 'catalog', 'title', 'person']);
});

test('weaveCatalogResults with no movie or show puts books before people, and changes nothing with no books', () => {
  const person = { kind: 'person', key: 'person-5', data: { id: 5, name: 'Night Gardener' } };
  assert.deepEqual(weaveCatalogResults([person], [{ id: 'b1', kind: 'book', title: 'Night Garden' }], 'night').map(item => item.kind), ['catalog', 'person']);
  const items = [title(1, 'Night Garden')];
  assert.equal(weaveCatalogResults(items, [], 'night'), items);
});

// What most people mean comes first, whatever kind of thing it is (Savannah,
// 14 Dec 2026). Counts are made up, on each source's own scale.

test('resultReach puts each source on its own scale, so a top game equals a top movie', () => {
  assert.equal(resultReach('game', { reach: REACH_CEILING.game }), 1);
  assert.equal(resultReach('screen', { vote_count: REACH_CEILING.screen }), 1);
  assert.equal(resultReach('book', { reach: REACH_CEILING.book }), 1);
  assert.equal(resultReach('audiobook', { reach: REACH_CEILING.book * 4 }), 1);
  // The same count means more on a smaller scale.
  assert.ok(resultReach('game', { reach: 5000 }) > resultReach('screen', { vote_count: 5000 }));
  // Nothing known is zero, never NaN.
  for (const data of [{}, { reach: null }, { reach: 0 }, { reach: -4 }, { reach: 'many' }, undefined]) {
    assert.equal(resultReach('game', data), 0);
    assert.equal(resultReach('screen', data), 0);
  }
  // A movie that is not out has no votes; being looked up counts, for less than votes would.
  const upcoming = resultReach('screen', { vote_count: 0, popularity: 150 });
  assert.ok(upcoming > 0.7 && upcoming < 0.85, String(upcoming));
});

test('resultRank lets a well-known near match beat an unknown exact one, and never drops a match to zero', () => {
  assert.ok(resultRank(70, 1) > resultRank(100, 0.4));
  assert.ok(resultRank(100, 0) > resultRank(70, 0));
  assert.ok(resultRank(0, 0) > 0);
  assert.ok(resultRank(100, 0.5) > resultRank(0, 1));
});

test('a result whose whole name was typed never ranks below one whose name does not match, however famous', () => {
  assert.ok(resultRank(100, 0) > resultRank(0, 1));
  assert.ok(resultRank(90, 0) > resultRank(0, 1));
  // A well-known partial match can still lead it.
  assert.ok(resultRank(70, 1) > resultRank(100, 0));
  const items = [
    screen(1, 'Kim Possible', { vote_count: 2000, popularity: 60 }),
    screen(2, 'Weightlifting Fairy Kim Bok-joo', { vote_count: 900, popularity: 40 }),
  ];
  const catalog = [
    { id: 'b1', kind: 'book', title: 'Citizen Kim', reach: 0 },
    { id: 'b2', kind: 'book', title: 'Mass-participatory economy', reach: 3 },
  ];
  assert.deepEqual(order(weaveCatalogResults(items, catalog, 'citizen kim')), [
    'catalog:Citizen Kim', 'title:Kim Possible', 'title:Weightlifting Fairy Kim Bok-joo', 'catalog:Mass-participatory economy',
  ]);
});

test('a well-known game leads a little-known movie and book of the same name', () => {
  const items = [screen(1, 'Night Garden', { vote_count: 60 }), screen(2, 'Night Garden: The Making Of', { vote_count: 4 })];
  const catalog = [
    { id: 'b1', kind: 'book', title: 'Night Garden: The Official Guide', reach: 9 },
    { id: 'g1', kind: 'game', title: 'Night Garden', reach: 500 },
    { id: 'g2', kind: 'game', title: 'Night Garden V', reach: 6000 },
  ];
  assert.deepEqual(order(weaveCatalogResults(items, catalog, 'night garden')), [
    'catalog:Night Garden V', 'catalog:Night Garden', 'title:Night Garden',
    'catalog:Night Garden: The Official Guide', 'title:Night Garden: The Making Of',
  ]);
});

test('a well-known movie leads a little-known game of the same name, and a well-known book follows it', () => {
  const items = [screen(1, 'Night Garden', { vote_count: 16000 }), screen(2, 'Night Garden: Part Three', { vote_count: 0, popularity: 150 })];
  const catalog = [
    { id: 'g1', kind: 'game', title: 'Night Garden', reach: 60 },
    { id: 'b1', kind: 'book', title: 'Night Garden', reach: 4700 },
  ];
  assert.deepEqual(order(weaveCatalogResults(items, catalog, 'night garden')), [
    'title:Night Garden', 'catalog:Night Garden', 'title:Night Garden: Part Three', 'catalog:Night Garden',
  ]);
  assert.deepEqual(weaveCatalogResults(items, catalog, 'night garden').map(item => item.key), [
    'title-movie-1', 'catalog-b1', 'title-movie-2', 'catalog-g1',
  ]);
});

test('a title the viewer already saved stays first, however well known the rest is', () => {
  const own = { kind: 'library', key: 'library-movie-7', data: { tmdb_id: 7, media_type: 'movie', title: 'Night Garden Diaries' } };
  const woven = weaveCatalogResults([own, screen(1, 'Night Garden', { vote_count: 20000 })], [{ id: 'g1', kind: 'game', title: 'Night Garden', reach: 6000 }], 'night garden');
  assert.deepEqual(woven.map(item => item.key), ['library-movie-7', 'catalog-g1', 'title-movie-1']);
});

test('an anime ranks by AniList popularity against its own ceiling', () => {
  assert.equal(REACH_CEILING.anime, 150000);
  assert.equal(resultReach('anime', { reach: 150000 }), 1);
  assert.equal(resultReach('manga', { reach: 150000 }), 1);
  assert.equal(resultReach('anime', { reach: 0 }), 0);
  assert.equal(resultReach('anime', {}), 0);
  assert.ok(resultReach('anime', { reach: 15000 }) > resultReach('anime', { reach: 1500 }));
  // The same count is far less known as an anime than as a game.
  assert.ok(resultReach('anime', { reach: 5000 }) < resultReach('game', { reach: 5000 }));
});

test('weaveCatalogResults puts a popular anime and a modest manga above a stub movie, in rank order', () => {
  const items = [
    { kind: 'title', key: 'title-movie-1', data: { id: 1, media_type: 'movie', title: 'Night Garden', vote_count: 2 } },
  ];
  const catalog = [
    { id: 'm1', kind: 'manga', title: 'Night Garden', reach: 900 },
    { id: 'a1', kind: 'anime', title: 'Night Garden', reach: 140000 },
  ];
  assert.deepEqual(weaveCatalogResults(items, catalog, 'night garden').map(item => item.key), [
    'catalog-a1', 'catalog-m1', 'title-movie-1',
  ]);
});

// An anime TMDB already has is hidden; AniList fills in what TMDB lacks.
const ani = (extra = {}) => ({
  id: 'a1', kind: 'anime', source: 'anilist', title: 'Made-up Anime', altTitles: ['Mado-up Anime Romaji'], year: 2020, ...extra,
});
const tmdbTv = (data) => ({ kind: 'title', key: 't', data: { media_type: 'tv', ...data } });

test('anilistIsOnTmdb hides an anime when TMDB has the same show', () => {
  assert.equal(anilistIsOnTmdb(ani(), [tmdbTv({ name: 'Made-up Anime', first_air_date: '2020-04-01', genre_ids: [16, 10759] })]), true);
  // Matches on an alternate name, too.
  assert.equal(anilistIsOnTmdb(ani(), [tmdbTv({ name: 'Mado-up Anime Romaji', first_air_date: '2020-04-01' })]), true);
});

test('anilistIsOnTmdb treats a later season as the same show', () => {
  const season2 = ani({ title: 'Made-up Anime Season 2', altTitles: [], year: 2022 });
  assert.equal(anilistIsOnTmdb(season2, [tmdbTv({ name: 'Made-up Anime', first_air_date: '2020-04-01' })]), true);
});

test('anilistIsOnTmdb keeps an anime TMDB does not have, and a same-named live-action title', () => {
  assert.equal(anilistIsOnTmdb(ani(), []), false);
  assert.equal(anilistIsOnTmdb(ani(), [tmdbTv({ name: 'Something Else', first_air_date: '2020-04-01' })]), false);
  // Same name but not an animation: not the same title.
  assert.equal(anilistIsOnTmdb(ani(), [tmdbTv({ name: 'Made-up Anime', first_air_date: '2020-04-01', genre_ids: [18] })]), false);
  // A movie of the same name made years apart is a different title.
  assert.equal(anilistIsOnTmdb(ani(), [{ kind: 'title', key: 'm', data: { media_type: 'movie', title: 'Made-up Anime', release_date: '2001-01-01' } }]), false);
});

test('anilistIsOnTmdb never hides manga or a non-AniList result', () => {
  const items = [tmdbTv({ name: 'Made-up Anime', first_air_date: '2020-04-01' })];
  assert.equal(anilistIsOnTmdb(ani({ kind: 'manga' }), items), false);
  assert.equal(anilistIsOnTmdb(ani({ source: 'igdb' }), items), false);
});

test('weaveCatalogResults drops the AniList copy of a show TMDB returned', () => {
  const items = [tmdbTv({ name: 'Made-up Anime', first_air_date: '2020-04-01' })];
  const woven = weaveCatalogResults(items, [ani(), ani({ id: 'a2', title: 'Niche Only Anime', altTitles: [], year: 2018 })], 'made-up anime');
  const keys = woven.map((i) => i.key);
  assert.equal(keys.includes('catalog-a1'), false);
  assert.equal(keys.includes('catalog-a2'), true);
});
