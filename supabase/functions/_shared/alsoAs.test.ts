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

const now = new Date().toISOString();
const TABLES: Record<string, Record<string, unknown>[]> = {
  media_items: [
    { id: BOOK_ID, kind: 'book', source: 'openlibrary', source_id: 'OL1W', title: 'A Made Up Story', year: 1990, cover_url: null, creators: AUTHOR },
    { id: AUDIO_ID, kind: 'audiobook', source: 'hardcover', source_id: '1', title: 'a made up story', year: 2005, cover_url: null, creators: AUTHOR },
    // Same title, another author: a different work.
    { id: '44444444-4444-4444-8444-444444444444', kind: 'audiobook', source: 'hardcover', source_id: '2', title: 'A Made Up Story', year: 2010, cover_url: null, creators: [{ name: 'Someone Else', role: 'author' }] },
    { id: LONE_AUDIO_ID, kind: 'audiobook', source: 'hardcover', source_id: '3', title: 'Heard Only', year: 2020, cover_url: null, creators: AUTHOR },
  ],
  media_also_as: [
    { subject: 'openlibrary:OL1W', links: [SCREEN], fetched_at: now },
    { subject: 'tmdb:movie:11', links: [BOOK_LINK], fetched_at: now },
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

Deno.test('formats is read for a movie or show as well as a book', () => {
  assertEquals(readAlsoAsSubject({ kind: 'movie', tmdbId: 11, formats: true }), { kind: 'movie', tmdbId: 11, formats: true });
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
