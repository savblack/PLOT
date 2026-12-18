import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterLibrary, libraryCounts, libraryItem, libraryListCard, libraryPrefsKey, libraryShelves, parseLibraryPrefs, sortLibrary,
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
