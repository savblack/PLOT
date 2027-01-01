// For You with books, games and anime (Savannah, 23 Dec 2026). Made-up rows
// and ids: nothing here names a real title, and the numbers are not TMDB,
// IGDB or AniList ids anyone looked up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogCards, catalogPickSeeds, catalogPicksRequestKey, catalogShare, CATALOG_SHARE_BASE, CATALOG_SHARE_MAX,
  forYouGroup, forYouLocked, leadWithTrackable, mixForYouDeck, orderByTaste, parseCatalogPicksKeep, plainDescription,
  serialiseCatalogPicksKeep, seedTitles, PICK_SEED_LIMITS, homeForYouMixed,
} from '../../catalogPicks.js';
import { buildForYouDeck, reasonText, emptyForYouPrefs, filterForYou, FOR_YOU_FILTERS, isPersonalPick, forYouMeta, notForMeChips, parseForYouPrefs } from '../../forYou.js';
import { typeAccess } from '../../freeType.js';
import { FOR_YOU } from '../../copy/forYou.js';
import { upgradeSheetContent, upgradeSheetGateFeature, upgradeSheetViewedFeature } from '../../upgradeSheet.js';

const lib = (n, kind, source, extra = {}, row = {}) => ({
  id: `lib-${n}`, media_item_id: `item-${n}`, status: 'finished', rating: null, ...row,
  media_items: { kind, source, source_id: String(n), title: `M${n}`, creators: [{ name: `Author ${n}`, role: 'author' }], ...extra },
});

test('seeds: games and anime played or loved, authors of books finished, the best-rated movies and shows', () => {
  const rows = [
    lib(11, 'game', 'igdb'),
    lib(12, 'game', 'igdb', {}, { status: 'planned' }), // only saved: not a taste signal
    lib(13, 'game', 'igdb', {}, { status: 'planned', rating: 4 }), // rated highly: it is
    lib(21, 'anime', 'anilist', {}, { status: 'in_progress' }),
    lib(22, 'manga', 'anilist'),
    lib(31, 'book', 'openlibrary', { source_id: 'OL1W' }),
    lib(32, 'book', 'openlibrary', { source_id: 'OL2W', creators: [{ name: 'author 31', role: 'author' }] }), // same author, other case
    lib(33, 'book', 'openlibrary', { source_id: 'OL3W' }, { status: 'in_progress' }), // not finished
  ];
  const history = [
    { tmdb_id: -1, media_type: 'movie', title: 'F1', rating: 6 },
    { tmdb_id: -2, media_type: 'tv', title: 'S2', rating: 10 },
    { tmdb_id: 3, media_type: 'movie', title: 'F3', rating: 8 },
    { tmdb_id: 4, media_type: 'tv', title: 'S4' },
    { tmdb_id: 5, media_type: 'movie', title: 'F5', rating: 2 },
  ];
  const seeds = catalogPickSeeds({ mediaRows: rows, history });
  assert.deepEqual(seeds.games, ['11', '13']);
  assert.deepEqual(seeds.anime, [{ kind: 'anime', id: '21' }, { kind: 'manga', id: '22' }]);
  assert.deepEqual(seeds.authors, ['Author 31']);
  // Only ids TMDB gave (positive), the highest rated first.
  assert.deepEqual(seeds.screen, [{ kind: 'movie', tmdbId: 3 }, { kind: 'movie', tmdbId: 5 }, { kind: 'tv', tmdbId: 4 }]);
  assert.deepEqual(seeds.popular, ['book', 'game', 'anime']);
});

test('seeds stay inside the function caps', () => {
  const rows = Array.from({ length: 9 }, (_, i) => lib(100 + i, 'game', 'igdb'));
  assert.equal(catalogPickSeeds({ mediaRows: rows }).games.length, PICK_SEED_LIMITS.games);
  const empty = catalogPickSeeds();
  assert.deepEqual([empty.games, empty.anime, empty.authors, empty.screen], [[], [], [], []]);
});

test('the day keep is reused only for the same day and the same question', () => {
  const request = catalogPickSeeds({ mediaRows: [lib(11, 'game', 'igdb')] });
  const key = catalogPicksRequestKey(request);
  const raw = serialiseCatalogPicksKeep({ day: '2026-12-23', request: key, picks: [{ item: { id: 'a' } }] });
  assert.deepEqual(parseCatalogPicksKeep(raw, { day: '2026-12-23', request: key }), [{ item: { id: 'a' } }]);
  assert.equal(parseCatalogPicksKeep(raw, { day: '2026-12-24', request: key }), null);
  assert.equal(parseCatalogPicksKeep(raw, { day: '2026-12-23', request: catalogPicksRequestKey(catalogPickSeeds()) }), null);
  assert.equal(parseCatalogPicksKeep('not json', { day: '2026-12-23', request: key }), null);
});

const pick = (id, kind, from = 'popular', seed = null, extra = {}) => ({
  item: { id, kind, title: `P-${id}`, coverUrl: `https://covers.example/${id}.jpg`, year: 2020, creators: [{ name: 'Maker', role: 'author' }], ...extra },
  from, seed,
});

