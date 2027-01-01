import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeOpenLibraryBook, normalizeIgdbGame, statusLabel, groupForKind, hoursForItem, MEDIA_STATUSES, STATUS_LABELS, openLibraryWorkDescription, normalizeIgdbTimeToBeat, DESCRIPTION_MAX,
  wikidataScreenClaims, wikidataBookWorks, confirmTmdbLink, ALSO_AS_MAX,
  normalizeAnilistMedia, anilistDescription, coverThumbUrl, PROGRESS_UNITS,
  normalizeHardcoverAudiobook, hardcoverAudioDetail, sameWorkOtherFormat,
} from '../../mediaCatalog.js';

// The IDs below are inline provider-response shapes, not looked-up titles: the
// tests check the mapping, not that any ID names a real work.

test('every kind has a word for every internal status', () => {
  for (const kind of Object.keys(STATUS_LABELS)) {
    for (const status of MEDIA_STATUSES) assert.ok(statusLabel(kind, status), `${kind}/${status}`);
  }
});

test('games say Finished and Shelved, books say Read and Paused', () => {
  assert.equal(statusLabel('game', 'finished'), 'Finished');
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

// Made-up games: no slug, name or id here is a real one.
const v = (value) => ({ value });

test('wikidataGameClaims reads slugs with their names, newest first, and drops what cannot be checked', async () => {
  const { wikidataGameClaims } = await import('../../mediaCatalog.js');
  const rows = [
    { igdb: v('a-test-game'), title: v('A Test Game'), aliases: v('Test Game One|ATG'), first: v('2001-11-16T00:00:00Z') },
    { igdb: v('a-test-game'), title: v('A Test Game (again)') },
    { igdb: v('later-game--1'), title: v('Later Game'), aliases: v(''), first: v('2023-02-10T00:00:00Z') },
    // Not a slug IGDB writes, and so never put in a query.
    { igdb: v('bad"; fields *;'), title: v('Injected') },
    { igdb: v('Capital-Letters'), title: v('Capitals') },
    // No name: nothing to check IGDB's answer against.
    { igdb: v('nameless-game') },
    {},
  ];
  assert.deepEqual(wikidataGameClaims(rows), [
    { slug: 'later-game--1', titles: ['Later Game'], year: 2023 },
    { slug: 'a-test-game', titles: ['A Test Game', 'Test Game One', 'ATG'], year: 2001 },
  ]);
  // A row the caller refuses never counts.
  assert.deepEqual(wikidataGameClaims(rows, (row) => row.igdb.value !== 'a-test-game').map((c) => c.slug), ['later-game--1']);
  assert.deepEqual(wikidataGameClaims(null), []);
  const many = Array.from({ length: ALSO_AS_MAX + 4 }, (_, i) => ({ igdb: v(`game-${i}`), title: v(`Game ${i}`) }));
  assert.equal(wikidataGameClaims(many).length, ALSO_AS_MAX);
});

test('confirmIgdbLink keeps a game only when IGDB calls it by a name Wikidata gave', async () => {
  const { confirmIgdbLink } = await import('../../mediaCatalog.js');
  const claim = { slug: 'a-test-game', titles: ['A Test Game', 'Test Game One'], year: 2001 };
  const game = { id: 7, slug: 'a-test-game', name: 'A Test Game', first_release_date: Date.UTC(2001, 10, 16) / 1000 };
  const kept = confirmIgdbLink(claim, game);
  assert.deepEqual({ kind: kept.kind, source: kept.source, sourceId: kept.sourceId, title: kept.title, year: kept.year },
    { kind: 'game', source: 'igdb', sourceId: '7', title: 'A Test Game', year: 2001 });
  // An alias counts, punctuation and case aside; a year out is the same release.
  assert.ok(confirmIgdbLink(claim, { ...game, name: 'test game: ONE', first_release_date: Date.UTC(2002, 0, 5) / 1000 }));
  // A missing year on either side does not rule it out.
  assert.ok(confirmIgdbLink({ ...claim, year: null }, game));
  assert.ok(confirmIgdbLink(claim, { ...game, first_release_date: undefined }));
  // Another name, another slug, a remake a decade on, or no answer at all.
  assert.equal(confirmIgdbLink(claim, { ...game, name: 'Something Else' }), null);
  assert.equal(confirmIgdbLink(claim, { ...game, slug: 'a-test-game--1' }), null);
  assert.equal(confirmIgdbLink(claim, { ...game, first_release_date: Date.UTC(2015, 0, 1) / 1000 }), null);
  assert.equal(confirmIgdbLink(claim, undefined), null);
  assert.equal(confirmIgdbLink(null, game), null);
});

test('wikidataRowIsTmdbTitle accepts a row only when its subject is the title TMDB has', async () => {
  const { wikidataRowIsTmdbTitle } = await import('../../mediaCatalog.js');
  const body = { id: 11, title: 'A Test Movie', release_date: '1977-11-27' };
  assert.equal(wikidataRowIsTmdbTitle({ subject: v('A Test Movie'), released: v('1977-05-25T00:00:00Z') }, 'movie', 11, body), true);
  assert.equal(wikidataRowIsTmdbTitle({ subject: v('Another Movie'), released: v('1977-05-25T00:00:00Z') }, 'movie', 11, body), false);
  assert.equal(wikidataRowIsTmdbTitle({ subject: v('A Test Movie') }, 'movie', 11, null), false);
});

test('wikidataGameSources reads a game\'s books and screen titles only from the entry IGDB names', async () => {
  const { wikidataGameSources } = await import('../../mediaCatalog.js');
  const entry = { gameTitle: v('A Test Game 3'), gameAliases: v('Test Game III|TG3') };
  const rows = [
    { ...entry, title: v('Second Book'), olid: v('OL2W'), first: v('1995-01-01T00:00:00Z') },
    { ...entry, title: v('First Book'), olid: v('OL1W'), first: v('1993-01-01T00:00:00Z') },
    { ...entry, title: v('A Test Show'), tv: v('22'), first: v('2019-12-20T00:00:00Z') },
    // An edition or an author is not a work.
    { ...entry, title: v('An Edition'), olid: v('OL9M') },
    // Another entry carrying the same slug under another name: not this game.
    { gameTitle: v('Unrelated Game'), title: v('Planted Book'), olid: v('OL666W') },
  ];
  assert.deepEqual(wikidataGameSources(rows, 'Test Game III'), {
    screens: [{ kind: 'tv', tmdbId: 22, title: 'A Test Show', year: 2019 }],
    olids: ['OL1W', 'OL2W'],
  });
  assert.deepEqual(wikidataGameSources(rows, 'Some Other Name'), { screens: [], olids: [] });
  assert.deepEqual(wikidataGameSources(rows, ''), { screens: [], olids: [] });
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

// Shaped like AniList's GraphQL Media; never fetched.
const anilistAnime = (fields = {}) => ({
  id: 4242, idMal: 777, type: 'ANIME', format: 'TV', status: 'FINISHED',
  title: { romaji: 'Romaji Title', english: 'English Title', native: 'Native Title' },
  description: 'First line.<br><br><i>Second</i> &amp; <b>third</b> line.<br />~!A secret!~ End.',
  startDate: { year: 2023, month: 4, day: 9 }, season: 'SPRING', seasonYear: 2023,
  episodes: 12, duration: 24, chapters: null, volumes: null, isAdult: false,
  genres: ['Action', 'Fantasy'], popularity: 98765,
  coverImage: { large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx4242-abc.jpg' },
  studios: { nodes: [{ name: 'Studio One' }, { name: 'Studio Two' }] },
  ...fields,
});

test('anime and manga have status words, a group and a progress unit', () => {
  assert.equal(statusLabel('anime', 'planned'), 'Want to watch');
  assert.equal(statusLabel('anime', 'in_progress'), 'Watching');
  assert.equal(statusLabel('anime', 'finished'), 'Watched');
  assert.equal(statusLabel('manga', 'planned'), 'Want to read');
  assert.equal(statusLabel('manga', 'finished'), 'Read');
  for (const kind of ['anime', 'manga']) {
    for (const status of MEDIA_STATUSES) assert.ok(STATUS_LABELS[kind][status], `${kind} ${status}`);
    assert.equal(groupForKind(kind), 'anime');
  }
  assert.equal(PROGRESS_UNITS.anime, 'episodes');
  assert.equal(PROGRESS_UNITS.manga, 'chapters');
});

test('normalizeAnilistMedia maps an anime', () => {
  const item = normalizeAnilistMedia(anilistAnime());
  assert.equal(item.kind, 'anime');
  assert.equal(item.group, 'anime');
  assert.equal(item.source, 'anilist');
  assert.equal(item.sourceId, 'anime:4242');
  assert.equal(item.title, 'English Title');
  assert.equal(item.releaseDate, '2023-04-09');
  assert.equal(item.year, 2023);
  assert.equal(item.coverUrl, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx4242-abc.jpg');
  assert.deepEqual(item.genres, ['Action', 'Fantasy']);
  assert.deepEqual(item.creators, [{ name: 'Studio One', role: 'studio' }, { name: 'Studio Two', role: 'studio' }]);
  assert.deepEqual(item.externalIds, { anilist: '4242', mal: '777' });
  assert.deepEqual(item.extension, {
    format: 'TV', episodes: 12, durationMinutes: 24, season: 'SPRING', seasonYear: 2023,
    studios: ['Studio One', 'Studio Two'], airingStatus: 'FINISHED',
  });
  assert.equal(item.reach, 98765);
});

test('normalizeAnilistMedia falls back from English to romaji to native, and drops a title-less entry', () => {
  assert.equal(normalizeAnilistMedia(anilistAnime({ title: { romaji: 'Only Romaji', english: null, native: 'N' } })).title, 'Only Romaji');
  assert.equal(normalizeAnilistMedia(anilistAnime({ title: { romaji: ' ', english: '', native: 'Only Native' } })).title, 'Only Native');
  assert.equal(normalizeAnilistMedia(anilistAnime({ title: {} })), null);
  assert.equal(normalizeAnilistMedia(anilistAnime({ id: null })), null);
  assert.equal(normalizeAnilistMedia(null), null);
});

test('normalizeAnilistMedia never returns Hentai, and keeps other adult-flagged series', () => {
  assert.equal(normalizeAnilistMedia(anilistAnime({ isAdult: true, genres: ['Hentai', 'Romance'] })), null);
  assert.equal(normalizeAnilistMedia(anilistAnime({ isAdult: true, genres: ['hentai'], type: 'MANGA' })), null);
  // AniList flags Ecchi TV series adult too; only pornography is left out.
  assert.notEqual(normalizeAnilistMedia(anilistAnime({ isAdult: true, genres: ['Comedy', 'Ecchi'] })), null);
  assert.notEqual(normalizeAnilistMedia(anilistAnime({ isAdult: false })), null);
  // Fail closed: without a genre list there is no telling.
  assert.equal(normalizeAnilistMedia(anilistAnime({ genres: undefined })), null);
  assert.equal(normalizeAnilistMedia(anilistAnime({ genres: null })), null);
  assert.notEqual(normalizeAnilistMedia(anilistAnime({ genres: [] })), null);
});

test('normalizeAnilistMedia handles a partial date, no cover and no MAL id', () => {
  const item = normalizeAnilistMedia(anilistAnime({
    startDate: { year: 2030, month: null, day: null }, seasonYear: null, coverImage: null, idMal: null,
    episodes: null, duration: null, popularity: 0, studios: null, genres: [],
  }));
  assert.equal(item.releaseDate, null); // a year alone is not a release day
  assert.equal(item.year, 2030);
  assert.equal(item.coverUrl, null);
  assert.deepEqual(item.externalIds, { anilist: '4242' });
  assert.equal(item.extension.episodes, null);
  assert.equal(item.extension.durationMinutes, null);
  assert.equal(item.reach, null);
  assert.deepEqual(item.creators, []);
  assert.deepEqual(item.genres, []);
  assert.equal(normalizeAnilistMedia(anilistAnime({ startDate: null, seasonYear: 2031 })).year, 2031);
});

test('normalizeAnilistMedia maps a manga with story and art credits', () => {
  const item = normalizeAnilistMedia(anilistAnime({
    id: 99, type: 'MANGA', format: 'MANGA', status: 'RELEASING', episodes: null, duration: null,
    chapters: 120, volumes: 14, studios: { nodes: [] },
    staff: { edges: [
      { role: 'Story & Art', node: { name: { full: 'Creator One' } } },
      { role: 'Story', node: { name: { full: 'Writer Two' } } },
      { role: 'Art', node: { name: { full: 'Artist Three' } } },
      { role: 'Translator', node: { name: { full: 'Not Credited' } } },
    ] },
  }));
  assert.equal(item.kind, 'manga');
  assert.equal(item.group, 'anime');
  assert.deepEqual(item.creators, [
    { name: 'Creator One', role: 'author' }, { name: 'Creator One', role: 'artist' },
    { name: 'Writer Two', role: 'author' }, { name: 'Artist Three', role: 'artist' },
  ]);
  assert.deepEqual(item.extension, { format: 'MANGA', chapters: 120, volumes: 14, publishingStatus: 'RELEASING' });
  assert.equal(item.externalIds.anilist, '99');
});

test('a light novel (type MANGA, format NOVEL) is a manga', () => {
  assert.equal(normalizeAnilistMedia(anilistAnime({ type: 'MANGA', format: 'NOVEL' })).kind, 'manga');
  assert.equal(normalizeAnilistMedia(anilistAnime({ type: undefined, format: 'ONE_SHOT' })).kind, 'manga');
});

test('anilistDescription strips HTML and spoilers to plain text', () => {
  assert.equal(normalizeAnilistMedia(anilistAnime()).description, 'First line.\n\nSecond & third line.\nEnd.');
  assert.equal(anilistDescription('<p>Para one</p><p>Para <a href="https://example.test/x">two</a></p>'), 'Para one\n\nPara two');
  assert.equal(anilistDescription('Tom &amp; Jerry &quot;quoted&quot; &#39;x&#39; &lt;b&gt;'), 'Tom & Jerry "quoted" \'x\' <b>');
  assert.equal(anilistDescription('~!only a spoiler!~'), null);
  assert.equal(anilistDescription('<br>'), null);
  assert.equal(anilistDescription(null), null);
  assert.equal(anilistDescription(42), null);
  // The entity decoded last cannot be made into a tag.
  assert.equal(anilistDescription('&amp;lt;i&amp;gt;'), '&lt;i&gt;');
});

test('anilistDescription is bounded and stays fast on planted input', () => {
  assert.equal(anilistDescription('x'.repeat(DESCRIPTION_MAX * 5)).length, DESCRIPTION_MAX);
  for (const planted of ['<'.repeat(50000), '~!'.repeat(50000), '<a '.repeat(30000), '<br'.repeat(30000)]) {
    const started = Date.now();
    anilistDescription(planted);
    assert.ok(Date.now() - started < 1000, 'linear in the input');
  }
});

test('coverThumbUrl swaps AniList\'s large cover for the medium one', () => {
  assert.equal(
    coverThumbUrl('https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-abc.jpg'),
    'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1-abc.jpg');
  assert.equal(coverThumbUrl('https://s4.anilist.co/file/x/banner.jpg'), 'https://s4.anilist.co/file/x/banner.jpg');
});

test('hoursForItem: an anime is episodes times length, a manga adds none', () => {
  assert.equal(hoursForItem('anime', { episodes: 12, durationMinutes: 25 }), 5);
  assert.equal(hoursForItem('anime', { episodes: 12 }), 0);
  assert.equal(hoursForItem('anime', { durationMinutes: 24 }), 0);
  assert.equal(hoursForItem('manga', { episodes: 12, durationMinutes: 24 }), 0);
});

test('AniList: an anime and a manga with the same number get different source ids', () => {
  const anime = normalizeAnilistMedia(anilistAnime({ id: 30, type: 'ANIME' }));
  const manga = normalizeAnilistMedia(anilistAnime({ id: 30, type: 'MANGA', format: 'MANGA' }));
  assert.notEqual(anime.sourceId, manga.sourceId);
  assert.equal(anime.externalIds.anilist, '30');
  assert.equal(manga.externalIds.anilist, '30');
});

test('AniList: a cover from another host is not kept', () => {
  const item = normalizeAnilistMedia(anilistAnime({ coverImage: { large: 'https://example.com/x.jpg' } }));
  assert.equal(item.coverUrl, null);
});

// A Hardcover search document, in the shape its API returned on 30 Dec 2026
// (ids as strings, `contributions` with a role each, no length). Made-up values.
const hardcoverDoc = (extra = {}) => ({
  id: '900001', title: 'A Made-up Audiobook', subtitle: 'A Novel', slug: 'a-made-up-audiobook',
  has_audiobook: true, has_ebook: true, release_year: 2021, release_date: '2021-05-04',
  author_names: ['Avery Writer'],
  contributions: [
    { author: { id: 1, name: 'Avery Writer', slug: 'avery-writer' }, contribution: 'Author', primary: true },
    { author: { id: 2, name: 'Tess Translator' }, contribution: 'Translator' },
  ],
  description: 'First line.<br>Second <i>line</i>.',
  genres: ['Science Fiction', 'Space', 'Adventure'],
  image: { url: 'https://assets.hardcover.app/editions/1/cover.jpg', width: 994, height: 1500 },
  isbns: ['1234567890', '9780000000001'],
  users_count: 22307, rating: 4.5, ratings_count: 100, reviews_count: 9,
  ...extra,
});

test('normalizeHardcoverAudiobook maps a book that has an audiobook', () => {
  const item = normalizeHardcoverAudiobook(hardcoverDoc());
  assert.equal(item.kind, 'audiobook');
  assert.equal(item.group, 'books');
  assert.equal(item.source, 'hardcover');
  assert.equal(item.sourceId, '900001');
  assert.equal(item.title, 'A Made-up Audiobook');
  assert.equal(item.year, 2021);
  assert.equal(item.releaseDate, '2021-05-04');
  assert.deepEqual(item.creators, [{ name: 'Avery Writer', role: 'author' }]);
  assert.equal(item.description, 'First line.\nSecond line.');
  assert.deepEqual(item.genres, ['Science fiction', 'Adventure']);
  assert.deepEqual(item.externalIds, { hardcover: '900001', hardcoverSlug: 'a-made-up-audiobook', isbn13: ['9780000000001'] });
  // A search document carries neither; opening the item fills them in.
  assert.deepEqual(item.extension, { narrators: [], lengthMinutes: null });
  assert.equal(item.reach, 22307);
});

test("normalizeHardcoverAudiobook never puts Hardcover's image address in coverUrl", () => {
  const item = normalizeHardcoverAudiobook(hardcoverDoc());
  // Hardcover's images may not be linked: the server copies sourceCoverUrl and removes it.
  assert.equal(item.coverUrl, null);
  assert.equal(item.sourceCoverUrl, 'https://assets.hardcover.app/editions/1/cover.jpg');
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ image: { url: 'http://assets.hardcover.app/x.jpg' } })).sourceCoverUrl, null);
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ image: null })).sourceCoverUrl, null);
});

