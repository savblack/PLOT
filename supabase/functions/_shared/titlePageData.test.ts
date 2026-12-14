import { assertEquals } from 'jsr:@std/assert@1';
import { createTitlePageData } from './titlePageData.ts';
import { createTitleIndexThrottle, type IndexedTitle } from './titlePageIndex.ts';
import { loadTitleEditorSummary, loadTitlePlotContent, type TitleDb } from './titlePlotContent.ts';
import type { KeepState } from './titleKeepList.ts';

// A stand-in for the database that counts every round trip by table or rpc.
function fakeDb() {
  const calls: Record<string, number> = {};
  const count = (name: string) => { calls[name] = (calls[name] ?? 0) + 1; };
  const state = { down: false };
  const keep = Array.from({ length: 2500 }, (_, i) => ({ media_type: 'movie', tmdb_id: i + 1, title: `Movie ${i + 1}` }));
  const tables: Record<string, unknown[]> = {
    marketing_posts: [],
    list_items: [
      { media_type: 'movie', tmdb_id: 11, title: 'Kept neighbour', poster_path: null, genre_ids: [18] },
      { media_type: 'movie', tmdb_id: 900000, title: 'Not kept', poster_path: null, genre_ids: [18] },
    ],
    title_indexable_titles: keep,
  };
  const db = {
    from(table: string) {
      const filters: { range?: [number, number]; eq: Record<string, unknown>; single: boolean } = { eq: {}, single: false };
      const run = () => {
        count(table);
        if (state.down) return Promise.resolve({ data: null, error: { message: 'timeout' } });
        let rows = tables[table] as Record<string, unknown>[];
        for (const [k, v] of Object.entries(filters.eq)) rows = rows.filter((row) => row[k] === v);
        if (filters.range) rows = rows.slice(filters.range[0], filters.range[1] + 1);
        return Promise.resolve({ data: filters.single ? (rows[0] ?? null) : rows, error: null });
      };
      const query: Record<string, unknown> = { then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => run().then(resolve, reject) };
      for (const m of ['select', 'contains', 'in', 'lte', 'order', 'limit', 'overlaps']) query[m] = () => query;
      query.eq = (k: string, v: unknown) => { filters.eq[k] = v; return query; };
      query.range = (a: number, b: number) => { filters.range = [a, b]; return query; };
      query.maybeSingle = () => { filters.single = true; return run(); };
      return query;
    },
    rpc(name: string) {
      count(name);
      if (state.down) return Promise.resolve({ data: null, error: { message: 'timeout' } });
      return Promise.resolve({ data: name === 'get_title_editor_summary' ? 'Editor words' : null, error: null });
    },
  };
  return { db: db as unknown as TitleDb, calls, state, keep };
}

const total = (calls: Record<string, number>) => Object.values(calls).reduce((a, b) => a + b, 0);

// The keep-list read as index.ts does it: pages until one comes back empty.
const pagedRead = (db: TitleDb) => async () => {
  const out: { media_type: 'movie' | 'tv'; tmdb_id: number }[] = [];
  for (let from = 0;;) {
    // deno-lint-ignore no-explicit-any
    const { data } = await (db as any).from('title_indexable_titles').select('x').order('a').range(from, from + 999);
    if (!data?.length) break;
    out.push(...data);
    from += data.length;
  }
  return out;
};

// Before this change: one point lookup per render, uncached content reads, a write per render.
const legacyKeep = (db: TitleDb) => async (type: 'movie' | 'tv', id: number): Promise<KeepState> => {
  // deno-lint-ignore no-explicit-any
  const { data, error } = await (db as any).from('title_indexable_titles').select('m').eq('media_type', type).eq('tmdb_id', id).maybeSingle();
  if (error) return 'unknown';
  return data ? 'member' : 'not-member';
};

type Render = (type: 'movie' | 'tv', id: number) => Promise<KeepState>;

function afterRenderer(db: TitleDb, state?: { now: () => number }) {
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db), now: state?.now });
  const throttle = createTitleIndexThrottle({ now: state?.now });
  const render: Render = async (type, id) => {
    const keep = await data.keepState(type, id);
    if (keep === 'member') {
      await data.plotContent(type, id, [18]);
      await data.editorSummary(type, id);
    }
    const fresh = throttle.claim([{ media_type: type, tmdb_id: id, title: `T${id}` } as IndexedTitle]);
    // deno-lint-ignore no-explicit-any
    if (fresh.length) await (db as any).rpc('record_title_page_index', { p_rows: fresh });
    return keep;
  };
  return { render, data };
}

function beforeRenderer(db: TitleDb) {
  const render: Render = async (type, id) => {
    const keep = await legacyKeep(db)(type, id);
    if (keep === 'member') {
      await loadTitlePlotContent(db, type, id, [18]);
      await loadTitleEditorSummary(db, type, id);
    }
    // deno-lint-ignore no-explicit-any
    await (db as any).rpc('record_title_page_index', { p_rows: [{ media_type: type, tmdb_id: id, title: `T${id}` }] });
    return keep;
  };
  return { render };
}