test('catalogCards: an honest reason for each, and nothing owned, hidden, coverless or twice', () => {
  const titles = seedTitles({
    mediaRows: [lib(11, 'game', 'igdb')],
    history: [{ tmdb_id: 3, media_type: 'movie', title: 'F3' }],
  });
  const cards = catalogCards([
    pick('a', 'game', 'similar', { kind: 'game', id: '11' }),
    pick('b', 'book', 'author', { kind: 'author', name: 'Author 31' }),
    pick('c', 'book', 'adapted', { kind: 'movie', tmdbId: 3 }),
    pick('d', 'manga'),
    pick('e', 'game', 'similar', { kind: 'game', id: '999' }), // a seed with no name here
    pick('a', 'game'),
    pick('f', 'book', 'popular', null, { coverUrl: null }),
    pick('g', 'audiobook'),
    pick('h', 'book'),
    pick('i', 'book'),
  ], { titles, owned: new Set(['h']), hidden: new Set(['media:i']) });
  assert.deepEqual(cards.map(c => [c.key, c.kind, c.reason.type]), [
    ['media:a', 'game', 'similar'],
    ['media:b', 'book', 'author'],
    ['media:c', 'book', 'adapted'],
    ['media:d', 'anime', 'popular'],
    ['media:e', 'game', 'popular'],
    ['media:g', 'book', 'popular'],
  ]);
  assert.equal(reasonText(cards[0].reason, FOR_YOU.reason), 'Because you played M11');
  assert.equal(reasonText(cards[1].reason, FOR_YOU.why), 'You finished a book by Author 31. This is another of theirs.');
  assert.equal(FOR_YOU.reason.author(cards[1].reason.name), 'More by Author 31');
  assert.equal(FOR_YOU.reason.adapted(cards[2].reason.title), 'Because you watched F3: read the book');
  assert.equal(FOR_YOU.reason.popular(cards[3].reason.kind), 'Popular in Anime and manga this week');
  assert.ok(cards.every(c => c.catalog && c.item.poster_path === null));
  assert.ok(isPersonalPick(cards[0]) && !isPersonalPick(cards[3]));
});

test('a catalog card reads its year and maker, offers only the kind to see less of, and strips HTML', () => {
  const [card] = catalogCards([pick('a', 'anime', 'popular', null, { description: 'A <i>quiet</i> story.<br>Second line &amp; more.' })]);
  assert.deepEqual(forYouMeta(card, { details: null, genreNames: new Map(), seasons: String, episodes: String }), ['2020', 'Maker']);
  assert.deepEqual(notForMeChips(card, new Map([[18, 'Drama']])), { genre: null, kind: 'anime' });
  assert.equal(card.item.overview, 'A quiet story. Second line & more.');
  assert.equal(plainDescription(null), '');
});

test('plainDescription leaves no markup behind from nested or broken tags, and decodes &amp; last', () => {
  assert.equal(plainDescription('<scr<script>ipt>alert(1)</script>'), 'alert(1)');
  assert.equal(plainDescription('3 < 4, and <b'), '3 4, and b');
  assert.equal(plainDescription('Fish &amp;quot;n&amp;quot; chips'), 'Fish &quot;n&quot; chips');
  assert.equal(plainDescription('Tom &amp; Jerry<br/>&quot;Hi&quot; it&#039;s'), 'Tom & Jerry "Hi" it\'s');
});

test('the share of All: one in four, leaning toward those who save more books and games, capped', () => {
  assert.equal(catalogShare({ mediaCount: 0, screenCount: 50 }), CATALOG_SHARE_BASE);
  assert.equal(catalogShare({ mediaCount: 2, screenCount: 50 }), CATALOG_SHARE_BASE);
  assert.equal(catalogShare({ mediaCount: 40, screenCount: 60 }), 0.4);
  assert.equal(catalogShare({ mediaCount: 90, screenCount: 10 }), CATALOG_SHARE_MAX);
});

const screen = (n) => ({ key: `movie:-${n}`, kind: 'movie', item: { id: -n, media_type: 'movie' }, reason: { type: 'trending', kind: 'movie' } });
const cat = (id, kind = 'book') => ({ key: `media:${id}`, catalog: true, kind, item: { id, kind: kind === 'anime' ? 'anime' : kind }, reason: { type: 'popular', kind } });

test('mixForYouDeck deals about one catalog pick in four, and the rest of either side when the other runs out', () => {
  const deck = mixForYouDeck(Array.from({ length: 9 }, (_, i) => screen(i + 1)), [cat('a'), cat('b'), cat('c'), cat('d'), cat('e')], 0.25);
  const marks = deck.map(c => (c.catalog ? 'C' : 's')).join('');
  assert.equal(marks, 'sssCsssCsssCCC');
  assert.equal(deck.length, 14);
  assert.deepEqual(mixForYouDeck([], [cat('a')], 0.25).map(c => c.key), ['media:a']);
});

