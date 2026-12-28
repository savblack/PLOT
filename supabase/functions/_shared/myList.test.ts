// The watchlist an account sync writes to: add only, each title once per
// source, and never a row TMDB has not answered for. Runs against a small
// in-memory stand-in for the three tables, so the real queries are exercised.
import { assertEquals } from 'jsr:@std/assert@1';
import { addToMyList } from './myList.ts';
import type { TitleFacts, TitleRef } from './tmdbTitleFacts.ts';

type Row = Record<string, unknown>;

/** Just enough of the Supabase client for myList.ts: filters, upsert with ignoreDuplicates, insert. */
function fakeDb(tables: Record<string, Row[]>) {
  const uniques: Record<string, string[]> = {
    lists: ['user_id', 'name'], list_items: ['list_id', 'tmdb_id'], tracking_import_items: ['user_id', 'source_key'],
  };
  const clash = (table: string, row: Row) =>
    tables[table].some(existing => uniques[table].every(column => existing[column] === row[column]));
  return {
    tables,
    from(table: string) {
      tables[table] ??= [];
      const filters: Array<(row: Row) => boolean> = [];
      let inserted: Row[] | null = null;
      let failed: { code: string } | null = null;
      const rows = () => inserted ?? tables[table].filter(row => filters.every(test => test(row)));
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters.push(row => row[column] === value); return query; },
        in: (column: string, values: unknown[]) => { filters.push(row => values.includes(row[column])); return query; },
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        single: () => Promise.resolve(failed ? { data: null, error: failed } : { data: rows()[0] ?? null, error: null }),
        insert(row: Row) {
          if (clash(table, row)) failed = { code: '23505' };
          else { inserted = [{ id: `${table}-${tables[table].length + 1}`, ...row }]; tables[table].push(inserted[0]); }
          return query;
        },
        upsert(incoming: Row[], options: { ignoreDuplicates?: boolean }) {
          if (!options.ignoreDuplicates) throw new Error('myList.ts must never overwrite a row');
          let count = 0;
          for (const row of incoming) if (!clash(table, row)) { tables[table].push({ ...row }); count += 1; }
          return Promise.resolve({ count, error: null });
        },
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: rows(), error: null }),
      };
      return query;
    },
  };
}

const USER = 'user-a';
// Placeholder ids: negative, so they can never be mistaken for real TMDB ids.
const film = { tmdb_id: -1, media_type: 'movie', title: 'First' };
const show = { tmdb_id: -2, media_type: 'tv', title: 'Second' };
const known = (ref: TitleRef): [string, TitleFacts] =>
  [`${ref.media_type}:${ref.tmdb_id}`, { known: true, title: 'TMDB Title', poster_path: '/p.jpg', release_date: '2020-02-02', genre_ids: [18] }];
const answersAll = (refs: TitleRef[]) => Promise.resolve(new Map(refs.map(known)));
// deno-lint-ignore no-explicit-any
const run = (db: ReturnType<typeof fakeDb>, items: typeof film[], options: Record<string, unknown>) => addToMyList(db as any, USER, items, { source: 'trakt', lookup: answersAll, ...options } as any);
const onList = (db: ReturnType<typeof fakeDb>) => db.tables.list_items.map(row => row.tmdb_id);

Deno.test('a list already renamed to Watchlist is the one used, also when an older My List sits beside it', async () => {
  const db = fakeDb({ lists: [{ id: 'stray', user_id: USER, name: 'My List' }, { id: 'renamed', user_id: USER, name: 'Watchlist' }] });
  assertEquals((await run(db, [film], {})).added, 1);
  assertEquals(db.tables.lists.length, 2);
  assertEquals(db.tables.list_items.map(row => row.list_id), ['renamed']);
});

