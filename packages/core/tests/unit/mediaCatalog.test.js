import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeOpenLibraryBook, normalizeIgdbGame, statusLabel, groupForKind, hoursForItem, MEDIA_STATUSES, STATUS_LABELS, openLibraryWorkDescription, normalizeIgdbTimeToBeat, DESCRIPTION_MAX,
  wikidataScreenClaims, wikidataBookWorks, confirmTmdbLink, ALSO_AS_MAX,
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

// "Also as". The numbers below are placeholders for the shape of an id; none
// was looked up and none names a real title.
const cellOf = (value) => ({ value });

test('wikidataScreenClaims reads movies and shows, newest first, once each', () => {
  const claims = wikidataScreenClaims([
    { title: cellOf('A Test Movie'), movie: cellOf('11'), first: cellOf('1977-11-27T00:00:00Z') },
    { tv: cellOf('22'), first: cellOf('2011-04-17T00:00:00Z') },
    { title: cellOf('A Test Movie'), movie: cellOf('11'), first: cellOf('1980-01-01T00:00:00Z') },
    { title: cellOf('No id') },
    { title: cellOf('Not a number'), movie: cellOf('tt0000001') },
    { title: cellOf('Zero'), movie: cellOf('0') },
    null,
  ]);
  assert.deepEqual(claims, [
    { kind: 'tv', tmdbId: 22, title: null, year: 2011 },
    { kind: 'movie', tmdbId: 11, title: 'A Test Movie', year: 1977 },
  ]);
  assert.deepEqual(wikidataScreenClaims(undefined), []);
});

test('wikidataScreenClaims keeps at most ALSO_AS_MAX', () => {
  const rows = Array.from({ length: ALSO_AS_MAX + 5 }, (_, i) => ({ movie: cellOf(String(100 + i)), first: cellOf(`${1950 + i}-01-01`) }));
  const claims = wikidataScreenClaims(rows);
  assert.equal(claims.length, ALSO_AS_MAX);
  assert.equal(claims[0].year, 1950 + ALSO_AS_MAX + 4);
});

test('wikidataBookWorks keeps only Open Library work ids, oldest first', () => {
  const body = { id: 11, title: 'A Test Movie', release_date: '1977-11-27' };
  const from = { title: cellOf('A Test Movie'), released: cellOf('1977-11-27T00:00:00Z') };
  assert.deepEqual(wikidataBookWorks([
    { ...from, olid: cellOf('OL2W'), first: cellOf('1999-01-01T00:00:00Z') },
    { ...from, olid: cellOf('OL1W'), first: cellOf('1996-08-01T00:00:00Z') },
    { ...from, olid: cellOf('OL3W') },
    { ...from, olid: cellOf('OL1W'), first: cellOf('2001-01-01T00:00:00Z') },
    { ...from, olid: cellOf('OL9M') },            // an edition, not a work
    { ...from, olid: cellOf('OL1W) OR key:(*') }, // would break out of the Open Library query
    {},
  ], 'movie', 11, body), ['OL1W', 'OL2W', 'OL3W']);
});

test('wikidataBookWorks ignores an entry TMDB does not recognise as this title', () => {
  const body = { id: 11, title: 'A Test Movie', release_date: '1977-11-27' };
  const rows = [
    { olid: cellOf('OL1W'), title: cellOf('A Test Movie'), released: cellOf('1977-11-27T00:00:00Z') },
    // Some other entry carrying this TMDB id: its books are not this movie's.
    { olid: cellOf('OL7W'), title: cellOf('Something Else'), released: cellOf('1977-06-01T00:00:00Z') },
    { olid: cellOf('OL8W') },
  ];
  assert.deepEqual(wikidataBookWorks(rows, 'movie', 11, body), ['OL1W']);
  // TMDB has no such title (or Plot treats it as adult): no books at all.
  assert.deepEqual(wikidataBookWorks(rows, 'movie', 11, null), []);
});

test('confirmTmdbLink keeps a link only when TMDB describes the same title', () => {
  const claim = { kind: 'movie', tmdbId: 11, title: 'A Test Movie', year: 1977 };
  const body = { id: 11, title: 'A Test Movie', original_title: 'Un film', release_date: '1977-11-27', poster_path: '/p.jpg' };
  assert.deepEqual(confirmTmdbLink(claim, body),
    { kind: 'movie', tmdbId: 11, title: 'A Test Movie', year: 1977, posterPath: '/p.jpg' });
  // Punctuation and case aside; a date a year out is the same release.
  assert.equal(confirmTmdbLink(claim, { ...body, title: 'a test: movie!', release_date: '1978-01-01' }).year, 1978);
  // The original title counts, and a missing date on either side does not rule it out.
  assert.ok(confirmTmdbLink({ ...claim, title: 'Un Film', year: null }, body));
  assert.ok(confirmTmdbLink(claim, { ...body, release_date: '' }));
  // Same title, a different decade: a remake, not this one.
  assert.equal(confirmTmdbLink(claim, { ...body, release_date: '1990-02-01' }), null);
  // A matching year is not enough without the title.
  assert.equal(confirmTmdbLink(claim, { ...body, title: 'Renamed', original_title: 'Renamed' }), null);
  assert.equal(confirmTmdbLink({ ...claim, title: null }, body), null);
  // TMDB answered for a different id, has no such title, or flags it adult.
  assert.equal(confirmTmdbLink(claim, { ...body, id: 12 }), null);
  assert.equal(confirmTmdbLink(claim, null), null);
  assert.equal(confirmTmdbLink(claim, { ...body, adult: true }), null);
});