test("normalizeHardcoverAudiobook carries no other reader's ratings or reviews", () => {
  const item = normalizeHardcoverAudiobook(hardcoverDoc());
  const text = JSON.stringify(item);
  for (const field of ['rating', 'ratings_count', 'reviews_count', 'lists_count', 'moods', 'tags']) {
    assert.equal(text.includes(`"${field}"`), false, field);
  }
});

test('normalizeHardcoverAudiobook keeps only books Hardcover knows an audiobook of', () => {
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ has_audiobook: false })), null);
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ has_audiobook: undefined })), null);
  // A length is as good as the flag.
  const timed = normalizeHardcoverAudiobook(hardcoverDoc({ has_audiobook: false, audio_seconds: 58253 }));
  assert.equal(timed.extension.lengthMinutes, 971);
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ id: 'abc' })), null);
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ id: null })), null);
  assert.equal(normalizeHardcoverAudiobook(hardcoverDoc({ title: ' ' })), null);
  assert.equal(normalizeHardcoverAudiobook(null), null);
});

test('normalizeHardcoverAudiobook tolerates a sparse document', () => {
  const item = normalizeHardcoverAudiobook({ id: 900002, title: 'Sparse', has_audiobook: true, author_names: ['Only Names'] });
  assert.equal(item.sourceId, '900002');
  assert.deepEqual(item.creators, [{ name: 'Only Names', role: 'author' }]);
  assert.equal(item.year, null);
  assert.equal(item.releaseDate, null);
  assert.equal(item.description, null);
  assert.deepEqual(item.genres, []);
  assert.deepEqual(item.externalIds, { hardcover: '900002' });
  assert.equal(item.reach, null);
});