Deno.test('titles go on the list named Watchlist, created private, with what TMDB said', async () => {
  const db = fakeDb({ lists: [], list_items: [], history: [], tracking_import_items: [] });
  assertEquals(await run(db, [film, show], {}), { added: 2, complete: true });
  assertEquals(db.tables.lists.map(row => [row.name, row.is_public, row.user_id]), [['Watchlist', false, USER]]);
  assertEquals(db.tables.list_items[0], {
    list_id: db.tables.lists[0].id, user_id: USER, tmdb_id: -1, media_type: 'movie', title: 'First',
    poster_path: '/p.jpg', release_date: '2020-02-02', genre_ids: [18],
  });
});

Deno.test('a title the person removed in Plot is not put back by the next sync', async () => {
  const db = fakeDb({ lists: [], list_items: [], history: [], tracking_import_items: [] });
  await run(db, [film, show], {});
  db.tables.list_items = db.tables.list_items.filter(row => row.tmdb_id !== -1); // removed in the app
  assertEquals(await run(db, [film, show], {}), { added: 0, complete: true });
  assertEquals(onList(db), [-2]);
  // Another source has its own memory, and an import asked for by hand says "again".
  assertEquals((await run(db, [film], { again: true })).added, 1);
});

Deno.test('a saved title keeps its row, and a watched title is left off', async () => {
  const mine = { list_id: 'lists-0', user_id: USER, tmdb_id: -1, media_type: 'movie', title: 'Mine', poster_path: '/mine.jpg', release_date: '1999-09-09' };
  const db = fakeDb({
    lists: [{ id: 'lists-0', user_id: USER, name: 'My List' }, { id: 'other', user_id: 'user-b', name: 'My List' }],
    list_items: [{ ...mine }],
    history: [{ user_id: USER, tmdb_id: -2, media_type: 'tv' }],
    tracking_import_items: [],
  });
  assertEquals(await run(db, [film, show], {}), { added: 0, complete: true });
  assertEquals(db.tables.list_items, [mine]);
  // Both are settled, so neither is looked at again.
  assertEquals(db.tables.tracking_import_items.map(row => row.source_key), ['sync:trakt:movie:-1', 'sync:trakt:tv:-2']);
  assertEquals(db.tables.tracking_import_items.every(row => row.user_id === USER && row.kind === 'watchlist'), true);
});

Deno.test('a title TMDB was not reached for is not saved, and is tried again', async () => {
  const db = fakeDb({ lists: [], list_items: [], history: [], tracking_import_items: [] });
  const onlyFilm = (refs: TitleRef[]) => Promise.resolve(new Map(refs.filter(ref => ref.tmdb_id === -1).map(known)));
  assertEquals(await run(db, [film, show], { lookup: onlyFilm }), { added: 1, complete: false });
  assertEquals(onList(db), [-1]);
  assertEquals(await run(db, [film, show], {}), { added: 1, complete: true });
  assertEquals(onList(db), [-1, -2]);
});

Deno.test('a title TMDB does not have is dropped for good', async () => {
  const db = fakeDb({ lists: [], list_items: [], history: [], tracking_import_items: [] });
  const gone = (refs: TitleRef[]) => Promise.resolve(new Map(refs.map((ref): [string, TitleFacts] =>
    [`${ref.media_type}:${ref.tmdb_id}`, { known: false, title: null, poster_path: null, release_date: null, genre_ids: [] }])));
  assertEquals(await run(db, [film], { lookup: gone }), { added: 0, complete: true });
  assertEquals(onList(db), []);
  assertEquals(await run(db, [film], {}), { added: 0, complete: true });
});

Deno.test('an anime title is saved under TMDB\'s name, and everything else keeps the name it came with', async () => {
  const db = fakeDb({ lists: [], list_items: [], history: [], tracking_import_items: [] });
  await run(db, [{ ...film, title: 'Romanised Name', anime: true } as typeof film, show], {});
  assertEquals(db.tables.list_items.map(row => row.title), ['TMDB Title', 'Second']);
  // The `anime` mark is not a column.
  assertEquals(db.tables.list_items.every(row => !('anime' in row)), true);
});
