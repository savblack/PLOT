import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterLibrary, libraryFavorites, libraryFilterCount, libraryFiltersAppliedProps, libraryGenres, libraryItem, libraryListCard,
  libraryKinds, libraryMediaItem, libraryPage, libraryPageUnderPickUp, libraryPrefsKey, libraryServiceCandidates, libraryShelves, libraryShelvesWithMedia,
  parseLibraryPrefs, refineLibrary, sameLibraryFilters, sortLibrary,
  LIBRARY_KINDS, LIBRARY_MEDIA_KINDS, NO_LIBRARY_FILTERS,
} from '../../libraryStageB.js';
import { canTrack, typeAccess } from '../../freeType.js';
import { MEMBERSHIP_FEATURE_PATHS } from '../../membership.js';
import { LIBRARY_SELECT } from '../../mediaLibrary.js';
import { LIBRARY_STAGE_B } from '../../copy/libraryStageB.js';
import { isOnMyServices, nextToCheck } from '../../useLibraryAvailability.js';

// Made-up titles: negative ids are not TMDB ids.
const row = (id, extra = {}) => ({ tmdb_id: id, media_type: 'movie', title: `T${id}`, poster_path: null, ...extra });

test('libraryItem reads a row and refuses one without an id', () => {
  const item = libraryItem(row(-1, { release_date: '2019-04-01', created_at: '2026-01-02' }));
  assert.deepEqual([item.key, item.kind, item.year, item.at], ['movie:-1', 'movie', '2019', '2026-01-02']);
  assert.equal(libraryItem({ title: 'No id' }), null);
  assert.equal(libraryItem({ tmdb_id: -2, title: 'Show' }, 'tv').mediaType, 'tv');
  assert.equal(libraryItem(row(-3, { media_type: 'tv', genre_ids: [16], original_language: 'ja' })).kind, 'anime');
});

test('a show being watched is under Watching only, and a rewatch is listed once', () => {
  const shelves = libraryShelves({
    watchlist: [row(-1), row(-2, { media_type: 'tv' })],
    watching: [{ tmdb_id: -2, title: 'Show' }],
    history: [row(-3, { watched_at: '2026-02-01' }), row(-3, { watched_at: '2025-02-01' })],
  });
  assert.deepEqual(shelves.want.map(i => i.key), ['movie:-1']);
  assert.deepEqual(shelves.watching.map(i => i.key), ['tv:-2']);
  assert.deepEqual(shelves.watched.map(i => [i.key, i.at]), [['movie:-3', '2026-02-01']]);
  assert.equal(filterLibrary(shelves.want, 'movie').length, 1);
});

test('sortLibrary: newest first, title ignoring The, year with undated last', () => {
  const items = [
    libraryItem(row(-1, { title: 'The Zebra', release_date: '2001-01-01', created_at: '2026-01-01' })),
    libraryItem(row(-2, { title: 'Apple', created_at: '2026-03-01' })),
    libraryItem(row(-3, { title: 'Mango', release_date: '2020-01-01', created_at: '2026-02-01' })),
  ];
  assert.deepEqual(sortLibrary(items, 'recent').map(i => i.title), ['Apple', 'Mango', 'The Zebra']);
  assert.deepEqual(sortLibrary(items, 'title').map(i => i.title), ['Apple', 'Mango', 'The Zebra']);
  assert.deepEqual(sortLibrary(items, 'year').map(i => i.title), ['Mango', 'The Zebra', 'Apple']);
  assert.equal(items[0].title, 'The Zebra');
});

