import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { loadTitlePlotContent, loadTitleEditorSummary } from './titlePlotContent.ts';

function client(fail = false) {
  const rows: Record<string, unknown[]> = {
    marketing_posts: [
      { slug: 'werwulf-story', copy: { page_title: 'Inside Werwulf' },
        scheduled_for: '2026-11-01', tmdb_refs: [{ media_type: 'movie', id: 1421903 }] },
      { slug: '14-days-until-spider-man-brand-new-day-2026-07-17',
        copy: { page_title: 'Excluded' }, scheduled_for: '2026-10-01',
        tmdb_refs: [{ media_type: 'movie', id: 1421903 }] },
    ],
    list_items: [
      { media_type: 'movie', tmdb_id: 969681, title: 'Spider-Man: Brand New Day', poster_path: null, genre_ids: [18] },
      { media_type: 'movie', tmdb_id: 1204680, title: 'Coyote vs. Acme', poster_path: null, genre_ids: [18] },
    ],
    title_indexable_titles: [{ media_type: 'movie', tmdb_id: 969681 }],
  };
  return {
    from(table: string) {
      const result = () => Promise.resolve({ data: fail && table !== 'title_indexable_titles' ? null : rows[table],
        error: fail && table !== 'title_indexable_titles' ? { message: 'unavailable' } : null });
      const query: Record<string, unknown> = { then: (resolve: (value: unknown) => void) => result().then(resolve) };
      for (const method of ['select', 'contains', 'in', 'lte', 'order', 'limit', 'overlaps']) {
        query[method] = () => query;
      }
      return query;
    },
  };
}

Deno.test('Plot content links only indexable catalog titles and excludes noindexed articles', async () => {
  const content = await loadTitlePlotContent(client() as never, 'movie', 1421903, [18]);
  assertEquals(content.articles, [{ slug: 'werwulf-story', title: 'Inside Werwulf' }]);
  assertEquals(content.similar.map((row) => row.tmdb_id), [969681]);
});

Deno.test('failed content reads omit the blocks and mark the answer partial', async () => {
  const content = await loadTitlePlotContent(client(true) as never, 'movie', 1421903, [18]);
  assertEquals(content, { articles: [], similar: [], partial: true });
});

Deno.test('a successful read that finds nothing is a complete answer, not a partial one', async () => {
  const db = client();
  const content = await loadTitlePlotContent(db as never, 'movie', 555, [18]);
  // No article names this title. That is "none", read successfully.
  assertEquals(content.articles, []);
  assertEquals('partial' in content, false);
  assertEquals('partial' in await loadTitlePlotContent(db as never, 'movie', 555, []), false);
});

Deno.test('editor summary returns approved text, null for missing or draft, and unknown on failure', async () => {
  const db = (data: string | null, error = false) => ({ rpc: () => Promise.resolve({ data, error: error ? { message: 'unavailable' } : null }) });
  assertEquals(await loadTitleEditorSummary(db('Approved summary') as never, 'movie', 1421903), { summary: 'Approved summary', state: 'loaded' });
  assertEquals(await loadTitleEditorSummary(db(null) as never, 'movie', 1421903), { summary: null, state: 'loaded' });
  assertEquals(await loadTitleEditorSummary(db(null, true) as never, 'movie', 1421903), { summary: null, state: 'unknown' });
});

Deno.test('editor summary calls rpc on the client, the way supabase-js needs', async () => {
  // supabase-js's rpc() reads `this`. A stub that does the same fails if the call is ever detached again.
  const db = {
    rest: { data: 'Approved summary' },
    rpc(this: { rest: { data: string } }) { return Promise.resolve({ data: this.rest.data, error: null }); },
  };
  assertEquals(await loadTitleEditorSummary(db as never, 'movie', 1421903), { summary: 'Approved summary', state: 'loaded' });
});

// The stub above ignores what contains() is given, so it could never catch a bad
// filter. This one uses the real supabase-js client and records the URL it would
// send to the database, so the serialization itself is under test.
Deno.test('article lookups send JSON containment filters, never "[object Object]"', async () => {
  const urls: URL[] = [];
  const db = createClient('https://example.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input: RequestInfo | URL) => {
        urls.push(new URL(input instanceof Request ? input.url : String(input)));
        return Promise.resolve(new Response('[]', { headers: { 'content-type': 'application/json' } }));
      },
    },
  });
  await loadTitlePlotContent(db as never, 'movie', 1421903, []);
  const filters = urls
    .filter((url) => url.pathname === '/rest/v1/marketing_posts')
    .map((url) => url.searchParams.get('tmdb_refs'))
    .sort();
  assertEquals(filters, [
    'cs.[{"media_type":"movie","id":1421903}]',
    'cs.[{"media_type":"movie","tmdb_id":1421903}]',
  ]);
  for (const url of urls) assertEquals(url.href.includes('object'), false, url.href);
  assertStringIncludes(urls[0].search, 'status=in.');
});
