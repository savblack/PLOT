import test from 'node:test';
import assert from 'node:assert/strict';
import { countSearchKinds, filterSearchRows, searchKindFromParam, searchKindHasTrending, searchRowChip, searchRowMeta, searchRows, searchStatus, SEARCH_KINDS, SEARCH_MEDIA_KINDS } from '../../searchStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const none = { isSaved: () => false, isWatching: () => false, isWatched: () => false };
const title = (id, extra = {}) => ({ kind: 'title', key: `title-${id}`, data: { id, media_type: 'movie', title: `T${id}`, release_date: '2017-05-01', genre_ids: [18], ...extra } });

test('searchStatus shows the furthest the viewer has got', () => {
  assert.equal(searchStatus({}), null);
  assert.equal(searchStatus({ saved: true }), 'want');
  assert.equal(searchStatus({ saved: true, watching: true }), 'watching');
  assert.equal(searchStatus({ saved: true, watching: true, watched: true }), 'watched');
});

test('searchRows gives titles a kind, a year and a status', () => {
  const rows = searchRows([
    title(-1),
    title(-2, { media_type: 'tv', name: 'Show', title: undefined, release_date: undefined, first_air_date: '2020-01-01' }),
    title(-3, { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
  ], { ...none, isSaved: (id) => id === -1, isWatched: (id, type) => id === -2 && type === 'tv' });
  assert.deepEqual(rows.map(r => [r.type, r.kind, r.year, r.status]), [
    ['title', 'movie', '2017', 'want'],
    ['title', 'tv', '2020', 'watched'],
    ['title', 'anime', '2017', null],
  ]);
  assert.equal(rows[1].item.title, 'Show');
});

test('a title of the viewer\'s own is the same kind of row, with its status', () => {
  const [row] = searchRows([{ kind: 'library', key: 'library-tv--5', data: { tmdb_id: -5, media_type: 'tv', title: 'Mine', status: 'watching' } }], none);
  assert.deepEqual([row.type, row.kind, row.item.id, row.status], ['title', 'tv', -5, 'watching']);
  // The lists, once loaded, win over the tag.
  const [live] = searchRows([{ kind: 'library', key: 'k', data: { tmdb_id: -5, media_type: 'tv', title: 'Mine', status: 'saved' } }], { ...none, isWatched: () => true });
  assert.equal(live.status, 'watched');
});

test('people, friends and franchises are rows without a kind', () => {
  const rows = searchRows([{ kind: 'person', key: 'person--9', data: { id: -9, name: 'Someone' } }, title(-1)], none);
  assert.deepEqual([rows[0].type, rows[0].kind, rows[0].status], ['person', null, null]);
  assert.deepEqual(countSearchKinds(rows), { all: 2, movie: 1, tv: 0, anime: 0, book: 0, game: 0 });
  assert.equal(filterSearchRows(rows, 'movie').length, 1);
  assert.equal(filterSearchRows(rows, 'all').length, 2);
  assert.deepEqual(Object.keys(countSearchKinds(rows)), [...SEARCH_MEDIA_KINDS]);
  assert.deepEqual([...SEARCH_KINDS], ['all', 'movie', 'tv', 'anime']);
});

test('searchRowMeta joins the year and up to two genres', () => {
  const [row] = searchRows([title(-1)], none);
  assert.equal(searchRowMeta(row, ['Mystery', 'Drama', 'Crime']), '2017 · Mystery, Drama');
  assert.equal(searchRowMeta({ ...row, year: '' }, []), '');
});

// Made-up catalog results; nothing here names a real title.
const catalog = (id, kind) => ({ kind: 'catalog', key: `catalog-${id}`, data: { id, kind, title: `C${id}` } });

test('Books and Games are chips, and catalog results count under them (audiobooks with books, manga with anime)', () => {
  assert.deepEqual([...SEARCH_MEDIA_KINDS], ['all', 'movie', 'tv', 'anime', 'book', 'game']);
  const rows = searchRows([
    title(-1),
    title(-3, { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
    catalog('a', 'book'), catalog('b', 'audiobook'), catalog('c', 'game'), catalog('d', 'anime'), catalog('e', 'manga'),
    { kind: 'person', key: 'person-1', data: { id: -9, name: 'P' } },
  ], none);
  assert.deepEqual(countSearchKinds(rows), { all: 8, movie: 1, tv: 0, anime: 3, book: 2, game: 1 });
  assert.deepEqual(filterSearchRows(rows, 'book').map(r => r.item.id), ['a', 'b']);
  // One Anime filter for both: anime from TMDB and from the anime catalogue.
  assert.deepEqual(filterSearchRows(rows, 'anime').map(r => r.key), ['title--3', 'catalog-d', 'catalog-e']);
  assert.equal(searchRowChip(rows[7]), null);
  // A catalog row keeps no title kind of its own: the row still draws as a catalog row.
  assert.equal(rows[2].kind, null);
});

test('while books and games are still loading, their chips have no count instead of 0', () => {
  const rows = searchRows([title(-1), title(-3, { media_type: 'tv', genre_ids: [16], original_language: 'ja' })], none);
  assert.deepEqual(countSearchKinds(rows, { catalogLoading: true }), { all: 2, movie: 1, tv: 0, anime: 1, book: null, game: null });
  // Once the catalog answers, a kind with nothing found is a real 0.
  assert.deepEqual(countSearchKinds(rows, { catalogLoading: false }), { all: 2, movie: 1, tv: 0, anime: 1, book: 0, game: 0 });
});

test('an address can open Search on a chip; anything unknown is All', () => {
  assert.equal(searchKindFromParam('book'), 'book');
  assert.equal(searchKindFromParam('game'), 'game');
  assert.equal(searchKindFromParam('podcast'), 'all');
  assert.equal(searchKindFromParam(null), 'all');
});

test('only the TMDB chips have a trending list', () => {
  assert.deepEqual(SEARCH_MEDIA_KINDS.filter(searchKindHasTrending), ['all', 'movie', 'tv', 'anime']);
});
