import { assertEquals } from 'jsr:@std/assert@1';
import { assertRejects } from 'jsr:@std/assert@1';
import { collectPicks, onceAdmit, PICKS_MAX, type PicksSources, RateLimited, readPicksRequest, withIds } from './catalogPicks.ts';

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

Deno.test('a failed catalog write fails the load instead of answering nothing', async () => {
  const admin = {
    from: () => ({ upsert: () => ({ select: () => Promise.resolve({ data: null, error: { message: 'made-up failure' } }) }) }),
  };
  const book = { kind: 'book', group: 'books', source: 'openlibrary', sourceId: 'OL1W', title: 'Made-up', externalIds: {}, extension: {} };
  await assertRejects(() => withIds(admin, [book]), Error, 'catalog write failed');
  // Nothing to write is not a failure.
  assertEquals(await withIds(admin, []), []);
});
