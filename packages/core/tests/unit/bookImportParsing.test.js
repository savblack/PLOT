import assert from 'node:assert/strict';
import test from 'node:test';

import {
  parseBookExport, cleanIsbn, bookDate, bookRating, bookStatus, plainBookTitle, pickBookMatch,
} from '../../bookImportParsing.js';

// Invented books and placeholder ISBNs throughout: nothing here names a real title.
const GOODREADS = [
  'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies',
  '1,"A Test Book (A Test Series, #1)",Ada Example,"Example, Ada",,"=""0000000000""","=""9780000000002""",4,3.9,Pub,Paperback,300,2020,2019,2024/03/09,2024/01/02,,,read,"Loved it, mostly.",,,1,0',
  '2,Second Test Book,Ben Sample,"Sample, Ben",,"=""""","=""""",0,4.1,Pub,Kindle Edition,200,2021,2021,,2024/02/01,to-read,to-read (#1),to-read,,,Borrow from Cy,0,0',
  '3,Third Test Book,Cy Placeholder,"Placeholder, Cy",,"=""000000006X""","=""""",2,3.0,Pub,Hardcover,150,2018,2018,,2024/02/03,,,currently-reading,,,,0,0',
  '4,Fourth Test Book,Di Nobody,"Nobody, Di",,,,5,3.0,Pub,Hardcover,150,2018,2018,2023/12/31,2023/12/01,,,did-not-finish,,,,0,0',
  '5,Fifth Test Book,Ed Custom,"Custom, Ed",,,,0,3.0,Pub,Hardcover,150,2018,2018,,2023/12/01,,,my-own-shelf,,,,0,0',
].join('\n');

const STORYGRAPH = [
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?',
  'A Test Book,"Ada Example, Flo Second",,9780000000002,paperback,read,2024/01/02,2024/03/09,"2023/01/01-2023/01/05, 2024/03/01-2024/03/09",2,,,,,,,,4.25,Good.,,,,No',
  'Sixth Test Book,Gil Other,,abc123-not-an-isbn,digital,paused,2024/01/02,,,0,,,,,,,,,,,,,No',
  'Seventh Test Book,Hal Third,,,audio,did-not-finish,2024/01/02,2024/02/02,,0,,,,,,,,1.0,,,,,No',
].join('\n');

test('a Goodreads export becomes entries with ISBNs, status, rating, note and dates', () => {
  const { source, entries } = parseBookExport(GOODREADS);
  assert.equal(source, 'goodreads');
  assert.equal(entries.length, 5);
  assert.deepEqual(entries[0], {
    title: 'A Test Book (A Test Series, #1)',
    author: 'Ada Example',
    isbns: ['9780000000002', '0000000000'],
    status: 'finished',
    rating: 4,
    note: 'Loved it, mostly.',
    startedAt: null,
    finishedAt: '2024-03-09',
  });
});

test('Goodreads: blank ISBN cells, a zero rating and a private note', () => {
  const second = parseBookExport(GOODREADS).entries[1];
  assert.deepEqual(second.isbns, []);
  assert.equal(second.rating, null);
  assert.equal(second.status, 'planned');
  assert.equal(second.note, 'Borrow from Cy');
  assert.equal(second.finishedAt, null);
});

test('Goodreads: shelves map to the five states, and a date read only counts when finished', () => {
  const [, , reading, dropped, custom] = parseBookExport(GOODREADS).entries;
  assert.equal(reading.status, 'in_progress');
  assert.deepEqual(reading.isbns, ['000000006X']);
  assert.equal(dropped.status, 'dropped');
  assert.equal(dropped.finishedAt, null);
  assert.equal(custom.status, 'planned'); // an unknown shelf is kept, not left out
});

test('a StoryGraph export: first author, quarter stars, newest read, non-ISBN ids dropped', () => {
  const { source, entries } = parseBookExport(STORYGRAPH);
  assert.equal(source, 'storygraph');
  assert.deepEqual(entries[0], {
    title: 'A Test Book',
    author: 'Ada Example',
    isbns: ['9780000000002'],
    status: 'finished',
    rating: 4.5,
    note: 'Good.',
    startedAt: '2024-03-01',
    finishedAt: '2024-03-09',
  });
  assert.deepEqual(entries[1].isbns, []);
  assert.equal(entries[1].status, 'paused');
  assert.equal(entries[2].status, 'dropped');
  assert.equal(entries[2].rating, 1);
  assert.equal(entries[2].finishedAt, null);
});