test('list cards and device prefs', () => {
  assert.deepEqual(libraryListCard({ id: 7, name: 'Cozy', items: [{ poster_path: '/a' }, {}, { poster_path: '/b' }, { poster_path: '/c' }, { poster_path: '/d' }] }), { id: '7', name: 'Cozy', count: 5, covers: ['/a', '/b', '/c'] });
  assert.deepEqual(parseLibraryPrefs(null), { view: 'grid', sort: 'recent' });
  assert.deepEqual(parseLibraryPrefs('{"view":"list","sort":"year"}'), { view: 'list', sort: 'year' });
  assert.deepEqual(parseLibraryPrefs('{"view":"x","sort":1}'), { view: 'grid', sort: 'recent' });
  assert.deepEqual(parseLibraryPrefs('not json'), { view: 'grid', sort: 'recent' });
  assert.equal(libraryPrefsKey('u1'), 'plot.libraryStageB.u1');
});

test('the search box and the filters narrow a shelf', () => {
  const items = [
    libraryItem(row(-1, { title: 'The Zebra', release_date: '2001-01-01' })),
    libraryItem(row(-2, { title: 'Apple', release_date: '2015-06-01', rating: 10 })),
    libraryItem(row(-3, { title: 'Mango', release_date: '2024-01-01', rating: 8 })),
    libraryItem(row(-4, { title: 'Undated' })),
    libraryItem(row(-5, { title: 'Old Apple', release_date: '1987-01-01', media_type: 'tv' })),
  ];
  const titles = (options) => refineLibrary(items, options).map(i => i.title);
  assert.equal(items[1].stars, 5);
  assert.equal(items[0].stars, 0);
  assert.deepEqual(titles(), ['The Zebra', 'Apple', 'Mango', 'Undated', 'Old Apple']);
  assert.deepEqual(titles({ query: '  aPPle ' }), ['Apple', 'Old Apple']);
  assert.deepEqual(titles({ query: 'apple', kind: 'tv' }), ['Old Apple']);
  assert.deepEqual(titles({ filters: { decade: '2000s', rating: 'any' } }), ['The Zebra']);
  assert.deepEqual(titles({ filters: { decade: '2010s', rating: 'any' } }), ['Apple']);
  assert.deepEqual(titles({ filters: { decade: '2020s', rating: 'any' } }), ['Mango']);
  // An undated title is in no decade.
  assert.deepEqual(titles({ filters: { decade: 'earlier', rating: 'any' } }), ['Old Apple']);
  assert.deepEqual(titles({ filters: { decade: 'any', rating: '4up' } }), ['Apple', 'Mango']);
  assert.deepEqual(titles({ filters: { decade: 'any', rating: '5' } }), ['Apple']);
  assert.deepEqual(titles({ filters: { decade: 'any', rating: 'unrated' } }), ['The Zebra', 'Undated', 'Old Apple']);
});

test('the one-page Library refines every shelf at once, and a rating filter leaves only what is finished', () => {
  const shelves = libraryShelves({
    watchlist: [row(-1, { title: 'Saved', release_date: '2015-01-01', created_at: '2026-01-01' })],
    watching: [row(-2, { media_type: 'tv', title: 'Started', first_air_date: '2016-01-01' })],
    history: [
      row(-3, { title: 'Loved', release_date: '2012-01-01', watched_at: '2026-02-01', rating: 10 }),
      row(-4, { title: 'Fine', release_date: '1999-01-01', watched_at: '2026-03-01', rating: 6 }),
    ],
  });
  const all = libraryPage(shelves);
  assert.deepEqual([all.want.length, all.watching.length, all.watched.length, all.total], [1, 1, 2, 4]);
  assert.deepEqual(all.watched.map(i => i.title), ['Fine', 'Loved']);
  const decade = libraryPage(shelves, { filters: { decade: '2010s', rating: 'any' }, sort: 'title' });
  assert.deepEqual([decade.want.length, decade.watching.length, decade.watched.map(i => i.title), decade.total], [1, 1, ['Loved'], 3]);
  const rated = libraryPage(shelves, { filters: { decade: 'any', rating: 'unrated' } });
  assert.deepEqual([rated.want.length, rated.watching.length, rated.watched.length, rated.total], [0, 0, 0, 0]);
  const five = libraryPage(shelves, { filters: { decade: 'any', rating: '5' } });
  assert.deepEqual([five.want.length, five.watching.length, five.watched.map(i => i.title), five.total], [0, 0, ['Loved'], 1]);
  assert.equal(libraryPage(shelves, { query: 'start' }).total, 1);
});

