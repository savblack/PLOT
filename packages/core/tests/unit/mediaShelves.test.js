import assert from 'node:assert/strict';
import test from 'node:test';

import {
  libraryCounts, filterLibrary, continueShelf, libraryCard, catalogResultCard, progressPercent, releaseDay, upcomingShelf,
} from '../../mediaShelves.js';

// Inline rows stand in for a library; nothing here names a real title.
const row = (id, kind, status, fields = {}, item = {}) => ({
  id, media_item_id: `item-${id}`, status, progress_value: null, progress_unit: null, rating: null, note: null,
  media_items: { id: `item-${id}`, kind, title: `Title ${id}`, source: kind === 'game' ? 'igdb' : kind === 'anime' || kind === 'manga' ? 'anilist' : 'openlibrary', release_date: null, ...item },
  ...fields,
});

test('libraryCounts counts every kind and status, zeros included', () => {
  const counts = libraryCounts([
    row('a', 'book', 'finished'), row('b', 'book', 'planned'), row('c', 'book', 'finished'),
    row('d', 'game', 'in_progress'), row('e', 'podcast', 'planned'), row('f', 'book', 'made-up'), null,
  ]);
  assert.deepEqual(counts.book, { total: 3, planned: 1, in_progress: 0, finished: 2, paused: 0, dropped: 0 });
  assert.equal(counts.game.in_progress, 1);
  assert.deepEqual(counts.audiobook, { total: 0, planned: 0, in_progress: 0, finished: 0, paused: 0, dropped: 0 });
  assert.equal(libraryCounts(undefined).book.total, 0);
});

test('filterLibrary narrows by kind and status and keeps the order', () => {
  const rows = [row('a', 'book', 'finished'), row('b', 'game', 'planned'), row('c', 'book', 'planned'), null];
  assert.deepEqual(filterLibrary(rows, { kinds: ['book'] }).map((r) => r.id), ['a', 'c']);
  assert.deepEqual(filterLibrary(rows, { statuses: ['planned'] }).map((r) => r.id), ['b', 'c']);
  assert.deepEqual(filterLibrary(rows, { kinds: ['game'], statuses: ['finished'] }), []);
  assert.deepEqual(filterLibrary(rows).map((r) => r.id), ['a', 'b', 'c']);
});

test('progressPercent reads a percent directly and works one out when it can', () => {
  assert.equal(progressPercent(row('a', 'book', 'in_progress', { progress_value: '42.4', progress_unit: 'percent' })), 42);
  assert.equal(progressPercent(row('a', 'book', 'in_progress', { progress_value: 140, progress_unit: 'percent' })), 100);
  assert.equal(progressPercent(row('a', 'audiobook', 'in_progress', { progress_value: 150, progress_unit: 'minutes' },
    { media_audiobook: { length_min: 600 } })), 25);
  assert.equal(progressPercent(row('a', 'game', 'in_progress', { progress_value: 5, progress_unit: 'hours' },
    { media_game: [{ time_to_beat_main_min: 600 }] })), 50);
  // Nothing to measure against, or nothing recorded: unknown, not zero.
  assert.equal(progressPercent(row('a', 'game', 'in_progress', { progress_value: 5, progress_unit: 'hours' })), null);
  assert.equal(progressPercent(row('a', 'book', 'in_progress')), null);
  assert.equal(progressPercent(row('a', 'book', 'in_progress', { progress_value: -3, progress_unit: 'percent' })), null);
  assert.equal(progressPercent(row('a', 'book', 'in_progress', { progress_value: 0, progress_unit: 'percent' })), 0);
  assert.equal(progressPercent(null), null);
});

test('continueShelf lists what is under way, in the order given', () => {
  const shelf = continueShelf([
    row('a', 'book', 'in_progress', { progress_value: 10, progress_unit: 'percent' }),
    row('b', 'book', 'finished'),
    row('c', 'game', 'in_progress'),
    row('d', 'podcast', 'in_progress'),
  ]);
  assert.deepEqual(shelf.map((e) => [e.row.id, e.percent]), [['a', 10], ['c', null]]);
  assert.equal(continueShelf([row('a', 'book', 'in_progress'), row('b', 'book', 'in_progress')], { limit: 1 }).length, 1);
});

test('releaseDay never treats a book\'s first-published year as a day', () => {
  assert.equal(releaseDay({ source: 'igdb', release_date: '2027-03-14' }), '2027-03-14');
  assert.equal(releaseDay({ source: 'igdb', release_date: '2027-01-01' }), '2027-01-01');
  // Hardcover stores a year-only audiobook as 1 January too.
  assert.equal(releaseDay({ source: 'hardcover', release_date: '2027-01-01' }), null);
  assert.equal(releaseDay({ source: 'hardcover', release_date: '2027-05-04' }), '2027-05-04');
  assert.equal(releaseDay({ source: 'openlibrary', release_date: '2027-01-01' }), null);
  assert.equal(releaseDay({ source: 'openlibrary', release_date: '2027-05-02' }), '2027-05-02');
  assert.equal(releaseDay({ source: 'igdb', release_date: null }), null);
  assert.equal(releaseDay({ source: 'igdb', release_date: 'soon' }), null);
  assert.equal(releaseDay(null), null);
});

