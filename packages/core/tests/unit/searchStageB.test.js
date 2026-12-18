import test from 'node:test';
import assert from 'node:assert/strict';
import { countSearchKinds, filterSearchRows, searchRowMeta, searchRows, searchStatus, SEARCH_KINDS } from '../../searchStageB.js';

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
  assert.deepEqual(countSearchKinds(rows), { all: 2, movie: 1, tv: 0, anime: 0 });
  assert.equal(filterSearchRows(rows, 'movie').length, 1);
  assert.equal(filterSearchRows(rows, 'all').length, 2);
  assert.deepEqual(Object.keys(countSearchKinds(rows)), [...SEARCH_KINDS]);
});

test('searchRowMeta joins the year and up to two genres', () => {
  const [row] = searchRows([title(-1)], none);
  assert.equal(searchRowMeta(row, ['Mystery', 'Drama', 'Crime']), '2017 · Mystery, Drama');
  assert.equal(searchRowMeta({ ...row, year: '' }, []), '');
});