test('the filter count is the number on the button, and closing the panel untouched is not an event', () => {
  assert.equal(libraryFilterCount(NO_LIBRARY_FILTERS), 0);
  assert.equal(libraryFilterCount({ decade: '2010s', rating: 'any' }), 1);
  assert.equal(libraryFilterCount({ decade: '2010s', rating: '5' }), 2);
  assert.equal(libraryFiltersAppliedProps({ filters: NO_LIBRARY_FILTERS, sort: 'title', kind: 'all', matches: 9 }), null);
  assert.deepEqual(
    libraryFiltersAppliedProps({ filters: { decade: '2010s', rating: '5' }, sort: 'title', kind: 'tv', matches: 3 }),
    { decade: '2010s', rating: '5', genre: 'any', services: false, sort: 'title', kind: 'tv', matches: 3 },
  );
  assert.equal(libraryFilterCount({ ...NO_LIBRARY_FILTERS, genre: 18, services: true }), 2);
  assert.deepEqual(
    libraryFiltersAppliedProps({ filters: { ...NO_LIBRARY_FILTERS, genre: 18, services: true }, sort: 'rating', kind: 'all', matches: 1 }),
    { decade: 'any', rating: 'any', genre: 18, services: true, sort: 'rating', kind: 'all', matches: 1 },
  );
});

// Genre ids here are labels for the test, paired with made-up names.
const GENRES = [{ id: 35, name: 'Comedy' }, { id: 18, name: 'Drama' }, { id: 27, name: 'Horror' }];
const genreShelves = () => libraryShelves({
  watchlist: [row(-1, { title: 'Saved drama', genre_ids: [18], created_at: '2026-01-03' }), row(-2, { title: 'Saved, no genres', created_at: '2026-01-02' })],
  watching: [{ tmdb_id: -3, title: 'Show', genre_ids: [35, 18], updated_at: '2026-01-05' }],
  history: [
    row(-4, { title: 'Funny', genre_ids: [35], rating: 6, watched_at: '2026-01-04' }),
    row(-5, { title: 'Best', genre_ids: [18], rating: 10, watched_at: '2026-01-01' }),
    row(-6, { title: 'Unrated', genre_ids: [18], watched_at: '2026-01-06' }),
  ],
});

test('the Genre filter offers only genres on the shelves, A to Z, and narrows every shelf', () => {
  const shelves = genreShelves();
  assert.deepEqual(libraryGenres(shelves, 'all', GENRES).map(g => g.name), ['Comedy', 'Drama']);
  assert.deepEqual(libraryGenres(shelves, 'tv', GENRES).map(g => g.name), ['Comedy', 'Drama']);
  assert.deepEqual(libraryGenres(libraryShelves({}), 'all', GENRES), []);
  const drama = libraryPage(shelves, { filters: { ...NO_LIBRARY_FILTERS, genre: 18 } });
  // A title saved without genres fails every genre.
  assert.deepEqual([drama.want.map(i => i.title), drama.watching.length, drama.watched.map(i => i.title)], [['Saved drama'], 1, ['Unrated', 'Best']]);
  assert.equal(libraryPage(shelves, { filters: { ...NO_LIBRARY_FILTERS, genre: 27 } }).total, 0);
});

test('Your rating sorts highest first, with unrated titles last', () => {
  const page = libraryPage(genreShelves(), { sort: 'rating' });
  assert.deepEqual(page.watched.map(i => i.title), ['Best', 'Funny', 'Unrated']);
  assert.equal(parseLibraryPrefs('{"sort":"rating"}').sort, 'rating');
});

