import { assertEquals } from 'jsr:@std/assert@1';
import { assertRejects } from 'jsr:@std/assert@1';
import { batched, collectPicks, onceAdmit, PICKS_MAX, type PicksSources, RateLimited, readPicksRequest } from './catalogPicks.ts';
import { catalogIds, forgetCatalogIds, picksSources } from './catalogPicks.ts';
import { createLoadingCache } from './ttlCache.ts';

// The suite runs with no permissions; nothing here reaches a provider. Every
// title is made up.
Deno.env.get = () => undefined;

Deno.test('a picks request reads with every part optional, and popular defaults to all three', () => {
  assertEquals(readPicksRequest({}), { games: [], anime: [], authors: [], screen: [], popular: ['book', 'game', 'anime'] });
  assertEquals(readPicksRequest({ popular: [] })?.popular, []);
  assertEquals(readPicksRequest({
    games: ['12', '12', '7'],
    anime: [{ kind: 'manga', id: '30' }],
    authors: ['  A.   Writer ', 'a. writer'],
    screen: [{ kind: 'tv', tmdbId: 1399 }],
    popular: ['game'],
  }), {
    games: ['12', '7'],
    anime: [{ kind: 'manga', id: '30' }],
    authors: ['A. Writer'],
    screen: [{ kind: 'tv', tmdbId: 1399 }],
    popular: ['game'],
  });
});

Deno.test('anything outside the contract is refused whole', () => {
  for (const bad of [
    null, [], 'games', { games: '12' }, { games: ['1; fields *'] }, { games: [12] }, { games: ['0'] }, { games: ['007'] },
    { games: ['1', '2', '3', '4', '5', '6'] },
    { anime: [{ kind: 'movie', id: '1' }] }, { anime: [{ kind: 'anime', id: 'x' }] },
    { authors: ['A'] }, { authors: ['x'.repeat(101)] }, { authors: ['a', 'bb', 'cc', 'dd'] },
    { screen: [{ kind: 'tv', tmdbId: 0 }] }, { screen: [{ kind: 'book', tmdbId: 3 }] }, { screen: [{ kind: 'movie', tmdbId: 1.5 }] },
    { popular: ['manga'] }, { popular: 'book' },
  ]) {
    assertEquals(readPicksRequest(bad), null, JSON.stringify(bad));
  }
});

const item = (id: string, kind = 'book') => ({ id, kind, title: `Made-up ${id}` });

/** Sources that answer from fixed lists, recording what was asked. */
function fakeSources(over: Partial<PicksSources> = {}): PicksSources {
  return {
    similarGames: (ids) => Promise.resolve(new Map(ids.map((id) => [id, [item(`g${id}a`, 'game'), item(`g${id}b`, 'game')]]))),
    animeRecommendations: (ids) => Promise.resolve(new Map(ids.map((id) => [id, [item(`a${id}`, 'anime')]]))),
    authorBooks: (name) => Promise.resolve([item(`by-${name}`)]),
    adaptedBooks: (seed) => Promise.resolve([item(`from-${seed.tmdbId}`)]),
    popular: (kind) => Promise.resolve([item(`pop-${kind}`, kind), item('shared')]),
    ...over,
  };
}

Deno.test('picks come in order, each with its reason and seed, listed once', async () => {
  const request = readPicksRequest({
    games: ['1'], anime: [{ kind: 'anime', id: '9' }], authors: ['Ann Author'], screen: [{ kind: 'movie', tmdbId: 5 }], popular: ['book', 'game'],
  })!;
  const answer = await collectPicks(request, fakeSources());
  assertEquals(answer.failed, []);
  assertEquals(answer.rateLimited, undefined);
  assertEquals(answer.picks.map((p) => [p.item.id, p.from]), [
    ['g1a', 'similar'], ['g1b', 'similar'], ['a9', 'similar'], ['by-Ann Author', 'author'], ['from-5', 'adapted'],
    ['pop-book', 'popular'], ['shared', 'popular'], ['pop-game', 'popular'],
  ]);
  assertEquals(answer.picks[0].seed, { kind: 'game', id: '1' });
  assertEquals(answer.picks[2].seed, { kind: 'anime', id: '9' });
  assertEquals(answer.picks[3].seed, { kind: 'author', name: 'Ann Author' });
  assertEquals(answer.picks[4].seed, { kind: 'movie', tmdbId: 5 });
  assertEquals(answer.picks[5].seed, null);
});

Deno.test('an item without a catalog id is never a pick', async () => {
  const answer = await collectPicks(readPicksRequest({ popular: ['book'] })!, fakeSources({
    popular: () => Promise.resolve([{ id: null, kind: 'book', title: 'Unsaved' }, item('kept')]),
  }));
  assertEquals(answer.picks.map((p) => p.item.id), ['kept']);
});

