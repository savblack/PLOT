import { assertEquals } from 'jsr:@std/assert@1';
import { createTitlePageData } from './titlePageData.ts';
import { createTitleIndexThrottle, type IndexedTitle } from './titlePageIndex.ts';
import { loadTitleEditorSummary, loadTitlePlotContent, type TitleDb } from './titlePlotContent.ts';
import { parseKeepHint, type KeepState } from './titleKeepList.ts';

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

// Real traffic is mostly long-tail titles, each one rendered by an isolate that has just started.
// This is the edge function's side of the sampled-title path: the Cloudflare layer holds the
// keep-list and says what it knows, or says nothing.
function coldIsolateRender(db: TitleDb, hintFor: (type: 'movie' | 'tv', id: number) => 'member' | 'not-member' | null) {
  return async (type: 'movie' | 'tv', id: number): Promise<KeepState> => {
    const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
    const keep = await data.keepStateFor(type, id, hintFor(type, id));
    if (keep === 'member') {
      await data.plotContent(type, id, [18]);
      await data.editorSummary(type, id);
    }
    // deno-lint-ignore no-explicit-any
    await (db as any).rpc('record_title_page_index', { p_rows: [{ media_type: type, tmdb_id: id, title: `T${id}` }] });
    return keep;
  };
}

// 100 titles, 15 of them kept (ids 1-15 are on the 2,500-row keep-list), each on a cold isolate.
const coldMix = Array.from({ length: 100 }, (_, i) => (i < 15 ? i + 1 : 900_000 + i));
const truth = (_type: 'movie' | 'tv', id: number) => (id <= 2500 ? 'member' as const : 'not-member' as const);

Deno.test('measured: cold-isolate renders, keep-list reads with and without the caller keep state', async () => {
  const without = fakeDb();
  const renderWithout = coldIsolateRender(without.db, () => null);
  const withHint = fakeDb();
  const renderWith = coldIsolateRender(withHint.db, truth);
  for (const id of coldMix) {
    assertEquals(await renderWithout('movie', id), id <= 2500 ? 'member' : 'not-member');
    assertEquals(await renderWith('movie', id), id <= 2500 ? 'member' : 'not-member');
  }
  console.log('no keep state ', JSON.stringify(without.calls), 'total', total(without.calls));
  console.log('with keep state', JSON.stringify(withHint.calls), 'total', total(withHint.calls));
  // Without it, every cold isolate pages the whole keep-list (3 pages + the empty page that ends paging).
  assertEquals(without.calls['title_indexable_titles'] >= 4 * coldMix.length, true);
  // With it, a kept title costs two small reads (the one-row check of the claim, and the
  // "similar titles" lookup) and a title that is not kept costs none.
  assertEquals(withHint.calls['title_indexable_titles'], 30);
  assertEquals(total(withHint.calls) <= total(without.calls) * 0.35, true);
});

Deno.test('a cold isolate filters similar titles with one small read, not the whole keep-list', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  const content = await data.plotContent('movie', 1, [18]);
  assertEquals(content.similar.map((row) => row.tmdb_id), [11]);
  assertEquals(calls['title_indexable_titles'], 1);
});

Deno.test('once an isolate holds a keep-list snapshot, similar titles use it', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  await data.keepKeys();
  const reads = calls['title_indexable_titles'];
  await data.plotContent('movie', 1, [18]);
  assertEquals(calls['title_indexable_titles'], reads);
});

Deno.test('a not-member keep state from the caller skips the lookup; no usable hint runs it', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  assertEquals(await data.keepStateFor('movie', 5, 'not-member'), 'not-member');
  assertEquals(calls['title_indexable_titles'], undefined);
  assertEquals(parseKeepHint('member'), 'member');
  assertEquals(parseKeepHint('not-member'), 'not-member');
  for (const bad of [null, '', 'unknown', 'MEMBER', 'true', '1']) assertEquals(parseKeepHint(bad), null);
  // No usable hint: the lookup runs, as before.
  assertEquals(await data.keepStateFor('movie', 5, parseKeepHint('unknown')), 'member');
  assertEquals(calls['title_indexable_titles'] > 0, true);
});

// The keep hint is a public query parameter on a function with no JWT check, so
// anyone can claim any title is kept. These run the same code the two request
// paths in index.ts run: keepStateFor (page render) and keptPlotContent (?plot-content=1).
const contentReads = (calls: Record<string, number>) =>
  (calls['marketing_posts'] ?? 0) + (calls['list_items'] ?? 0) + (calls['get_title_editor_summary'] ?? 0);