test('only on my services: Watching then Want are looked up, Finished is empty, and an unknown title is left out', () => {
  const shelves = genreShelves();
  const on = { ...NO_LIBRARY_FILTERS, services: true };
  assert.deepEqual(libraryServiceCandidates(shelves, { filters: NO_LIBRARY_FILTERS }), []);
  assert.deepEqual(libraryServiceCandidates(shelves, { filters: on }).map(i => i.key), ['tv:-3', 'movie:-1', 'movie:-2']);
  // Another filter narrows what is looked up; a rating filter leaves nothing to look up.
  assert.deepEqual(libraryServiceCandidates(shelves, { filters: { ...on, genre: 18 } }).map(i => i.key), ['tv:-3', 'movie:-1']);
  assert.deepEqual(libraryServiceCandidates(shelves, { filters: { ...on, rating: '5' } }), []);
  const none = libraryPage(shelves, { filters: on });
  assert.equal(none.total, 0);
  const some = libraryPage(shelves, { filters: on, available: new Set(['movie:-1', 'movie:-4']) });
  assert.deepEqual([some.want.map(i => i.title), some.watching.length, some.watched.length, some.total], [['Saved drama'], 0, 0, 1]);
});

test('a title is on my services when one of its services is mine; an unreadable one is not', async () => {
  const item = { tmdbId: -1, mediaType: 'movie' };
  const calls = [];
  const load = async (title, ctx) => { calls.push([title, ctx.region]); return [{ id: 8 }, { id: 9 }]; };
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [9], load }), true);
  assert.deepEqual(calls, [[{ id: -1, media_type: 'movie' }, 'US']]);
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [7], load }), false);
  // Unreadable is not an answer: null, so it is asked about again.
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [9], load: async () => null }), null);
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [9], load: async () => { throw new Error('offline'); } }), null);
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [9], load: async () => [] }), false);
  // Nobody to match against: no lookup at all.
  assert.equal(await isOnMyServices(item, { region: 'US', providerIds: [], load: async () => { throw new Error('should not run'); } }), false);
});

test('lookups are rationed: only titles with no answer, up to what is left of the allowance', () => {
  const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }];
  const known = new Map([['b', false]]);
  assert.deepEqual(nextToCheck(items, known, 2, 0).map(i => i.key), ['a', 'c']);
  assert.deepEqual(nextToCheck(items, known, 3, 2).map(i => i.key), ['a']);
  assert.deepEqual(nextToCheck(items, known, 2, 2), []);
});

test('the panel closing with the filters it opened with is not a change', () => {
  assert.equal(sameLibraryFilters(NO_LIBRARY_FILTERS, { ...NO_LIBRARY_FILTERS }), true);
  for (const change of [{ decade: '2010s' }, { rating: '5' }, { genre: 18 }, { services: true }]) {
    assert.equal(sameLibraryFilters(NO_LIBRARY_FILTERS, { ...NO_LIBRARY_FILTERS, ...change }), false);
  }
});

test('the line under the chips names the filters that are on, in the panel order', () => {
  const P = LIBRARY_STAGE_B.page;
  assert.deepEqual(P.filterNames(NO_LIBRARY_FILTERS, () => null), []);
  assert.deepEqual(
    P.filterNames({ decade: '2010s', rating: '5', genre: 18, services: true }, id => (id === 18 ? 'Drama' : null)),
    [P.decades['2010s'], P.ratings[5], 'Drama', P.services],
  );
  // A genre whose name is not loaded yet still shows that a genre is on.
  assert.deepEqual(P.filterNames({ ...NO_LIBRARY_FILTERS, genre: 18 }, () => null), [P.genre]);
});