test('normalizeHardcoverAudiobook reads a narrator when the document names one', () => {
  const item = normalizeHardcoverAudiobook(hardcoverDoc({
    contributions: [
      { author: { name: 'Avery Writer' }, contribution: null },
      { author: { name: 'Nora Reader' }, contribution: 'Narrator' },
      { author: { name: 'Nora Reader' }, contribution: 'Narrator' },
    ],
  }));
  assert.deepEqual(item.creators, [{ name: 'Avery Writer', role: 'author' }]);
  assert.deepEqual(item.extension.narrators, ['Nora Reader']);
});

test('hardcoverAudioDetail reads the default audio edition', () => {
  const detail = hardcoverAudioDetail({
    id: 900001, description: 'About it.', audio_seconds: null,
    default_audio_edition: {
      id: 5, asin: 'b000test01', audio_seconds: 58253, edition_format: 'Audible',
      cached_contributors: [
        { author: { name: 'Avery Writer' }, contribution: 'Author' },
        { author: { name: 'Nora Reader' }, contribution: 'Narrator' },
        { author: { name: 'Cy Painter' }, contribution: 'Cover Artist' },
      ],
    },
  });
  assert.deepEqual(detail, { narrators: ['Nora Reader'], lengthMinutes: 971, asin: 'B000TEST01', abridged: null, description: 'About it.' });
});