test('a byte-order mark, an unrelated CSV and an empty file', () => {
  assert.equal(parseBookExport(String.fromCharCode(0xFEFF) + GOODREADS).source, 'goodreads');
  assert.deepEqual(parseBookExport('Name,Year\nSomething,2020'), { source: null, entries: [] });
  assert.deepEqual(parseBookExport(''), { source: null, entries: [] });
});

test('the small readers', () => {
  assert.equal(cleanIsbn('="9780000000002"'), '9780000000002');
  assert.equal(cleanIsbn('978-0-00-000000-2'), '9780000000002');
  assert.equal(cleanIsbn('000000006x'), '000000006X');
  assert.equal(cleanIsbn('9780000000001'), null); // the check digit does not add up
  assert.equal(cleanIsbn('00000000x'), null);
  assert.equal(cleanIsbn('ab9780000000002'), null); // an id that only contains an ISBN's digits
  assert.equal(cleanIsbn('3f2a-0000000000'), null);
  assert.equal(cleanIsbn(''), null);
  assert.equal(bookDate('2024/3/9'), '2024-03-09');
  assert.equal(bookDate('2024/02/30'), null);
  assert.equal(bookDate('09/03/2024'), null);
  assert.equal(bookRating('0'), null);
  assert.equal(bookRating('3.75'), 4);
  assert.equal(bookRating('0.25'), 0.5);
  assert.equal(bookRating('9'), 5);
  assert.equal(bookStatus('Currently-Reading'), 'in_progress');
  assert.equal(plainBookTitle('A Test Book (A Test Series, #1)'), 'A Test Book');
  assert.equal(plainBookTitle('A (Bracketed) Test'), 'A (Bracketed) Test');
});

test('pickBookMatch needs the same title and, when known, the same surname', () => {
  const results = [
    { id: 'x', kind: 'book', title: 'A Test Book', creators: [{ name: 'Someone Else', role: 'author' }] },
    { id: 'y', kind: 'book', title: 'The Test Book: A Subtitle', creators: [{ name: 'A. Éxample', role: 'author' }] },
    { id: 'z', kind: 'game', title: 'Test Book', creators: [{ name: 'Ada Example', role: 'developer' }] },
  ];
  const entry = { title: 'Test Book (A Test Series, #1)', author: 'Ada Example' };
  assert.equal(pickBookMatch(entry, results), results[1]);
  assert.equal(pickBookMatch({ ...entry, author: 'Nobody Known' }, results), null);
  assert.equal(pickBookMatch({ ...entry, title: 'Another Book' }, results), null);
});

test('pickBookMatch prefers the exact title and refuses to choose between subtitles', () => {
  const by = [{ name: 'Ada Example', role: 'author' }];
  const plain = { id: 'p', kind: 'book', title: 'Test Book', creators: by };
  const graphic = { id: 'g', kind: 'book', title: 'Test Book: The Graphic Edition', creators: by };
  const boxed = { id: 'b', kind: 'book', title: 'Test Book: The Boxed Set', creators: by };
  const entry = { title: 'Test Book', author: 'Ada Example' };
  assert.equal(pickBookMatch(entry, [graphic, plain]), plain);
  assert.equal(pickBookMatch(entry, [graphic]), graphic);
  assert.equal(pickBookMatch(entry, [graphic, boxed]), null);
  assert.equal(pickBookMatch({ ...entry, title: 'Test Book: The Boxed Set' }, [plain, boxed]), boxed);
});

test('StoryGraph: a read still under way keeps its start date', () => {
  const csv = [
    'Title,Authors,ISBN/UID,Read Status,Last Date Read,Dates Read,Star Rating,Review',
    'A Test Book,Ada Example,,currently-reading,,2024/05/01-,,',
    'Second Test Book,Ada Example,,currently-reading,,2024/05/02,,',
  ].join('\n');
  assert.deepEqual(parseBookExport(csv).entries.map((e) => e.startedAt), ['2024-05-01', '2024-05-02']);
});

test('pickBookMatch with no author accepts only a single title match', () => {
  const one = [{ id: 'x', kind: 'book', title: 'Test Book', creators: [] }];
  assert.equal(pickBookMatch({ title: 'Test Book', author: null }, one), one[0]);
  assert.equal(pickBookMatch({ title: 'Test Book', author: null }, [...one, { ...one[0], id: 'y' }]), null);
  assert.equal(pickBookMatch({ title: '', author: null }, one), null);
});