test('confirmTmdbLink reads a show by its name and first air date', () => {
  const claim = { kind: 'tv', tmdbId: 22, title: 'A Test Show', year: 2011 };
  assert.deepEqual(confirmTmdbLink(claim, { id: 22, name: 'A Test Show', first_air_date: '2011-04-17', poster_path: null }),
    { kind: 'tv', tmdbId: 22, title: 'A Test Show', year: 2011, posterPath: null });
  // A movie's fields do not stand in for a show's.
  assert.equal(confirmTmdbLink(claim, { id: 22, title: 'A Test Show', release_date: '2011-04-17' }), null);
});

test('bookGenres keeps real genres and drops library catalog headings', async () => {
  const { bookGenres, BOOK_GENRE_MAX } = await import('../../mediaCatalog.js');
  assert.deepEqual(
    bookGenres(['Brothers and sisters', 'series:A_Series', 'award:some_award=1970', 'genre:tragedy', 'form:novel', 'Ciencia-ficción', 'Science fiction', 'Fiction, Romance, Historical, Regency', 'LITERARY CRITICISM']),
    ['Tragedy', 'Science fiction', 'Romance', 'Literary criticism'],
  );
  // "Fiction" alone is better than nothing, but never sits beside a real genre.
  assert.deepEqual(bookGenres(['Fiction', 'A place (imaginary)']), ['Fiction']);
  assert.deepEqual(bookGenres(['Fiction', 'Fantasy fiction']), ['Fantasy']);
  assert.deepEqual(bookGenres(['Historical fiction', 'Fiction, historical, general']), ['Historical fiction']);
  // No known genre means no tags, and its own output passes through unchanged.
  assert.deepEqual(bookGenres(['Brothers and sisters', 42, null]), []);
  assert.deepEqual(bookGenres(undefined), []);
  const many = bookGenres(['Fantasy', 'Horror', 'Romance', 'Mystery', 'Thriller', 'Crime']);
  assert.equal(many.length, BOOK_GENRE_MAX);
  assert.deepEqual(bookGenres(many), many);
});

test('a book is stored with tidy genres from all of its subjects', () => {
  const book = normalizeOpenLibraryBook({
    key: '/works/OL1W', title: 'A Book',
    subject: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Horror tales'],
  });
  assert.deepEqual(book.genres, ['Horror']);
});

test('coverThumbUrl asks each provider for its small cover', async () => {
  const { coverThumbUrl } = await import('../../mediaCatalog.js');
  assert.equal(coverThumbUrl('https://covers.openlibrary.org/b/id/1-L.jpg'), 'https://covers.openlibrary.org/b/id/1-M.jpg');
  assert.equal(coverThumbUrl('https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg'), 'https://images.igdb.com/igdb/image/upload/t_cover_small/abc.jpg');
  assert.equal(coverThumbUrl('https://example.com/c-L.jpg'), 'https://example.com/c-L.jpg');
  assert.equal(coverThumbUrl(''), null);
  assert.equal(coverThumbUrl(null), null);
});

// What search orders a book or game by (search.js resultReach). Made-up counts.
test('a book and a game carry how many people rated or logged them, or null', () => {
  assert.equal(normalizeOpenLibraryBook({ key: '/works/OLTEST9W', title: 'Counted', readinglog_count: 4699 }).reach, 4699);
  assert.equal(normalizeOpenLibraryBook({ key: '/works/OLTEST9W', title: 'Uncounted' }).reach, null);
  assert.equal(normalizeOpenLibraryBook({ key: '/works/OLTEST9W', title: 'Zero', readinglog_count: 0 }).reach, null);
  assert.equal(normalizeIgdbGame({ id: 1, name: 'Counted', total_rating_count: 6122 }).reach, 6122);
  assert.equal(normalizeIgdbGame({ id: 1, name: 'Uncounted' }).reach, null);
  assert.equal(normalizeIgdbGame({ id: 1, name: 'Odd', total_rating_count: 'lots' }).reach, null);
});
