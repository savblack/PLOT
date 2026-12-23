// Books, games and anime on Home (Savannah, 23 Dec 2026): one mixed Up next
// shelf, saved ones coming out this week, and the count the "Add a book or
// game" tip reads. Made-up rows; nothing here names a real title or TMDB id.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_UP_NEXT_LIMIT, HOME_UP_NEXT_MIXED_LIMIT, homeMediaCount, homeMediaReleases, homeMediaUpNext, homeUpNextMixed, mergeReleases,
} from '../../homeStageB.js';
import { typeAccess } from '../../freeType.js';
import { HOME_STAGE_B } from '../../copy/homeStageB.js';

const libRow = (id, kind, status = 'in_progress', extra = {}) => ({
  id: `lib-${id}`,
  media_item_id: `item-${id}`,
  status,
  progress_unit: kind === 'book' ? 'percent' : 'hours',
  progress_value: kind === 'book' ? 42 : null,
  media_items: { kind, title: `M${id}`, cover_url: `https://covers.example/${id}.jpg`, source: kind === 'book' ? 'openlibrary' : 'igdb', ...extra },
});
const show = (id, source = 'watching') => ({ key: `tv:${id}`, tmdbId: id, mediaType: 'tv', kind: 'tv', title: `S${id}`, posterPath: null, season: 1, episode: 2, runtime: null, progress: 0.5, source });
const movie = (id) => ({ key: `movie:${id}`, tmdbId: id, mediaType: 'movie', kind: 'movie', title: `F${id}`, posterPath: null, season: null, episode: null, runtime: 100, progress: 0, source: 'saved' });

test('homeMediaUpNext shapes what is under way like a Library poster', () => {
  const rows = homeMediaUpNext([libRow(1, 'book'), libRow(2, 'game', 'planned'), libRow(3, 'game')]);
  assert.deepEqual(rows.map(r => [r.key, r.kind, r.percent, r.readOnly]), [
    ['media:lib-1', 'book', 42, false],
    ['media:lib-3', 'game', null, false],
  ]);
  assert.equal(rows[0].mediaItemId, 'item-1');
  assert.equal(rows[0].coverUrl, 'https://covers.example/1.jpg');
  assert.equal(rows[0].meta, 'Book · Reading');
  assert.equal(rows[0].kindLabel, 'Book');
  assert.equal(rows[0].status, 'Reading');
  assert.equal(HOME_STAGE_B.upNext.mediaMeta(rows[0].status, rows[0].percent), 'Reading · 42%');
  assert.equal(HOME_STAGE_B.upNext.mediaMeta(rows[1].status, rows[1].percent), 'Playing');
});

test('homeMediaUpNext marks media the free plan keeps read-only', () => {
  const access = typeAccess({ trialEnded: true, freeType: 'books' });
  const rows = homeMediaUpNext([libRow(1, 'book'), libRow(2, 'game')], { access });
  assert.deepEqual(rows.map(r => r.readOnly), [false, true]);
});

test('one mixed shelf: under way rows take turns, a show first, and the shelf grows by one', () => {
  const media = homeMediaUpNext([libRow(1, 'book'), libRow(2, 'game')]);
  const rows = homeUpNextMixed({ screenRows: [show(-1), show(-2), movie(-3)], mediaRows: media });
  assert.equal(rows.length, HOME_UP_NEXT_MIXED_LIMIT);
  assert.deepEqual(rows.map(r => r.key), ['tv:-1', 'media:lib-1', 'tv:-2', 'media:lib-2']);
});

test('without both sides under way the shelf keeps its usual length', () => {
  const onlyScreen = homeUpNextMixed({ screenRows: [show(-1), show(-2), movie(-3), movie(-4)] });
  assert.equal(onlyScreen.length, HOME_UP_NEXT_LIMIT);
  const media = homeMediaUpNext([libRow(1, 'book'), libRow(2, 'game'), libRow(3, 'book'), libRow(4, 'book')]);
  const savedOnly = homeUpNextMixed({ screenRows: [movie(-3)], mediaRows: media });
  assert.deepEqual(savedOnly.map(r => r.key), ['media:lib-1', 'media:lib-2', 'media:lib-3']);
});