Deno.test('a forged member hint for a title that is not kept gets the not-kept answer and starts no content read', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  // ?plot-content=1: null is the 404. Different genres each time, as a caller dodging the cache would send.
  for (let i = 0; i < 20; i++) assertEquals(await data.keptPlotContent('movie', 900_000, [18, 100 + i], 'member'), null);
  // The page render path.
  for (let i = 0; i < 20; i++) assertEquals(await data.keepStateFor('movie', 900_000, 'member'), 'not-member');
  assertEquals(contentReads(calls), 0);
  // One one-row read for the title, then memory. Never the paged full-list read.
  assertEquals(calls, { title_indexable_titles: 1 });
});

Deno.test('forged member hints for many titles cost one small read each, and no content read', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  for (let id = 900_000; id < 900_050; id++) assertEquals(await data.keptPlotContent('movie', id, [18], 'member'), null);
  assertEquals(calls, { title_indexable_titles: 50 });
});

Deno.test('an honest member hint on a cold isolate costs exactly one keep read, once', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  assertEquals(await data.keepStateFor('movie', 5, 'member'), 'member');
  assertEquals(calls, { title_indexable_titles: 1 });
  for (let i = 0; i < 20; i++) assertEquals(await data.keepStateFor('movie', 5, 'member'), 'member');
  assertEquals(calls, { title_indexable_titles: 1 });
  // And the content is served: the one-row check, then the content reads (the
  // second keep-list read is the similar-titles filter, as before).
  const kept = await data.keptPlotContent('movie', 5, [18], 'member');
  assertEquals(kept?.summaryState, 'loaded');
  assertEquals(kept?.content.editorSummary, 'Editor words');
  assertEquals(kept?.content.similar.map((row) => row.tmdb_id), [11]);
  assertEquals(calls, { title_indexable_titles: 2, marketing_posts: 2, list_items: 1, get_title_editor_summary: 1 });
});

Deno.test('with a fresh keep-list snapshot the member hint is ignored and costs no read', async () => {
  const { db, calls } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  await data.keepKeys();
  const reads = calls['title_indexable_titles'];
  assertEquals(await data.keepStateFor('movie', 900_000, 'member'), 'not-member');
  assertEquals(await data.keptPlotContent('movie', 900_000, [18], 'member'), null);
  assertEquals(await data.keepStateFor('movie', 5, 'member'), 'member');
  assertEquals(calls, { title_indexable_titles: reads });
});

Deno.test('a member hint that cannot be checked is unknown, never member, and the database is not hammered', async () => {
  const { db, state, calls } = fakeDb();
  state.down = true;
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  for (let i = 0; i < 20; i++) assertEquals(await data.keepStateFor('movie', 5, 'member'), 'unknown');
  assertEquals(await data.keptPlotContent('movie', 5, [18], 'member'), null);
  // One failed one-row read, then the retry window. No content read at all.
  assertEquals(calls, { title_indexable_titles: 1 });
});

// A failed article or similar-titles read used to look exactly like "none", and
// the Cloudflare layer stored that for a week. keptPlotContent is what ?plot-content=1 answers with.
Deno.test('a complete content answer says loaded, including a genuine "no articles"', async () => {
  const { db } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db) });
  const kept = await data.keptPlotContent('movie', 5, [18], 'member');
  assertEquals(kept?.content.articles, []);
  assertEquals(kept?.contentState, 'loaded');
  assertEquals(kept?.summaryState, 'loaded');
  // The state is a header in index.ts; the body keeps its old shape.
  assertEquals(Object.keys(kept!.content).sort(), ['articles', 'editorSummary', 'similar']);
});

Deno.test('a failed article or similar-titles read says partial, and heals once the read works again', async () => {
  let t = 0;
  const { db, state } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db), now: () => t });
  assertEquals(await data.keepStateFor('movie', 5, 'member'), 'member');
  await data.editorSummary('movie', 5);
  state.down = true;
  const during = await data.keptPlotContent('movie', 5, [18], 'member');
  assertEquals(during?.content.articles, []);
  assertEquals(during?.content.similar, []);
  assertEquals(during?.contentState, 'partial');
  // The summary came from the cache, so only the content state says anything went wrong.
  assertEquals(during?.summaryState, 'loaded');
  assertEquals('partial' in during!.content, false);
  state.down = false;
  t += 31_000;
  const after = await data.keptPlotContent('movie', 5, [18], 'member');
  assertEquals(after?.contentState, 'loaded');
  assertEquals(after?.content.similar.map((row) => row.tmdb_id), [11]);
});

Deno.test('a last good answer served while the database is down is not partial', async () => {
  let t = 0;
  const { db, state } = fakeDb();
  const data = createTitlePageData({ db: () => db, read: pagedRead(db), fallback: legacyKeep(db), now: () => t });
  await data.keepKeys();
  const good = await data.keptPlotContent('movie', 5, [18], 'member');
  state.down = true;
  // Inside the keep-list snapshot's TTL, past nothing else: content is still fresh in memory.
  t += 5 * 60_000;
  const held = await data.keptPlotContent('movie', 5, [18], 'member');
  assertEquals(held?.contentState, 'loaded');
  assertEquals(held?.content, good?.content);
});