Deno.test('a source that fails is named and the others still answer', async () => {
  const answer = await collectPicks(readPicksRequest({ games: ['1'], popular: ['anime', 'book'] })!, fakeSources({
    similarGames: () => Promise.reject(new Error('igdb not configured')),
    popular: (kind) => (kind === 'anime' ? Promise.reject(new Error('anilist 500')) : Promise.resolve([item('b')])),
  }));
  assertEquals(answer.failed.sort(), ['anime', 'game']);
  assertEquals(answer.picks.map((p) => p.item.id), ['b']);
});

Deno.test('over the allowance, the whole answer is refused', async () => {
  const answer = await collectPicks(readPicksRequest({ popular: ['book', 'game'] })!, fakeSources({
    popular: (kind) => (kind === 'game' ? Promise.reject(new RateLimited()) : Promise.resolve([item('b')])),
  }));
  assertEquals(answer, { picks: [], failed: [], rateLimited: true });
});

Deno.test('an answer never carries more than the cap', async () => {
  const many = Array.from({ length: 200 }, (_, i) => item(`p${i}`));
  const answer = await collectPicks(readPicksRequest({ authors: ['Ann Author'], popular: [] })!, fakeSources({ authorBooks: () => Promise.resolve(many) }));
  // One author gives six at most.
  assertEquals(answer.picks.length, 6);
  const wide = await collectPicks(readPicksRequest({ popular: ['book'] })!, fakeSources({ popular: () => Promise.resolve(many) }));
  assertEquals(wide.picks.length <= PICKS_MAX, true);
});

Deno.test('the allowance is counted once, however many sources ask', async () => {
  let counted = 0;
  const need = onceAdmit(() => { counted += 1; return Promise.resolve(true); });
  await Promise.all([need(), need(), need()]);
  await need();
  assertEquals(counted, 1);

  let refused = 0;
  const no = onceAdmit(() => { refused += 1; return Promise.resolve(false); });
  for (let i = 0; i < 3; i += 1) {
    let threw = false;
    try { await no(); } catch (error) { threw = error instanceof RateLimited; }
    assertEquals(threw, true);
  }
  assertEquals(refused, 1);
});

/** A stand-in for the service client: records every call; reads answer `held`, writes echo ids. */
function fakeAdmin({ held = [] as any[], readError = null as any, writeError = null as any } = {}) {
  const calls: string[] = [];
  let next = 0;
  const admin = {
    from: (table: string) => ({
      select: () => {
        const filters: Record<string, string[]> = {};
        const query: any = {
          in: (column: string, values: string[]) => { filters[column] = values; return query; },
          then: (resolve: any) => {
            calls.push(`read ${table}`);
            const rows = held.filter((r) => (filters.source ?? []).includes(r.source) && (filters.source_id ?? []).includes(r.source_id));
            return Promise.resolve(readError ? { data: null, error: readError } : { data: rows, error: null }).then(resolve);
          },
        };
        return query;
      },
      upsert: (rows: any[]) => {
        calls.push(`write ${table} ${Array.isArray(rows) ? rows.length : 1}`);
        const answer = writeError ? { data: null, error: writeError }
          : { data: (Array.isArray(rows) ? rows : [rows]).map((r) => ({ id: `new-${(next += 1)}`, source: r.source, source_id: r.source_id })), error: null };
        return { select: () => Promise.resolve(answer), then: (resolve: any) => Promise.resolve({ error: writeError }).then(resolve) };
      },
    }),
  };
  return { admin, calls };
}
const made = (source: string, sourceId: string, kind = 'book') => ({
  kind, group: kind === 'game' ? 'games' : 'books', source, sourceId, title: `Made-up ${sourceId}`, description: null, externalIds: {}, extension: {},
});

Deno.test('catalog ids: rows the catalog holds are read, not written, and a warm call costs nothing', async () => {
  forgetCatalogIds();
  const { admin, calls } = fakeAdmin({ held: [{ id: 'held-1', source: 'openlibrary', source_id: 'OL1W' }] });
  const first = await catalogIds(admin, [made('openlibrary', 'OL1W'), made('openlibrary', 'OL2W'), made('igdb', '7', 'game')]);
  assertEquals(first.map((i) => i.id), ['held-1', 'new-1', 'new-2']);
  // One read, then one write of the two rows it did not hold (plus their details rows).
  assertEquals(calls, ['read media_items', 'write media_items 2', 'write media_book 1', 'write media_game 1']);
  calls.length = 0;
  const again = await catalogIds(admin, [made('openlibrary', 'OL1W'), made('igdb', '7', 'game')]);
  assertEquals(again.map((i) => i.id), ['held-1', 'new-2']);
  assertEquals(calls, []);
});