test('orderByTaste leans toward what the library holds most of', () => {
  const rows = [...Array.from({ length: 5 }, (_, i) => lib(i, 'book', 'openlibrary')), lib(9, 'game', 'igdb')];
  const ordered = orderByTaste([cat('g1', 'game'), cat('g2', 'game'), cat('b1'), cat('b2'), cat('b3'), cat('b4'), cat('a1', 'anime')], rows);
  // Books weigh 6, games 2, anime 1: books come up most.
  assert.deepEqual(ordered.map(c => c.key), ['media:b1', 'media:g1', 'media:a1', 'media:b2', 'media:b3', 'media:b4', 'media:g2']);
  assert.equal(ordered.filter(c => c.kind === 'book').length, 4);
});

test('a free plan locks what it does not keep, never hides it, and its own picks lead', () => {
  const access = typeAccess({ trialEnded: true, freeType: 'screen' });
  assert.equal(forYouLocked(cat('a'), access), true);
  assert.equal(forYouLocked(screen(1), access), false);
  assert.equal(forYouLocked(cat('a'), typeAccess({ isPremium: true })), false);
  // Nothing locked before the 14 days are over, or with no plan known.
  assert.equal(forYouLocked(cat('a'), null), false);
  assert.equal(forYouGroup(cat('a')), 'books');
  assert.equal(forYouGroup(screen(1)), 'screen');

  const books = typeAccess({ trialEnded: true, freeType: 'books' });
  const deck = buildForYouDeck({
    screenCards: Array.from({ length: 8 }, (_, i) => screen(i + 1)),
    catalogCards: [cat('a'), cat('b'), cat('g', 'game')],
    share: 0.25,
    access: books,
  });
  const marks = deck.map(c => (forYouLocked(c, books) ? 'L' : 'o')).join('');
  // Their books first; with nothing else they can save, the locked picks follow.
  assert.equal(marks, 'ooLLLLLLLLL');
  assert.deepEqual(deck.slice(0, 2).map(c => c.key), ['media:a', 'media:b']);
});

test('leadWithTrackable keeps order when nothing is locked, and leads with three open picks', () => {
  const plain = [1, 2, 3, 4, 5];
  assert.deepEqual(leadWithTrackable(plain, () => false), plain);
  assert.deepEqual(leadWithTrackable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], n => n % 2 === 0), [1, 3, 5, 2, 7, 9, 4, 6, 8, 10]);
});

test('"Show fewer" moves a catalog kind to the back of what is dealt', () => {
  const prefs = { ...emptyForYouPrefs(), fewerKinds: ['book'] };
  const deck = buildForYouDeck({ screenCards: [screen(1), screen(2), screen(3)], catalogCards: [cat('b1'), cat('g', 'game')], share: 0.25, prefs });
  assert.deepEqual(deck.filter(c => c.catalog).map(c => c.key), ['media:g', 'media:b1']);
  assert.deepEqual(parseForYouPrefs(JSON.stringify({ fewerKinds: ['book', 'game', 'podcast'] })).fewerKinds, ['book', 'game']);
});

test('Books and Games are For You chips, and the Anime chip holds both kinds of anime', () => {
  assert.deepEqual([...FOR_YOU_FILTERS], ['all', 'new', 'movie', 'tv', 'anime', 'book', 'game']);
  const tmdbAnime = { key: 'tv:-7', kind: 'anime', item: { id: -7, media_type: 'tv' } };
  const cards = [screen(1), tmdbAnime, cat('a', 'anime'), cat('b'), cat('g', 'game')];
  assert.deepEqual(filterForYou(cards, 'anime').map(c => c.key), ['tv:-7', 'media:a']);
  assert.deepEqual(filterForYou(cards, 'book').map(c => c.key), ['media:b']);
  assert.equal(FOR_YOU.filters.book, 'Books');
  assert.equal(FOR_YOU.filters.anime, 'Anime and manga');
  assert.equal(FOR_YOU.wantFor('game'), 'Want to play');
  assert.equal(FOR_YOU.doneFor('book'), 'Read');
});

test('the Premium lock opens a sheet that reports the all_media gate once', () => {
  assert.ok(upgradeSheetContent('allMedia'));
  assert.equal(upgradeSheetGateFeature('allMedia'), 'all_media');
  assert.equal(upgradeSheetViewedFeature('allMedia'), 'all_media');
  assert.ok(!/—/.test(FOR_YOU.locked.line('books') + upgradeSheetContent('allMedia').body));
});

test("Home's For You card mixes the day's books, games and anime into its movie and TV picks", () => {
  const picks = [1, 2, 3, 4].map(n => ({ item: { id: -n, media_type: 'movie', title: `F${n}` }, because: null }));
  const deck = homeForYouMixed({ picks, catalog: [cat('a')], share: 0.25 });
  assert.deepEqual(deck.map(c => c.key), ['movie:-1', 'movie:-2', 'movie:-3', 'media:a', 'movie:-4']);
  // A free plan keeping books leads with the book.
  const books = typeAccess({ trialEnded: true, freeType: 'books' });
  assert.equal(homeForYouMixed({ picks, catalog: [cat('a')], share: 0.25, access: books })[0].key, 'media:a');
});