Deno.test('regression: N renders of kept titles cause one keep-list read, not one per render', async () => {
  const { db, calls } = fakeDb();
  const { render } = afterRenderer(db);
  const N = 100;
  for (let i = 0; i < N; i++) assertEquals(await render('movie', (i % 25) + 1), 'member');
  // 2,500 rows, 1,000 per page: 3 pages + the empty one that ends paging, once.
  assertEquals(calls['title_indexable_titles'], 4);
});

Deno.test('measured: database calls for 100 renders over 25 titles, before and after', async () => {
  const before = fakeDb();
  const old = beforeRenderer(before.db);
  const after = fakeDb();
  const fresh = afterRenderer(after.db);
  for (let i = 0; i < 100; i++) {
    await old.render('movie', (i % 25) + 1);
    await fresh.render('movie', (i % 25) + 1);
  }
  console.log('before', JSON.stringify(before.calls), 'total', total(before.calls));
  console.log('after ', JSON.stringify(after.calls), 'total', total(after.calls));
  // Most of what is left is the first read of each of the 25 titles (articles, summary, write).
  assertEquals(total(after.calls) <= total(before.calls) * 0.2, true);
});

Deno.test('measured: database calls for 100 renders of one title (a crawler hitting region variants)', async () => {
  const before = fakeDb();
  const old = beforeRenderer(before.db);
  const after = fakeDb();
  const fresh = afterRenderer(after.db);
  for (let i = 0; i < 100; i++) {
    await old.render('movie', 11);
    await fresh.render('movie', 11);
  }
  console.log('before', JSON.stringify(before.calls), 'total', total(before.calls));
  console.log('after ', JSON.stringify(after.calls), 'total', total(after.calls));
  assertEquals(total(after.calls) <= 10, true);
});

Deno.test('a keep-list change appears within the TTL, not before it ends', async () => {
  let t = 0;
  const { db, keep } = fakeDb();
  const { render } = afterRenderer(db, { now: () => t });
  assertEquals(await render('movie', 3000), 'not-member');
  keep.push({ media_type: 'movie', tmdb_id: 3000, title: 'New kept title' });
  t += 5 * 60_000;
  assertEquals(await render('movie', 3000), 'not-member');
  t += 6 * 60_000;
  assertEquals(await render('movie', 3000), 'member');
});

Deno.test('pages still render from the cache while the database is down', async () => {
  let t = 0;
  const { db, state, calls } = fakeDb();
  const { render } = afterRenderer(db, { now: () => t });
  assertEquals(await render('movie', 11), 'member');
  state.down = true;
  t += 30 * 60_000;
  const before = total(calls);
  assertEquals(await render('movie', 11), 'member');
  // The failed refresh is the only attempt; the stale snapshot answers.
  assertEquals(await render('movie', 11), 'member');
  assertEquals(total(calls) - before <= 12, true);
  // A title that is absent from stale data is 'unknown', so the page is not cached as noindex.
  assertEquals(await render('movie', 900000), 'unknown');
});

Deno.test('with no cache and the database down, behaviour is the old one: unknown, and no hammering', async () => {
  const { db, state, calls } = fakeDb();
  state.down = true;
  const { render } = afterRenderer(db);
  for (let i = 0; i < 20; i++) assertEquals(await render('movie', 11), 'unknown');
  // One failed list read (its first page), then 20 point lookups: the old per-title path.
  assertEquals(calls['title_indexable_titles'], 21);
});

Deno.test('an empty keep-list is never treated as a good snapshot', async () => {
  const { db, keep } = fakeDb();
  keep.length = 0;
  const { render } = afterRenderer(db);
  // The old path: not on the list, and nothing proves the list loaded.
  assertEquals(await render('movie', 11), 'not-member');
});

Deno.test('the editor summary and article reads are cached per title', async () => {
  const { db, calls } = fakeDb();
  const { data } = afterRenderer(db);
  for (let i = 0; i < 30; i++) {
    assertEquals(await data.editorSummary('movie', 11), { summary: 'Editor words', state: 'loaded' });
    await data.plotContent('movie', 11, [18]);
  }
  assertEquals(calls['get_title_editor_summary'], 1);
  assertEquals(calls['marketing_posts'], 2);
  assertEquals(calls['list_items'], 1);
});

Deno.test('a failed editor summary read is unknown, and is not remembered as "no summary"', async () => {
  const { db, state } = fakeDb();
  const { data } = afterRenderer(db);
  state.down = true;
  assertEquals(await data.editorSummary('movie', 11), { summary: null, state: 'unknown' });
  state.down = false;
  // Still inside the retry window, so it stays unknown rather than caching null.
  assertEquals(await data.editorSummary('movie', 11), { summary: null, state: 'unknown' });
});

Deno.test('similar titles are filtered by the snapshot, with no extra keep-list query', async () => {
  const { db, calls } = fakeDb();
  const { data } = afterRenderer(db);
  await data.keepState('movie', 1);
  const reads = calls['title_indexable_titles'];
  const content = await data.plotContent('movie', 1, [18]);
  assertEquals(content.similar.map((row) => row.tmdb_id), [11]);
  assertEquals(calls['title_indexable_titles'], reads);
});

Deno.test('the index write is skipped for a title this isolate just recorded', async () => {
  const { db, calls } = fakeDb();
  const { render } = afterRenderer(db);
  for (let i = 0; i < 10; i++) await render('movie', 11);
  assertEquals(calls['record_title_page_index'], 1);
});