test('titles saved and not started come after everything under way', () => {
  const media = homeMediaUpNext([libRow(1, 'book')]);
  const rows = homeUpNextMixed({ screenRows: [movie(-3), show(-1)], mediaRows: media });
  assert.deepEqual(rows.map(r => r.key), ['tv:-1', 'media:lib-1', 'movie:-3']);
});

test('a free plan that keeps books leads with books, and movies and TV lose their buttons', () => {
  const access = typeAccess({ trialEnded: true, freeType: 'books' });
  const media = homeMediaUpNext([libRow(1, 'game'), libRow(2, 'book')], { access });
  const rows = homeUpNextMixed({ screenRows: [show(-1)], mediaRows: media, access });
  assert.deepEqual(rows.map(r => [r.key, r.readOnly]), [
    ['media:lib-2', false],
    ['media:lib-1', true],
    ['tv:-1', true],
  ]);
});

test('Movies and TV kept for free: nothing changes order, books and games are read-only', () => {
  const access = typeAccess({ trialEnded: true, freeType: 'screen' });
  const media = homeMediaUpNext([libRow(1, 'book')], { access });
  const rows = homeUpNextMixed({ screenRows: [show(-1)], mediaRows: media, access });
  assert.deepEqual(rows.map(r => [r.key, r.readOnly]), [['tv:-1', false], ['media:lib-1', true]]);
});

test('homeMediaReleases: saved items out in the seven days from today, soonest first', () => {
  const rows = [
    libRow(1, 'game', 'planned', { release_date: '2026-12-26' }),
    libRow(2, 'game', 'planned', { release_date: '2026-12-23' }),
    libRow(3, 'game', 'planned', { release_date: '2026-12-30' }), // the eighth day
    libRow(4, 'game', 'finished', { release_date: '2026-12-24' }),
    libRow(5, 'game', 'planned', { release_date: '2026-12-22' }), // yesterday
    // A book's bare publication year is not a release day.
    libRow(6, 'book', 'planned', { release_date: '2027-01-01' }),
  ];
  assert.deepEqual(homeMediaReleases(rows, '2026-12-23').map(c => [c.key, c.date]), [
    ['media:lib-2', '2026-12-23'],
    ['media:lib-1', '2026-12-26'],
  ]);
  assert.deepEqual(homeMediaReleases(rows, 'not a day'), []);
  const book = homeMediaReleases([libRow(7, 'book', 'planned', { release_date: '2026-12-25' })], '2026-12-31', { days: 7 });
  assert.deepEqual(book, []);
});

test('mergeReleases puts both kinds in date order, a movie or show first on the same day', () => {
  const screen = [{ key: 'tv:-1', date: '2026-12-24' }, { key: 'movie:-2', date: '2026-12-26' }];
  const media = [{ key: 'media:a', date: '2026-12-23' }, { key: 'media:b', date: '2026-12-24' }];
  assert.deepEqual(mergeReleases(screen, media).map(c => c.key), ['media:a', 'tv:-1', 'media:b', 'movie:-2']);
  assert.equal(mergeReleases(screen, media, { limit: 2 }).length, 2);
});

test('homeMediaCount waits for the library before it answers', () => {
  assert.equal(homeMediaCount(null), undefined);
  assert.equal(homeMediaCount({ active: false, loading: false, rows: [] }), undefined);
  assert.equal(homeMediaCount({ active: true, loading: true, rows: [] }), undefined);
  assert.equal(homeMediaCount({ active: true, loading: false, error: { message: 'down' }, rows: [] }), undefined);
  assert.equal(homeMediaCount({ active: true, loading: false, rows: [] }), 0);
  assert.equal(homeMediaCount({ active: true, loading: false, rows: [libRow(1, 'book')] }), 1);
});
