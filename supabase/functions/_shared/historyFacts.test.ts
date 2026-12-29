// History rows saved without a poster get one from TMDB, and nothing a row
// already has is replaced. Runs against an in-memory stand-in for `history`.
import { assertEquals } from 'jsr:@std/assert@1';
import { fillMissingHistoryFacts } from './historyFacts.ts';
import type { TitleFacts, TitleRef } from './tmdbTitleFacts.ts';

type Row = Record<string, unknown>;

/** Just enough of the Supabase client for historyFacts.ts. */
function fakeDb(history: Row[]) {
  const updates: Row[] = [];
  return {
    history, updates,
    from(table: string) {
      if (table !== 'history') throw new Error(`unexpected table ${table}`);
      const filters: Array<(row: Row) => boolean> = [];
      let patch: Row | null = null;
      const query = {
        select: () => query,
        update(values: Row) { patch = values; return query; },
        eq: (column: string, value: unknown) => { filters.push(row => row[column] === value); return query; },
        is: (column: string, value: unknown) => { filters.push(row => (row[column] ?? null) === value); return query; },
        order: () => query,
        limit: () => query,
        then(resolve: (value: { data: Row[]; count: number; error: null }) => unknown) {
          const rows = history.filter(row => filters.every(test => test(row)));
          if (patch) { updates.push(patch); for (const row of rows) Object.assign(row, patch); }
          return resolve({ data: rows.map(row => ({ ...row })), count: rows.length, error: null });
        },
      };
      return query;
    },
  };
}

const USER = 'user-a';
// Placeholder ids: negative, so they can never be mistaken for real TMDB ids.
const row = (id: number, extra: Row = {}): Row =>
  ({ id, user_id: USER, tmdb_id: -id, media_type: 'movie', poster_path: null, release_date: null, genre_ids: null, rating: null, title: `Title ${id}`, ...extra });
const fact = (extra: Partial<TitleFacts> = {}): TitleFacts =>
  ({ known: true, title: 'TMDB Title', poster_path: '/p.jpg', release_date: '2020-02-02', genre_ids: [18], ...extra });
const answers = (byId: Record<number, TitleFacts>) => (refs: TitleRef[]) =>
  Promise.resolve(new Map(refs.filter(ref => byId[ref.tmdb_id]).map(ref => [`${ref.media_type}:${ref.tmdb_id}`, byId[ref.tmdb_id]] as [string, TitleFacts])));
// deno-lint-ignore no-explicit-any
const run = (db: ReturnType<typeof fakeDb>, lookup: any) => fillMissingHistoryFacts(db as any, USER, { lookup });

Deno.test('a row without a poster gets its poster, release date and genres', async () => {
  const db = fakeDb([row(1)]);
  assertEquals(await run(db, answers({ [-1]: fact() })), 1);
  assertEquals(db.history[0].poster_path, '/p.jpg');
  assertEquals(db.history[0].release_date, '2020-02-02');
  assertEquals(db.history[0].genre_ids, [18]);
  // Only those fields are sent: never the title, the rating or the watch date.
  assertEquals(Object.keys(db.updates[0]).sort(), ['genre_ids', 'poster_path', 'release_date']);
});

Deno.test('a release date or genres already on the row are kept', async () => {
  const db = fakeDb([row(1, { release_date: '1999-01-01', genre_ids: [35] })]);
  await run(db, answers({ [-1]: fact() }));
  assertEquals(db.history[0].release_date, '1999-01-01');
  assertEquals(db.history[0].genre_ids, [35]);
  assertEquals(Object.keys(db.updates[0]), ['poster_path']);
});

Deno.test('rows with a poster, and other accounts, are never touched', async () => {
  const db = fakeDb([row(1, { poster_path: '/mine.jpg' }), row(2, { user_id: 'user-b' })]);
  let asked = 0;
  assertEquals(await run(db, (refs: TitleRef[]) => { asked += refs.length; return answers({ [-1]: fact(), [-2]: fact() })(refs); }), 0);
  assertEquals(asked, 0);
  assertEquals(db.history[0].poster_path, '/mine.jpg');
  assertEquals(db.history[1].poster_path, null);
  assertEquals(db.updates.length, 0);
});

Deno.test('a title TMDB did not answer for, does not have, or has no poster for is left for later', async () => {
  const db = fakeDb([row(1), row(2), row(3), row(4)]);
  const filled = await run(db, answers({
    [-2]: fact({ known: false, poster_path: null, release_date: null, genre_ids: [] }),
    [-3]: fact({ poster_path: null }),
    [-4]: fact(),
  }));
  assertEquals(filled, 1);
  assertEquals(db.history.map(item => item.poster_path), [null, null, null, '/p.jpg']);
  // No poster means no write at all, so the row is still in the queue next time.
  assertEquals(db.history[2].release_date, null);
});

Deno.test('the same title for a film and a series is asked once each and filled separately', async () => {
  const db = fakeDb([row(1), row(1, { id: 9, media_type: 'tv' })]);
  let asked: TitleRef[] = [];
  await run(db, (refs: TitleRef[]) => { asked = refs; return Promise.resolve(new Map([['tv:-1', fact({ poster_path: '/tv.jpg' })]])); });
  assertEquals(asked.length, 2);
  assertEquals(db.history.map(item => item.poster_path), [null, '/tv.jpg']);
});