test('hardcoverAudioDetail says abridged only when the format does, and tolerates no edition', () => {
  const edition = (edition_format) => hardcoverAudioDetail({ default_audio_edition: { edition_format } });
  assert.equal(edition('Audiobook (Unabridged)').abridged, false);
  assert.equal(edition('Abridged CD').abridged, true);
  assert.equal(edition('Audible').abridged, null);
  assert.deepEqual(hardcoverAudioDetail({ audio_seconds: 3600, default_audio_edition: null }),
    { narrators: [], lengthMinutes: 60, asin: null, abridged: null, description: null });
  assert.deepEqual(hardcoverAudioDetail(null), { narrators: [], lengthMinutes: null, asin: null, abridged: null, description: null });
  assert.equal(hardcoverAudioDetail({ default_audio_edition: { asin: 'not an asin' } }).asin, null);
});

test('sameWorkOtherFormat links a book to its audiobook by title and a shared author', () => {
  const by = (...names) => names.map((name) => ({ name, role: 'author' }));
  const book = { kind: 'book', title: 'A Made-up Title', creators: by('J.R.R. Example') };
  const audio = { kind: 'audiobook', title: 'a made-up title!', creators: [...by('J. R. R. Example'), { name: 'Nora Reader', role: 'narrator' }] };
  assert.equal(sameWorkOtherFormat(book, audio), true);
  assert.equal(sameWorkOtherFormat(audio, book), true);
  // A different author, a different title, or a study guide about it: no link.
  assert.equal(sameWorkOtherFormat(book, { ...audio, creators: by('Somebody Else') }), false);
  assert.equal(sameWorkOtherFormat(book, { ...audio, title: 'A Made-up Title 2' }), false);
  assert.equal(sameWorkOtherFormat(book, { kind: 'audiobook', title: 'Summary of A Made-up Title', creators: by('J.R.R. Example') }), false);
  // A narrator who shares the author's name does not count as the author.
  assert.equal(sameWorkOtherFormat(book, { kind: 'audiobook', title: 'A Made-up Title', creators: [{ name: 'J.R.R. Example', role: 'narrator' }] }), false);
  // Never two of the same kind, and nothing without a title or authors.
  assert.equal(sameWorkOtherFormat(book, { ...book }), false);
  assert.equal(sameWorkOtherFormat({ kind: 'book', title: '', creators: by('A') }, { kind: 'audiobook', title: '', creators: by('A') }), false);
  assert.equal(sameWorkOtherFormat({ kind: 'book', title: 'T' }, { kind: 'audiobook', title: 'T' }), false);
  assert.equal(sameWorkOtherFormat(null, audio), false);
});