test('one show in progress is not drawn twice: the card has it, so the shelf is left off', () => {
  const show = (id) => ({ key: `tv:${id}`, tmdbId: id, mediaType: 'tv' });
  const page = { want: [], watching: [show(-1)], watched: [], total: 1 };
  // It is the show on the card: the shelf is empty, the total still counts it.
  assert.deepEqual(libraryPageUnderPickUp(page, { tmdbId: -1 }), { want: [], watching: [], watched: [], total: 1 });
  // No card, a different show on the card, or more than one in progress: the page as it is.
  assert.equal(libraryPageUnderPickUp(page, null), page);
  assert.equal(libraryPageUnderPickUp(page, { tmdbId: -2 }), page);
  const two = { ...page, watching: [show(-1), show(-2)], total: 2 };
  assert.equal(libraryPageUnderPickUp(two, { tmdbId: -1 }), two);
  // A movie with the same number is a different title.
  const movie = { ...page, watching: [{ key: 'movie:-1', tmdbId: -1, mediaType: 'movie' }] };
  assert.equal(libraryPageUnderPickUp(movie, { tmdbId: -1 }), movie);
});

/* ── Books, audiobooks, games, anime and manga on the same shelves ──
   Found on 2026-12-22: a saved book or game was nowhere in the web Library.
   The old "Books, games and anime" tab had been removed and the new page only
   ever read the movie and TV lists. */

// A media_library row as loadMediaLibrary returns it. Made-up ids: nothing here is a provider's.
const saved = (n, kind, status, extra = {}) => ({
  id: `row-${n}`, media_item_id: `item-${n}`, status, rating: null, updated_at: `2026-12-${String(n).padStart(2, '0')}T10:00:00+00:00`,
  media_items: { id: `item-${n}`, kind, title: `M${n}`, year: 2000 + n, cover_url: `https://covers.example/${n}.jpg` },
  ...extra,
});
const MEDIA = [
  saved(1, 'book', 'planned', { media_items: { id: 'item-1', kind: 'book', title: 'Project Hail Mary', year: 2021, cover_url: 'https://covers.example/1.jpg' } }),
  saved(2, 'game', 'in_progress'),
  saved(3, 'audiobook', 'paused'),
  saved(4, 'book', 'finished', { rating: 4.5 }),
  saved(5, 'manga', 'finished'),
  saved(6, 'anime', 'planned'),
  saved(7, 'game', 'dropped'),
];

test('a saved book or game is a Library title with its own cover, and no TMDB id', () => {
  const item = libraryMediaItem(MEDIA[3]);
  assert.deepEqual(item, {
    key: 'media:item-4', tmdbId: null, mediaType: null, mediaItemId: 'item-4', libraryId: 'row-4', kind: 'book', title: 'M4',
    posterPath: null, coverUrl: 'https://covers.example/4.jpg', year: '2004', at: '2026-12-04T10:00:00+00:00', stars: 4.5, genreIds: [],
  });
  // The year falls back to the release date; no cover is no cover, not a broken address.
  const bare = libraryMediaItem({ id: 'r', media_item_id: 'i', status: 'planned', media_items: { kind: 'game', title: 'G', release_date: '2022-02-25', cover_url: '' } });
  assert.deepEqual([bare.year, bare.coverUrl, bare.stars], ['2022', null, 0]);
  // A row whose catalog item did not come back, or of a kind Plot does not have, is left out.
  assert.equal(libraryMediaItem({ id: 'r', media_item_id: 'i', status: 'planned', media_items: null }), null);
  assert.equal(libraryMediaItem({ id: 'r', media_item_id: 'i', status: 'planned', media_items: { kind: 'podcast', title: 'P' } }), null);
  assert.equal(libraryMediaItem(null), null);
  // "Recently added" sorts a book by when its row last changed, so the read has to ask for it.
  assert.match(LIBRARY_SELECT, /\bupdated_at\b/);
});

