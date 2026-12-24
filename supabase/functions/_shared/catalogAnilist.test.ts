import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { searchAnilist } from './catalogAnilist.ts';

// The suite runs with no permissions; nothing here reaches AniList. fetch is
// replaced with recorded-shape answers, and every title is made up.
Deno.env.get = () => undefined;

const media = (id: number, extra: Record<string, unknown> = {}) => ({
  id, idMal: id + 1000, type: 'ANIME', format: 'TV',
  title: { romaji: `Made-up romaji ${id}`, english: `A made-up anime ${id}`, native: null },
  description: 'First line.<br>Second <i>line</i>.',
  startDate: { year: 2022, month: 10, day: 1 }, season: 'FALL', seasonYear: 2022,
  episodes: 12, duration: 24, isAdult: false, genres: ['Made-up genre'], popularity: 1234,
  coverImage: { large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/x.jpg' },
  studios: { nodes: [{ name: 'Studio One' }] }, staff: { edges: [] },
  ...extra,
});
const answer = (list: unknown[]) => () =>
  new Response(JSON.stringify({ data: { Page: { media: list } } }), { status: 200 });

/** Replace fetch with a script of answers; records each request body. */
async function withFetch(answers: Array<() => Response>, run: () => Promise<unknown>) {
  const real = globalThis.fetch;
  const bodies: Array<{ variables: Record<string, unknown>; query: string }> = [];
  globalThis.fetch = ((_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Promise.resolve().then(answers[Math.min(bodies.length - 1, answers.length - 1)]);
  }) as typeof fetch;
  try {
    return { result: await run(), bodies };
  } finally {
    globalThis.fetch = real;
  }
}

Deno.test('the request asks for no Hentai, one that comes back is dropped, and other adult-flagged series stay', async () => {
  const { result, bodies } = await withFetch(
    [answer([media(1), media(2, { isAdult: true, genres: ['Hentai'] }), media(4, { isAdult: true, genres: ['Comedy', 'Ecchi'] })])],
    () => searchAnilist('anime', 'adult filter fixture'),
  );
  assertEquals((result as Array<{ sourceId: string }>).map((i) => i.sourceId), ['anime:1', 'anime:4']);
  assertEquals(bodies.length, 1);
  assertEquals(bodies[0].query.includes('genre_not_in: ["Hentai"]'), true);
  assertEquals(bodies[0].query.includes('isAdult: false'), false);
  assertEquals(bodies[0].variables.type, 'ANIME');
});

Deno.test('the same search within ten minutes is answered from memory, with no second request', async () => {
  const { bodies } = await withFetch([answer([media(3)])], async () => {
    const first = await searchAnilist('manga', 'Cache Fixture');
    const again = await searchAnilist('manga', '  cache   fixture ');
    // Copies: changing what one caller got does not change the next.
    (first[0] as { title: string }).title = 'changed';
    const third = await searchAnilist('manga', 'cache fixture');
    assertEquals(again[0].title, 'A made-up anime 3');
    assertEquals(third[0].title, 'A made-up anime 3');
  });
  assertEquals(bodies.length, 1);
});

Deno.test('a failed search throws and is not remembered', async () => {
  const failing = () => new Response('', { status: 500 });
  await withFetch([failing, answer([media(4)])], async () => {
    await assertRejects(() => searchAnilist('anime', 'failure fixture'));
    const retry = await searchAnilist('anime', 'failure fixture');
    assertEquals(retry.length, 1);
  });
});

Deno.test('a GraphQL error in the body counts as a failure', async () => {
  const bad = () => new Response(JSON.stringify({ errors: [{ message: 'nope' }] }), { status: 200 });
  await withFetch([bad], () =>
    assertRejects(() => searchAnilist('anime', 'graphql error fixture')));
});
