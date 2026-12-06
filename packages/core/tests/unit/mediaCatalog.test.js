import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeOpenLibraryBook, normalizeIgdbGame, statusLabel, groupForKind, hoursForItem, MEDIA_STATUSES, STATUS_LABELS, openLibraryWorkDescription, normalizeIgdbTimeToBeat, DESCRIPTION_MAX,
} from '../../mediaCatalog.js';

// The IDs below are inline provider-response shapes, not looked-up titles: the
// tests check the mapping, not that any ID names a real work.

test('every kind has a word for every internal status', () => {
  for (const kind of Object.keys(STATUS_LABELS)) {
    for (const status of MEDIA_STATUSES) assert.ok(statusLabel(kind, status), `${kind}/${status}`);
  }
});

test('games say Beaten and Shelved, books say Read and Paused', () => {
  assert.equal(statusLabel('game', 'finished'), 'Beaten');
  assert.equal(statusLabel('game', 'paused'), 'Shelved');
  assert.equal(statusLabel('book', 'finished'), 'Read');
  assert.equal(statusLabel('audiobook', 'planned'), 'Want to listen');
});

test('groupForKind puts books and audiobooks together, games apart', () => {
  assert.equal(groupForKind('book'), 'books');
  assert.equal(groupForKind('audiobook'), 'books');
  assert.equal(groupForKind('game'), 'games');
});

test('normalizeOpenLibraryBook maps a work document', () => {
  const item = normalizeOpenLibraryBook({
    key: '/works/OLTEST1W',
    title: ' A Test Book ',
    author_name: ['Ada Author'],
    first_publish_year: 1999,
    cover_i: 123,
    isbn: ['9780000000001', '0000000001', '9780000000002'],
    number_of_pages_median: 320,
    subject: ['Fiction'],
  });
  assert.equal(item.kind, 'book');
  assert.equal(item.sourceId, 'OLTEST1W');
  assert.equal(item.title, 'A Test Book');
  assert.equal(item.year, 1999);
  assert.equal(item.coverUrl, 'https://covers.openlibrary.org/b/id/123-L.jpg');
  assert.deepEqual(item.externalIds.isbn13, ['9780000000001', '9780000000002']);
  assert.deepEqual(item.creators, [{ name: 'Ada Author', role: 'author' }]);
  assert.equal(item.extension.pageCount, 320);
});

test('normalizeOpenLibraryBook tolerates missing fields and rejects unusable docs', () => {
  const sparse = normalizeOpenLibraryBook({ key: '/works/OLTEST2W', title: 'Sparse' });
  assert.equal(sparse.coverUrl, null);
  assert.equal(sparse.year, null);
  assert.deepEqual(sparse.creators, []);
  assert.equal(sparse.extension.pageCount, null);
  assert.equal(normalizeOpenLibraryBook({ title: 'No key' }), null);
  assert.equal(normalizeOpenLibraryBook({ key: '/works/OLTEST3W' }), null);
  assert.equal(normalizeOpenLibraryBook(null), null);
});

test('normalizeIgdbGame maps developers, publishers, cover and date', () => {
  const item = normalizeIgdbGame({
    id: 77,
    name: 'Test Game',
    summary: 'A game.',
    first_release_date: 1700000000,
    cover: { image_id: 'co1abc' },
    genres: [{ name: 'Adventure' }],
    platforms: [{ name: 'PC' }],
    involved_companies: [
      { developer: true, publisher: false, company: { name: 'Dev Co' } },
      { developer: false, publisher: true, company: { name: 'Pub Co' } },
    ],
  });
  assert.equal(item.kind, 'game');
  assert.equal(item.sourceId, '77');
  assert.equal(item.releaseDate, '2023-11-14');
  assert.equal(item.year, 2023);
  assert.equal(item.coverUrl, 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg');
  assert.deepEqual(item.extension.developers, ['Dev Co']);
  assert.deepEqual(item.extension.publishers, ['Pub Co']);
  assert.deepEqual(item.externalIds, { igdb: '77' });
});

test('normalizeIgdbGame handles an unreleased game with no cover', () => {
  const item = normalizeIgdbGame({ id: 5, name: 'Upcoming' });
  assert.equal(item.releaseDate, null);
  assert.equal(item.year, null);
  assert.equal(item.coverUrl, null);
  assert.equal(normalizeIgdbGame({ name: 'No id' }), null);
});

test('hoursForItem estimates pages, trusts audiobook length and game hours', () => {
  assert.equal(hoursForItem('book', { pageCount: 400 }), 10);
  assert.equal(hoursForItem('audiobook', { lengthMinutes: 90 }), 1.5);
  assert.equal(hoursForItem('game', { hoursPlayed: 12 }), 12);
  assert.equal(hoursForItem('book', {}), 0);
});

test('a work description is read from either shape Open Library uses', () => {
  assert.equal(openLibraryWorkDescription({ description: 'Plain text.' }), 'Plain text.');
  assert.equal(openLibraryWorkDescription({ description: { type: '/type/text', value: 'In a value.' } }), 'In a value.');
  assert.equal(openLibraryWorkDescription({}), null);
  assert.equal(openLibraryWorkDescription({ description: '   ' }), null);
  assert.equal(openLibraryWorkDescription(null), null);
});

test('a work description loses its source credit, link markup and reference block', () => {
  const raw = 'A tale. ([source][1])\r\n\r\nSee [the site](https://example.invalid/a).\n\n----------\nAlso contained in:\n- [Another](https://example.invalid/b)\n\n  [1]: https://example.invalid/c';
  assert.equal(openLibraryWorkDescription({ description: { value: raw } }), 'A tale.\n\nSee the site.');
  assert.equal(openLibraryWorkDescription({ description: 'One.\n\n\n\nTwo.\n\n[1]: https://example.invalid/c' }), 'One.\n\nTwo.');
  assert.equal(openLibraryWorkDescription({ description: 'x'.repeat(DESCRIPTION_MAX + 50) }).length, DESCRIPTION_MAX);
});

test('time to beat is whole minutes, and a missing figure is null rather than zero', () => {
  assert.deepEqual(normalizeIgdbTimeToBeat({ hastily: 36000, normally: 54030, completely: 0 }),
    { mainMinutes: 600, extrasMinutes: 901, completeMinutes: null });
  assert.deepEqual(normalizeIgdbTimeToBeat(null), { mainMinutes: null, extrasMinutes: null, completeMinutes: null });
});

/* Open Library is publicly editable. Each of these inputs made an earlier,
 * unbounded version of the patterns take seconds; bounded, they are instant. */
test('a hostile description is handled quickly and cut to length', () => {
  for (const flood of ['\n', '[', ' ', '-', '[a](', '\n[1]']) {
    const started = Date.now();
    const out = openLibraryWorkDescription({ description: `Real text. ${flood.repeat(300000)}` });
    assert.ok(Date.now() - started < 500, `slow on ${JSON.stringify(flood)}`);
    assert.ok(out === null || out.length <= DESCRIPTION_MAX);
  }
});