test('books, games, anime and manga sit on the shelves their status names, beside movies and TV', () => {
  const screen = { watchlist: [row(-1, { created_at: '2026-12-03' })], watching: [{ tmdb_id: -2, title: 'Show', updated_at: '2026-12-01' }], history: [row(-3, { watched_at: '2026-11-01' })] };
  const shelves = libraryShelvesWithMedia({ ...screen, media: MEDIA });
  const keys = (items) => items.map(item => item.key);
  assert.deepEqual(keys(shelves.want), ['movie:-1', 'media:item-1', 'media:item-6']);
  // Paused is still under way.
  assert.deepEqual(keys(shelves.watching), ['tv:-2', 'media:item-2', 'media:item-3']);
  assert.deepEqual(keys(shelves.watched), ['movie:-3', 'media:item-4', 'media:item-5']);
  // A dropped one is on no shelf.
  assert.equal([...shelves.want, ...shelves.watching, ...shelves.watched].some(item => item.key === 'media:item-7'), false);
  // A row listed twice is drawn once.
  assert.equal(libraryShelvesWithMedia({ media: [MEDIA[0], MEDIA[0]] }).want.length, 1);
  // With nothing from the catalog it is exactly the movie and TV shelves.
  assert.deepEqual(libraryShelvesWithMedia(screen), libraryShelves(screen));
  assert.deepEqual(libraryShelvesWithMedia({ ...screen, media: null }), libraryShelves(screen));
  // Newest first across every kind.
  assert.deepEqual(keys(libraryPage(shelves).want), ['media:item-6', 'movie:-1', 'media:item-1']);
});

test('the Books and Games chips, and the search box, find what is saved from the catalog', () => {
  assert.deepEqual(libraryKinds(), LIBRARY_KINDS);
  assert.deepEqual(libraryKinds({ mediaCatalog: true }), ['all', 'movie', 'tv', 'anime', 'book', 'game']);
  assert.deepEqual(libraryKinds({ mediaCatalog: true }), LIBRARY_MEDIA_KINDS);
  // Every chip has its label, and every kind its name on a cover.
  for (const id of LIBRARY_MEDIA_KINDS) assert.equal(typeof LIBRARY_STAGE_B.kinds[id], 'string', id);
  for (const kind of ['movie', 'tv', 'anime', 'book', 'audiobook', 'game', 'manga']) assert.equal(typeof LIBRARY_STAGE_B.kindNames[kind], 'string', kind);
  assert.deepEqual([LIBRARY_STAGE_B.kinds.book, LIBRARY_STAGE_B.kinds.game, LIBRARY_STAGE_B.kinds.anime, LIBRARY_STAGE_B.kindNames.audiobook, LIBRARY_STAGE_B.kindNames.anime, LIBRARY_STAGE_B.kindNames.manga], ['Books', 'Games', 'Anime and manga', 'Audiobook', 'Anime', 'Manga']);

  const shelves = libraryShelvesWithMedia({ watchlist: [row(-1)], history: [row(-3, { media_type: 'tv', genre_ids: [16], original_language: 'ja' })], media: MEDIA });
  const titles = (page) => [...page.watching, ...page.want, ...page.watched].map(item => item.title);
  // Books holds audiobooks, Anime holds manga (and the anime TMDB has), as the free plan groups them.
  assert.deepEqual(titles(libraryPage(shelves, { kind: 'book', sort: 'title' })), ['M3', 'Project Hail Mary', 'M4']);
  assert.deepEqual(titles(libraryPage(shelves, { kind: 'game' })), ['M2']);
  assert.deepEqual(titles(libraryPage(shelves, { kind: 'anime', sort: 'title' })), ['M6', 'M5', 'T-3']);
  assert.deepEqual(titles(libraryPage(shelves, { kind: 'movie' })), ['T-1']);
  // The search the test pass ran: "Hail" finds the book.
  assert.deepEqual(titles(libraryPage(shelves, { query: 'hail' })), ['Project Hail Mary']);
  assert.equal(libraryPage(shelves, { query: 'hail' }).total, 1);
  // The rating is already in stars; the filters read it like a movie's.
  assert.deepEqual(titles(libraryPage(shelves, { filters: { ...NO_LIBRARY_FILTERS, rating: '4up' } })), ['M4']);
  assert.deepEqual(titles(libraryPage(shelves, { kind: 'book', filters: { ...NO_LIBRARY_FILTERS, decade: '2000s' } })), ['M3', 'M4']);
  // The catalog's genres are words, so a TMDB genre never matches one.
  assert.deepEqual(titles(libraryPage(shelves, { filters: { ...NO_LIBRARY_FILTERS, genre: 16 } })), ['T-3']);
});