test('wikidataOtherScreenClaims keeps other versions only when the page is the title Wikidata described', async () => {
  const { wikidataOtherScreenClaims } = await import('../../mediaCatalog.js');
  // Made-up rows; the numbers stand in for ids and are never sent anywhere.
  const v = (value) => ({ value });
  const page = { subject: v('A Test Film'), released: v('2001-05-01T00:00:00Z') };
  const rows = [
    { ...page, title: v('A Test Series'), tv: v('21'), first: v('2020-01-01T00:00:00Z') },
    { ...page, title: v('A Test Film'), movie: v('22'), first: v('1970-01-01T00:00:00Z') },
    // The page itself is never one of its own links.
    { ...page, title: v('A Test Film'), movie: v('11'), first: v('2001-05-01T00:00:00Z') },
  ];
  const body = { id: 11, title: 'A Test Film', release_date: '2001-05-01' };
  assert.deepEqual(wikidataOtherScreenClaims(rows, 'movie', 11, body), [
    { kind: 'tv', tmdbId: 21, title: 'A Test Series', year: 2020 },
    { kind: 'movie', tmdbId: 22, title: 'A Test Film', year: 1970 },
  ]);
  // TMDB's record for this id is another title: the Wikidata entry is not trusted, so nothing is linked.
  assert.deepEqual(wikidataOtherScreenClaims(rows, 'movie', 11, { id: 11, title: 'Something Else', release_date: '2001-05-01' }), []);
  assert.deepEqual(wikidataOtherScreenClaims(rows, 'movie', 11, null), []);
  assert.deepEqual(wikidataOtherScreenClaims(null, 'movie', 11, body), []);
});