Deno.test('catalog ids: a failed read writes nothing, and a failed write leaves the item without an id', async () => {
  forgetCatalogIds();
  const reading = fakeAdmin({ readError: { message: 'made-up' } });
  await assertRejects(() => catalogIds(reading.admin, [made('openlibrary', 'OL3W')]), Error, 'catalog read failed');
  assertEquals(reading.calls, ['read media_items']);
  const writing = fakeAdmin({ writeError: { message: 'made-up' } });
  const out = await catalogIds(writing.admin, [made('openlibrary', 'OL4W')]);
  assertEquals(out[0].id, null);
  // Nothing to do is no call at all.
  const idle = fakeAdmin();
  assertEquals(await catalogIds(idle.admin, []), []);
  assertEquals(idle.calls, []);
});

Deno.test('picks get their catalog ids in one go, and a kind left with none is failed', async () => {
  const asked: number[] = [];
  const sources = fakeSources({
    authorBooks: () => Promise.resolve([made('openlibrary', 'OL5W'), made('openlibrary', 'OL6W')]),
    popular: (kind) => Promise.resolve(kind === 'game' ? [made('igdb', '9', 'game')] : []),
    identify: (items) => {
      asked.push(items.length);
      return Promise.resolve(items.map((one) => ({ ...one, id: one.kind === 'game' ? null : `id-${one.sourceId}` })));
    },
  });
  const answer = await collectPicks({ games: [], anime: [], authors: ['A. Writer'], screen: [], popular: ['game'] }, sources);
  assertEquals(asked, [3]);
  assertEquals(answer.picks.map((p) => p.item.id), ['id-OL5W', 'id-OL6W']);
  assertEquals(answer.failed, ['game']);
});

Deno.test('two calls for the same new seed at once ask the provider once', async () => {
  const store = createLoadingCache<any[]>({ name: 't', ttlMs: 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: 1_000, maxEntries: 10 });
  const asked: string[][] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const load = async (missing: string[]) => {
    asked.push(missing);
    await gate;
    return new Map(missing.map((id) => [id, [{ id: `item-${id}` }]]));
  };
  const first = batched(store as any, ['1', '2'], load as any);
  const second = batched(store as any, ['2', '3'], load as any);
  release();
  const [a, b] = await Promise.all([first, second]);
  assertEquals(asked, [['1', '2'], ['3']]);
  assertEquals(a.get('2'), [{ id: 'item-2' }]);
  assertEquals(b.get('2'), [{ id: 'item-2' }]);
  assertEquals(b.get('3'), [{ id: 'item-3' }]);
  // Settled, nothing is in flight: a later call is answered from memory.
  await batched(store as any, ['1', '2', '3'], load as any);
  assertEquals(asked.length, 2);
});

Deno.test('a failed shared load fails both callers, and the next call asks again', async () => {
  const store = createLoadingCache<any[]>({ name: 't2', ttlMs: 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: 1_000, maxEntries: 10 });
  let calls = 0;
  const failing = () => { calls += 1; return Promise.reject(new Error('down')); };
  await assertRejects(() => Promise.all([batched(store as any, ['9'], failing as any), batched(store as any, ['9'], failing as any)]));
  assertEquals(calls, 1);
  await assertRejects(() => batched(store as any, ['9'], failing as any));
  assertEquals(calls, 2);
});

Deno.test('one call over its allowance does not refuse another call waiting on the same seed', async () => {
  const store = createLoadingCache<any[]>({ name: 't3', ttlMs: 60_000, maxStaleMs: 0, retryAfterMs: 0, loadTimeoutMs: 1_000, maxEntries: 10 });
  const refused = () => Promise.reject(new RateLimited());
  const first = batched(store as any, ['5'], refused as any);
  const second = batched(store as any, ['5'], refused as any);
  await assertRejects(() => first, RateLimited);
  const error = await second.then(() => null, (e) => e);
  assertEquals(error instanceof RateLimited, false);
  assertEquals(error?.message, 'picks load failed');
});

// Rows shaped like IGDB's answers (`similar_games` ids, then games with `themes`); 42 is Erotic.
Deno.test('a game IGDB tags Erotic is never a similar or popular pick', async () => {
  const queries: string[] = [];
  const igdb = {
    fields: 'fields name',
    gamesOnly: 'version_parent = null',
    normalize: (g: any) => ({ kind: 'game', group: 'games', source: 'igdb', sourceId: String(g.id), title: g.name, externalIds: {}, extension: {} }),
    ask: (query: string) => {
      queries.push(query);
      if (query.startsWith('fields similar_games')) return Promise.resolve([{ id: 900001, similar_games: [900002, 900003] }]);
      return Promise.resolve([
        { id: 900002, name: 'Made-up Quest', themes: [1, 17] },
        { id: 900003, name: 'Made-up Erotic Game', themes: [42] },
      ]);
    },
  };
  const { admin } = fakeAdmin();
  const sources = picksSources(admin, () => Promise.resolve(true), igdb);
  const similar = await sources.similarGames(['900001']);
  assertEquals((similar.get('900001') ?? []).map((g) => g.title), ['Made-up Quest']);
  const popular = await sources.popular('game');
  assertEquals(popular.map((g) => g.title), ['Made-up Quest']);
  assertEquals(queries.at(-1)?.includes('themes != (42)'), true);
});
