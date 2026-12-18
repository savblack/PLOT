import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterLibrary, libraryCounts, libraryFilterCount, libraryFiltersAppliedProps, libraryItem, libraryListCard, libraryPage,
  libraryPrefsKey, libraryShelves, parseLibraryPrefs, refineLibrary, sortLibrary, NO_LIBRARY_FILTERS,
} from '../../libraryStageB.js';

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
  assert.deepEqual(libraryCounts(shelves, 4, 'all'), { want: 1, watching: 1, watched: 1, lists: 4 });
  assert.deepEqual(libraryCounts(shelves, 4, 'tv'), { want: 0, watching: 1, watched: 0, lists: 4 });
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
    { decade: '2010s', rating: '5', sort: 'title', kind: 'tv', matches: 3 },
  );
});