test('wikidataWorkNames gathers what Wikidata calls each work, so a wrong Open Library id can be told apart', async () => {
  const { wikidataWorkNames, sameGameName } = await import('../../mediaCatalog.js');
  const v = (value) => ({ value });
  const rows = [
    { olid: v('OL1W'), names: v('A Test Novel|Powieść testowa|Test Novel, The') },
    // The same work on a second row (another adaptation) adds nothing new.
    { olid: v('OL1W'), names: v('A Test Novel') },
    // No name: it cannot be checked, so it has no entry.
    { olid: v('OL2W'), names: v('') },
    { olid: v('not-an-id'), names: v('Ignored') },
  ];
  const names = wikidataWorkNames(rows);
  assert.deepEqual(names, { OL1W: ['A Test Novel', 'Powieść testowa', 'Test Novel, The'] });
  assert.equal(sameGameName(names.OL1W, 'a test novel'), true);
  // Open Library holds a translated book under its original title.
  assert.equal(sameGameName(names.OL1W, 'Powieść Testowa'), true);
  // Open Library's title for the id is the sequel's: not this work.
  assert.equal(sameGameName(names.OL1W, 'A Test Novel Returns'), false);
  assert.equal(sameGameName(names.OL2W, 'Anything'), false);
  assert.deepEqual(wikidataWorkNames([{ olid: v('OL3W'), workNames: v('Another|Other Name') }], 'workNames'), { OL3W: ['Another', 'Other Name'] });
  assert.deepEqual(wikidataWorkNames(null), {});
});