test('a book or a game is never looked up on a streaming service', () => {
  const shelves = libraryShelvesWithMedia({ watchlist: [row(-1)], media: MEDIA });
  const filters = { ...NO_LIBRARY_FILTERS, services: true };
  assert.deepEqual(libraryServiceCandidates(shelves, { filters }).map(item => item.key), ['movie:-1']);
  const page = libraryPage(shelves, { filters, available: new Set(['movie:-1']) });
  assert.deepEqual([...page.watching, ...page.want].map(item => item.key), ['movie:-1']);
  // One show in progress beside a game in progress: the shelf stays, it is not "one show".
  const mixed = libraryPage(libraryShelvesWithMedia({ watching: [{ tmdb_id: -2, title: 'Show' }], media: [MEDIA[1]] }));
  assert.equal(libraryPageUnderPickUp(mixed, { tmdbId: -2 }).watching.length, 2);
  // A game alone in progress is not the show on the card.
  const game = libraryPage(libraryShelvesWithMedia({ media: [MEDIA[1]] }));
  assert.equal(libraryPageUnderPickUp(game, { tmdbId: -2 }).watching.length, 1);
});

test('the chips a free plan has made read-only are the ones its saves would be refused on', () => {
  const readOnly = (access) => LIBRARY_MEDIA_KINDS.filter(id => id !== 'all' && !canTrack(access, id));
  assert.deepEqual(readOnly(typeAccess({ isPremium: true })), []);
  assert.deepEqual(readOnly(typeAccess({ freeType: 'screen' })), ['anime', 'book', 'game']);
  assert.deepEqual(readOnly(typeAccess({ freeType: 'books' })), ['movie', 'tv', 'anime', 'game']);
  assert.deepEqual(readOnly(typeAccess({ freeType: 'games' })), ['movie', 'tv', 'anime', 'book']);
  // Read-only hides nothing: the shelves are the same whatever the plan.
  assert.equal(libraryShelvesWithMedia({ media: MEDIA }).want.length, 2);
});

test('the membership card sends "track everything together" to the Library, not to the tab that was removed', () => {
  assert.equal(Object.values(MEMBERSHIP_FEATURE_PATHS).some(path => path.includes('tab=media')), false);
  if (MEMBERSHIP_FEATURE_PATHS.track) assert.equal(MEMBERSHIP_FEATURE_PATHS.track, '/my-lists');
});

test('the Favorites shelf follows the chip and the search box, and ignores "only on my services"', () => {
  const rows = [row(-1, { title: 'Alpha' }), row(-2, { media_type: 'tv', title: 'Beta' }), { title: 'No id' }];
  assert.deepEqual(libraryFavorites(rows).map(i => i.key).sort(), ['movie:-1', 'tv:-2']);
  assert.deepEqual(libraryFavorites(rows, { kind: 'tv' }).map(i => i.key), ['tv:-2']);
  assert.deepEqual(libraryFavorites(rows, { query: 'alp' }).map(i => i.key), ['movie:-1']);
  // Favourites are never looked up for availability, so the switch must not empty the shelf.
  assert.equal(libraryFavorites(rows, { filters: { ...NO_LIBRARY_FILTERS, services: true } }).length, 2);
  assert.deepEqual(libraryFavorites(null), []);
});
