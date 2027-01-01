// The links `formats` carries across a book and its audiobook (alsoAs.ts).
// Every answer here is already stored, so nothing asks Wikidata, TMDB or Open
// Library: the test fails if `admit` is called. Rows are made up; the screen
// id is a stand-in that is only ever a stored key, never sent to TMDB.
import { assertEquals } from 'jsr:@std/assert@1';
import { alsoAs, readAlsoAsSubject } from './alsoAs.ts';

const BOOK_ID = '11111111-1111-4111-8111-111111111111';
const AUDIO_ID = '22222222-2222-4222-8222-222222222222';
const LONE_AUDIO_ID = '33333333-3333-4333-8333-333333333333';
const AUTHOR = [{ name: 'Author One', role: 'author' }];
const SCREEN = { kind: 'movie', tmdbId: 11, title: 'A Made Up Story', year: 2001, posterPath: null };
const BOOK_LINK = { kind: 'book', id: BOOK_ID, title: 'A Made Up Story', year: 1990, coverUrl: null, creators: AUTHOR };
const AUDIO_LINK = { kind: 'audiobook', id: AUDIO_ID, title: 'a made up story', year: 2005, coverUrl: null, creators: AUTHOR };

const REMAKE = { kind: 'tv', tmdbId: 21, title: 'A Made Up Story', year: 2020, posterPath: null };

const GAME_ID = '66666666-6666-4666-8666-666666666666';
const GAME_LINK = { kind: 'game', id: GAME_ID, title: 'A Made Up Story: The Game', year: 2003, coverUrl: null, creators: [] };

const now = new Date().toISOString();
const TABLES: Record<string, Record<string, unknown>[]> = {
  media_items: [
    { id: BOOK_ID, kind: 'book', source: 'openlibrary', source_id: 'OL1W', title: 'A Made Up Story', year: 1990, cover_url: null, creators: AUTHOR },
    { id: AUDIO_ID, kind: 'audiobook', source: 'hardcover', source_id: '1', title: 'a made up story', year: 2005, cover_url: null, creators: AUTHOR },
    // Same title, another author: a different work.
    { id: '44444444-4444-4444-8444-444444444444', kind: 'audiobook', source: 'hardcover', source_id: '2', title: 'A Made Up Story', year: 2010, cover_url: null, creators: [{ name: 'Someone Else', role: 'author' }] },
    { id: GAME_ID, kind: 'game', source: 'igdb', source_id: '7', title: 'A Made Up Story: The Game', year: 2003, cover_url: null, creators: [] },
    { id: LONE_AUDIO_ID, kind: 'audiobook', source: 'hardcover', source_id: '3', title: 'Heard Only', year: 2020, cover_url: null, creators: AUTHOR },
  ],
  media_also_as: [
    { subject: 'openlibrary:OL1W', links: [SCREEN, GAME_LINK], fetched_at: now, version: 3 },
    { subject: 'tmdb:movie:11', links: [BOOK_LINK, GAME_LINK], fetched_at: now, version: 3 },
    { subject: 'igdb:7', links: [BOOK_LINK, SCREEN], fetched_at: now, version: 3 },
    // A movie with a later show made from the same book.
    { subject: 'tmdb:movie:13', links: [BOOK_LINK, REMAKE, GAME_LINK], fetched_at: now, version: 3 },
    // Stored before other screen versions were looked for, two days ago.
    { subject: 'tmdb:movie:14', links: [BOOK_LINK, GAME_LINK], fetched_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), version: 2 },
    // Stored before games were looked for.
    { subject: 'tmdb:tv:11', links: [BOOK_LINK], fetched_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), version: 1 },
    // Worked out an hour ago while IGDB could not be asked.
    { subject: 'tmdb:tv:12', links: [BOOK_LINK], fetched_at: new Date(Date.now() - 3_600_000).toISOString(), version: 1 },
  ],
};

/** The few query shapes alsoAs.ts uses, over TABLES. `ilike` here is the exact title, whatever its case. */
function fakeAdmin() {
  return {
    from(table: string) {
      let rows = TABLES[table] ?? [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => { rows = rows.filter((row) => row[column] === value); return query; },
        ilike: (column: string, value: string) => { rows = rows.filter((row) => String(row[column]).toLowerCase() === value.toLowerCase()); return query; },
        limit: (count: number) => Promise.resolve({ data: rows.slice(0, count), error: null }),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      };
      return query;
    },
  };
}
const neverAsk = () => { throw new Error('a stored answer must not spend a request'); };

const ALL = { formats: true, games: true } as const;

Deno.test('formats and kinds are read for a movie or show as well as a catalog item', () => {
  assertEquals(readAlsoAsSubject({ kind: 'movie', tmdbId: 11, formats: true }), { kind: 'movie', tmdbId: 11, formats: true });
  assertEquals(readAlsoAsSubject({ kind: 'movie', tmdbId: 11, formats: true, kinds: ['game'] }), { kind: 'movie', tmdbId: 11, ...ALL });
  assertEquals(readAlsoAsSubject({ kind: 'book', id: BOOK_ID, kinds: ['game', 'opera'] }), { kind: 'book', id: BOOK_ID, games: true });
  // A kind this function does not know, or not a list: no games.
  assertEquals(readAlsoAsSubject({ kind: 'book', id: BOOK_ID, kinds: ['opera'] }), { kind: 'book', id: BOOK_ID });
  assertEquals(readAlsoAsSubject({ kind: 'book', id: BOOK_ID, kinds: 'game' }), { kind: 'book', id: BOOK_ID });
  assertEquals(readAlsoAsSubject({ kind: 'tv', tmdbId: 11 }), { kind: 'tv', tmdbId: 11 });
  assertEquals(readAlsoAsSubject({ kind: 'movie', tmdbId: 0, formats: true }), null);
});