// Made-up AniList media: the ids stand in and are never sent anywhere.
const anilistNode = (id, type, format, title, year, genres = ['Adventure']) => ({
  id, type, format, title: { romaji: title, english: title, native: null }, startDate: { year }, genres,
  coverImage: { large: null }, studios: { nodes: [] }, staff: { edges: [] },
});

test('anilistOtherMedium keeps the same story in the other medium, and nothing merely related', async () => {
  const { anilistOtherMedium } = await import('../../mediaCatalog.js');
  const manga = {
    id: 5, type: 'MANGA', title: { romaji: 'Tesuto', english: 'A Test Manga', native: 'テスト' }, startDate: { year: 2010 },
    relations: { edges: [
      { relationType: 'ADAPTATION', node: anilistNode(12, 'ANIME', 'TV', 'A Test Manga 2nd Season', 2016) },
      { relationType: 'ADAPTATION', node: anilistNode(11, 'ANIME', 'TV', 'A Test Manga', 2014) },
      { relationType: 'ADAPTATION', node: anilistNode(13, 'ANIME', 'MOVIE', 'A Test Manga: The Film', 2018) },
      // A bundled episode, a music video, a spin-off manga, a sequel: not the same story in the other medium.
      { relationType: 'ADAPTATION', node: anilistNode(14, 'ANIME', 'OVA', 'A Test Manga OVA', 2015) },
      { relationType: 'OTHER', node: anilistNode(15, 'ANIME', 'MUSIC', 'A Test Song', 2014) },
      { relationType: 'SIDE_STORY', node: anilistNode(16, 'MANGA', 'MANGA', 'A Test Manga Anthology', 2015) },
      { relationType: 'CHARACTER', node: anilistNode(17, 'ANIME', 'TV', 'Someone Else', 2019) },
      // Never surfaced.
      { relationType: 'ADAPTATION', node: anilistNode(18, 'ANIME', 'TV', 'Not Shown', 2015, ['Hentai']) },
    ] },
  };
  const found = anilistOtherMedium(manga);
  assert.deepEqual({ id: found.id, kind: found.kind, names: found.names, year: found.year }, { id: 5, kind: 'manga', names: ['A Test Manga', 'Tesuto', 'テスト'], year: 2010 });
  assert.deepEqual(found.others.map((item) => [item.kind, item.sourceId, item.year]), [['anime', 'anime:11', 2014], ['anime', 'anime:12', 2016], ['anime', 'anime:13', 2018]]);

  // An anime's manga and light novel; AniList marks the link ADAPTATION or SOURCE.
  const anime = {
    id: 11, type: 'ANIME', title: { romaji: 'Tesuto', english: null, native: null }, startDate: { year: 2014 },
    relations: { edges: [
      { relationType: 'ADAPTATION', node: anilistNode(5, 'MANGA', 'MANGA', 'A Test Manga', 2010) },
      { relationType: 'SOURCE', node: anilistNode(6, 'MANGA', 'NOVEL', 'A Test Novel', 2008) },
      { relationType: 'SEQUEL', node: anilistNode(12, 'ANIME', 'TV', 'A Test Manga 2nd Season', 2016) },
      { relationType: 'SIDE_STORY', node: anilistNode(16, 'MANGA', 'MANGA', 'A Test Manga Anthology', 2015) },
    ] },
  };
  assert.deepEqual(anilistOtherMedium(anime).others.map((item) => [item.kind, item.sourceId]), [['manga', 'manga:6'], ['manga', 'manga:5']]);
  // When a manga carries the anime's own name (a later season's suffix ignored), that is the one it is.
  const season = { ...anime, title: { romaji: 'A Test Manga 2nd Season', english: null, native: null } };
  assert.deepEqual(anilistOtherMedium(season).others.map((item) => item.sourceId), ['manga:5']);
  assert.equal(anilistOtherMedium({ id: 1, type: 'BOOK' }), null);
  assert.equal(anilistOtherMedium(null), null);
  assert.deepEqual(anilistOtherMedium({ id: 2, type: 'ANIME' }).others, []);
});