test('upcomingShelf lists what is not out yet, soonest first', () => {
  const rows = [
    row('late', 'game', 'planned', {}, { release_date: '2027-09-01' }),
    row('soon', 'game', 'planned', {}, { release_date: '2027-01-15' }),
    row('today', 'game', 'planned', {}, { release_date: '2026-12-06' }),
    row('out', 'game', 'planned', {}, { release_date: '2020-05-05' }),
    row('done', 'game', 'finished', {}, { release_date: '2027-02-02' }),
    row('dropped', 'game', 'dropped', {}, { release_date: '2027-02-02' }),
    row('book', 'book', 'planned', {}, { release_date: '2027-01-01' }),
    row('undated', 'game', 'planned'),
  ];
  assert.deepEqual(upcomingShelf(rows, '2026-12-06').map((e) => [e.row.id, e.day]),
    [['soon', '2027-01-15'], ['late', '2027-09-01']]);
  assert.equal(upcomingShelf(rows, '2026-12-06', { limit: 1 }).length, 1);
  // Without a real day to compare against, nothing is claimed.
  assert.deepEqual(upcomingShelf(rows, undefined), []);
  assert.deepEqual(upcomingShelf(rows, 'today'), []);
});

test('libraryCard gives every kind the same poster facts, and says what it is in words', () => {
  const book = libraryCard(row('a', 'book', 'in_progress', { progress_value: 45, progress_unit: 'percent' }, { cover_url: 'https://covers.example/a.jpg' }));
  assert.deepEqual(book, { id: 'a', kind: 'book', title: 'Title a', coverUrl: 'https://covers.example/a.jpg', meta: 'Book · Reading', percent: 45 });
  assert.equal(libraryCard(row('b', 'audiobook', 'planned')).meta, 'Audiobook · Want to listen');
  assert.equal(libraryCard(row('c', 'game', 'finished')).meta, 'Game · Finished');
});

test('libraryCard shows a bar only while the item is under way and the amount is known', () => {
  // Finished with a stored percent: no bar.
  assert.equal(libraryCard(row('a', 'book', 'finished', { progress_value: 100, progress_unit: 'percent' })).percent, null);
  // A game with hours but no main-story time: under way, amount unknown.
  assert.equal(libraryCard(row('b', 'game', 'in_progress', { progress_value: 6, progress_unit: 'hours' })).percent, null);
  assert.equal(libraryCard(row('c', 'game', 'in_progress', { progress_value: 6, progress_unit: 'hours' }, { media_game: { time_to_beat_main_min: 720 } })).percent, 50);
});

test('libraryCard never throws on a row with no cover, no item or an unknown kind', () => {
  assert.deepEqual(libraryCard(row('a', 'book', 'planned', {}, { cover_url: '' })).coverUrl, null);
  assert.deepEqual(libraryCard({ id: 'x', status: 'planned' }), { id: 'x', kind: null, title: '', coverUrl: null, meta: '', percent: null });
  assert.equal(libraryCard(row('b', 'podcast', 'planned')).meta, '');
  assert.equal(libraryCard(null).title, '');
});

test('catalogResultCard gives a search row its line and the label a movie row has', () => {
  const card = catalogResultCard({ id: 'item-1', kind: 'book', title: 'A Test Book', year: 1965, coverUrl: 'https://covers.example/a.jpg', creators: [{ name: 'Test Author' }] });
  assert.deepEqual(card, { id: 'item-1', kind: 'book', title: 'A Test Book', coverUrl: 'https://covers.example/a.jpg', meta: '1965 · Test Author', kindLabel: 'Book' });
  assert.equal(catalogResultCard({ id: 'item-2', kind: 'game', title: 'A Test Game' }).kindLabel, 'Game');
  assert.equal(catalogResultCard({ id: 'item-2', kind: 'game', title: 'A Test Game' }).meta, '');
});

test('a search row asks for the small cover', () => {
  assert.equal(catalogResultCard({ id: 'a', kind: 'book', title: 'A', coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg' }).coverUrl, 'https://covers.openlibrary.org/b/id/1-M.jpg');
  assert.equal(catalogResultCard({ id: 'a', kind: 'book', title: 'A' }).coverUrl, null);
});

test('libraryCounts and filterLibrary know anime and manga', () => {
  const rows = [row('a', 'anime', 'in_progress'), row('b', 'manga', 'finished'), row('c', 'anime', 'planned')];
  const counts = libraryCounts(rows);
  assert.equal(counts.anime.total, 2);
  assert.equal(counts.manga.finished, 1);
  assert.deepEqual(filterLibrary(rows, { kinds: ['anime', 'manga'] }).map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(continueShelf(rows).map((entry) => entry.row.id), ['a']);
});

test('an anime shows its progress bar from episodes watched, a manga never does', () => {
  const anime = row('a', 'anime', 'in_progress', { progress_value: 6, progress_unit: 'episodes' }, { media_anime: { episodes: 12 } });
  assert.equal(progressPercent(anime), 50);
  assert.equal(progressPercent(row('b', 'anime', 'in_progress', { progress_value: 6, progress_unit: 'episodes' }, { media_anime: { episodes: null } })), null);
  assert.equal(progressPercent(row('c', 'manga', 'in_progress', { progress_value: 40, progress_unit: 'chapters' })), null);
  assert.equal(libraryCard(anime).meta, 'Anime · Watching');
  assert.equal(libraryCard(row('d', 'manga', 'planned')).meta, 'Manga · Want to read');
});

test('a search row for an anime carries its thumb and label', () => {
  const card = catalogResultCard({
    id: 'x', kind: 'anime', title: 'T', year: 2020, creators: [{ name: 'Studio', role: 'studio' }],
    coverUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-abc.jpg',
  });
  assert.equal(card.kindLabel, 'Anime');
  assert.equal(card.meta, '2020 · Studio');
  assert.equal(card.coverUrl, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1-abc.jpg');
});