Deno.test('a movie gets its book, then that book\'s audiobook, and no other author\'s', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'movie', tmdbId: 11, formats: true }, neverAsk);
  assertEquals(answer.links, [BOOK_LINK, AUDIO_LINK]);
});

Deno.test('a movie asked without formats (an older app) gets its books only', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'movie', tmdbId: 11 }, neverAsk);
  assertEquals(answer.links, [BOOK_LINK]);
});

Deno.test('an audiobook gets its book, then the movies and shows of that book', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: AUDIO_ID, formats: true }, neverAsk);
  assertEquals(answer.links, [BOOK_LINK, SCREEN]);
  assertEquals(answer.notFound, false);
});

Deno.test('an audiobook with no book in the catalog gets no links, and asks nobody', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: LONE_AUDIO_ID, formats: true }, neverAsk);
  assertEquals(answer, { links: [], failed: [] });
});

Deno.test('a book keeps its audiobook first, then its movies and shows', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: BOOK_ID, formats: true }, neverAsk);
  assertEquals(answer.links, [AUDIO_LINK, SCREEN]);
});

Deno.test('an id the catalog does not hold is not found', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: '55555555-5555-4555-8555-555555555555', formats: true }, neverAsk);
  assertEquals(answer.notFound, true);
});

Deno.test('an app that can draw games gets them: after a movie\'s books, and after a book\'s movies', async () => {
  const movie = await alsoAs(fakeAdmin(), { kind: 'movie', tmdbId: 11, ...ALL }, neverAsk);
  assertEquals(movie.links, [BOOK_LINK, AUDIO_LINK, GAME_LINK]);
  const book = await alsoAs(fakeAdmin(), { kind: 'book', id: BOOK_ID, ...ALL }, neverAsk);
  assertEquals(book.links, [AUDIO_LINK, SCREEN, GAME_LINK]);
  // An audiobook gets what its book has.
  const audio = await alsoAs(fakeAdmin(), { kind: 'book', id: AUDIO_ID, ...ALL }, neverAsk);
  assertEquals(audio.links, [BOOK_LINK, SCREEN, GAME_LINK]);
});

Deno.test('a game gets its book, that book\'s audiobook, and its movies and shows', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: GAME_ID, ...ALL }, neverAsk);
  assertEquals(answer.links, [BOOK_LINK, AUDIO_LINK, SCREEN]);
});

Deno.test('an answer stored before games is worked out again after a day, and the old links stand in when that is refused', async () => {
  let asked = 0;
  const answer = await alsoAs(fakeAdmin(), { kind: 'tv', tmdbId: 11, ...ALL }, () => { asked += 1; return Promise.resolve(false); }, { tmdbKey: 'test-key' });
  assertEquals(asked, 1);
  assertEquals(answer, { links: [BOOK_LINK, AUDIO_LINK], failed: [], rateLimited: true });
});

Deno.test('an answer without its games is kept for a day before it is tried again', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'tv', tmdbId: 12, ...ALL }, neverAsk, { tmdbKey: 'test-key' });
  assertEquals(answer, { links: [BOOK_LINK, AUDIO_LINK], failed: [] });
});

Deno.test('a game that has to be looked up while IGDB is not set up says so, and asks nobody', async () => {
  TABLES.media_items.push({ id: '77777777-7777-4777-8777-777777777777', kind: 'game', source: 'igdb', source_id: '8', title: 'Unseen Game', year: 2020, cover_url: null, creators: [] });
  try {
    const answer = await alsoAs(fakeAdmin(), { kind: 'book', id: '77777777-7777-4777-8777-777777777777', ...ALL }, neverAsk, { tmdbKey: 'test-key', igdb: null });
    assertEquals(answer, { links: [], failed: ['game'] });
  } finally {
    TABLES.media_items.pop();
  }
});

Deno.test('a movie gets its other screen version after its book and audiobook, before its games', async () => {
  const answer = await alsoAs(fakeAdmin(), { kind: 'movie', tmdbId: 13, ...ALL }, neverAsk);
  assertEquals(answer.links, [BOOK_LINK, AUDIO_LINK, REMAKE, GAME_LINK]);
});

Deno.test('an answer stored before other screen versions is worked out again after a day', async () => {
  let asked = 0;
  const answer = await alsoAs(fakeAdmin(), { kind: 'movie', tmdbId: 14, ...ALL }, () => { asked += 1; return Promise.resolve(false); }, { tmdbKey: 'test-key' });
  assertEquals(asked, 1);
  assertEquals(answer, { links: [BOOK_LINK, AUDIO_LINK, GAME_LINK], failed: [], rateLimited: true });
});