test('confirmAnimeOnTmdb keeps a TMDB title only when TMDB agrees it is that anime', async () => {
  const { confirmAnimeOnTmdb } = await import('../../mediaCatalog.js');
  const show = { id: 21, name: 'A Test Anime: Long Name', original_name: 'テスト', first_air_date: '2014-04-05', poster_path: '/made-up.jpg', genres: [{ id: 16 }, { id: 10759 }] };
  const claim = { kind: 'tv', tmdbId: 21, names: ['Tesuto', 'テスト'], year: 2014 };
  // The native name is TMDB's original name.
  assert.deepEqual(confirmAnimeOnTmdb(claim, show), { kind: 'tv', tmdbId: 21, title: 'A Test Anime: Long Name', year: 2014, posterPath: '/made-up.jpg' });
  // A later season is the same show: its suffix is ignored and it may start any year after.
  assert.ok(confirmAnimeOnTmdb({ ...claim, names: ['A Test Anime: Long Name 2nd Season'], year: 2019 }, show));
  assert.ok(confirmAnimeOnTmdb({ ...claim, names: ['A Test Anime: Long Name Season 3 Part 2'], year: 2022 }, show));
  // Another name, an anime from before the show began, or a show TMDB does not file under Animation.
  assert.equal(confirmAnimeOnTmdb({ ...claim, names: ['Something Else'] }, show), null);
  assert.equal(confirmAnimeOnTmdb({ ...claim, year: 2010 }, show), null);
  assert.equal(confirmAnimeOnTmdb(claim, { ...show, genres: [{ id: 18 }] }), null);
  // The wrong record, none at all, or an adult one.
  assert.equal(confirmAnimeOnTmdb(claim, { ...show, id: 22 }), null);
  assert.equal(confirmAnimeOnTmdb(claim, null), null);
  assert.equal(confirmAnimeOnTmdb(claim, { ...show, adult: true }), null);
  // A film must be within a year.
  const film = { id: 31, title: 'A Test Film', original_title: 'A Test Film', release_date: '2001-07-20', genres: [{ id: 16 }] };
  assert.ok(confirmAnimeOnTmdb({ kind: 'movie', tmdbId: 31, names: ['A Test Film'], year: 2001 }, film));
  assert.equal(confirmAnimeOnTmdb({ kind: 'movie', tmdbId: 31, names: ['A Test Film'], year: 2005 }, film), null);
});

test('sameAnimeName treats a later season as the same show', async () => {
  const { sameAnimeName } = await import('../../mediaCatalog.js');
  assert.equal(sameAnimeName(['Tesuto no Anime 3rd Season', 'テスト 第3期'], ['A Test Anime', 'Tesuto no Anime']), true);
  assert.equal(sameAnimeName(['A Test Anime: Final Season Part 2'], ['a test anime']), true);
  assert.equal(sameAnimeName(['A Test Anime: The Film'], ['A Test Anime']), false);
  assert.equal(sameAnimeName([], ['A Test Anime']), false);
  assert.equal(sameAnimeName(null, null), false);
});

test('wikidataAnimeScreens and wikidataScreenAnime read the ids Wikidata gives, the entry\'s own first', async () => {
  const { wikidataAnimeScreens, wikidataScreenAnime } = await import('../../mediaCatalog.js');
  const v = (value) => ({ value });
  const rows = [
    // A season: the show's id is on the series it is part of.
    { anilist: v('11'), tv: v('21'), own: v('false') },
    { anilist: v('12'), tv: v('21'), own: v('false') },
    // A film that is also part of a series: its own id comes first.
    { anilist: v('13'), tv: v('21'), own: v('false') },
    { anilist: v('13'), movie: v('31'), own: v('true') },
    { anilist: v('13'), movie: v('31'), own: v('true') },
    { anilist: v('x'), tv: v('40') },
    { anilist: v('14'), tv: v('not-a-number') },
  ];
  assert.deepEqual(wikidataAnimeScreens(rows), {
    11: [{ kind: 'tv', tmdbId: 21 }],
    12: [{ kind: 'tv', tmdbId: 21 }],
    13: [{ kind: 'movie', tmdbId: 31 }, { kind: 'tv', tmdbId: 21 }],
  });
  assert.deepEqual(wikidataAnimeScreens(null), {});
  assert.deepEqual(wikidataScreenAnime([{ anilist: v('12') }, { anilist: v('11') }, { anilist: v('12') }, { anilist: v('no') }, {}]), [11, 12]);
  assert.deepEqual(wikidataScreenAnime(null), []);
});
