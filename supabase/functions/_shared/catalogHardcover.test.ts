import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import {
  fetchAudiobookDetail, hardcoverConfigured, hardcoverImageUrl, hardcoverPaused, hostCovers, rateLimitWaitMs, searchAudiobooks,
} from './catalogHardcover.ts';

// The suite runs with no permissions; nothing here reaches Hardcover. fetch is
// replaced with answers in the shape its API returned on 30 Dec 2026, and
// every title, id and name is made up.
let secret: string | undefined = 'Bearer made-up-token';
Deno.env.get = (name: string) => (name === 'HARDCOVER_API_TOKEN' ? secret : undefined);

const doc = (id: number, extra: Record<string, unknown> = {}) => ({
  id: String(id), title: `A made-up audiobook ${id}`, slug: `made-up-${id}`, has_audiobook: true,
  release_year: 2021, release_date: '2021-05-04', author_names: ['Avery Writer'],
  contributions: [{ author: { id: 1, name: 'Avery Writer' }, contribution: 'Author' }],
  genres: ['Science Fiction'], users_count: 100 + id,
  image: { url: `https://assets.hardcover.app/editions/${id}/cover.jpg` },
  ...extra,
});
const searchAnswer = (docs: unknown[]) => () =>
  new Response(JSON.stringify({ data: { search: { results: { found: docs.length, hits: docs.map((document) => ({ document })) } } } }), { status: 200 });

type Call = { url: string; headers: Record<string, string>; body: { query: string; variables: Record<string, unknown> } | null };

/** Replace fetch with a script of answers; records each request. */
async function withFetch<T>(answers: Array<() => Response>, run: () => Promise<T>) {
  const real = globalThis.fetch;
  const calls: Call[] = [];
  globalThis.fetch = ((url: unknown, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    });
    return Promise.resolve().then(answers[Math.min(calls.length - 1, answers.length - 1)]);
  }) as typeof fetch;
  try {
    return { result: await run(), calls };
  } finally {
    globalThis.fetch = real;
  }
}

Deno.test('a search keeps only books with an audiobook, drops study aids, and asks for no reviews, ratings or lists', async () => {
  const { result, calls } = await withFetch(
    [searchAnswer([
      doc(1),
      doc(2, { has_audiobook: false }),
      doc(3, { title: 'Summary and Analysis of A made-up audiobook 1', author_names: ['Good Reads Publishing'] }),
      doc(4),
    ])],
    () => searchAudiobooks('filter fixture'),
  );
  assertEquals(result.map((i) => [i.kind, i.source, i.sourceId]), [['audiobook', 'hardcover', '1'], ['audiobook', 'hardcover', '4']]);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://api.hardcover.app/v1/graphql');
  // The token goes out once, with one "Bearer", whatever form the secret was pasted in.
  assertEquals(calls[0].headers.authorization, 'Bearer made-up-token');
  assertEquals(calls[0].body?.variables, { q: 'filter fixture', per: 25 });
  for (const word of ['review', 'rating', 'list', 'user_book', 'me {']) {
    assertEquals(calls[0].body?.query.includes(word), false, word);
  }
  // Hardcover's image address is carried for the copy and is not the cover.
  assertEquals(result[0].coverUrl, null);
  assertEquals(result[0].sourceCoverUrl, 'https://assets.hardcover.app/editions/1/cover.jpg');
});

Deno.test('at most ten audiobooks come back', async () => {
  const { result } = await withFetch(
    [searchAnswer(Array.from({ length: 14 }, (_, i) => doc(100 + i)))],
    () => searchAudiobooks('limit fixture'),
  );
  assertEquals(result.length, 10);
});

Deno.test('a search under three characters is not sent', async () => {
  const { result, calls } = await withFetch([searchAnswer([doc(20)])], () => searchAudiobooks(' it '));
  assertEquals(result, []);
  assertEquals(calls.length, 0);
});

Deno.test('the same search within the hour is answered from memory, with no second request', async () => {
  const { calls } = await withFetch([searchAnswer([doc(5)])], async () => {
    const first = await searchAudiobooks('Cache Fixture');
    const again = await searchAudiobooks('  cache   fixture ');
    // Copies: changing what one caller got does not change the next.
    first[0].title = 'changed';
    const third = await searchAudiobooks('cache fixture');
    assertEquals(again[0].title, 'A made-up audiobook 5');
    assertEquals(third[0].title, 'A made-up audiobook 5');
  });
  assertEquals(calls.length, 1);
});

Deno.test('a failed search (an expired token, Hardcover down) throws and is not remembered', async () => {
  const expired = () => new Response(JSON.stringify({ error: 'invalid_token' }), { status: 401 });
  await withFetch([expired, searchAnswer([doc(6)])], async () => {
    await assertRejects(() => searchAudiobooks('failure fixture'), Error, 'hardcover 401');
    assertEquals((await searchAudiobooks('failure fixture')).length, 1);
  });
  assertEquals(hardcoverPaused(), false);
});

Deno.test("the wait is read from Hardcover's RateLimit header, with a floor and a ceiling", () => {
  // Only a window with nothing remaining counts; the longest such wait wins.
  assertEquals(rateLimitWaitMs('"Free";r=0;t=12, "daily";r=4231;t=51234'), 12_000);
  assertEquals(rateLimitWaitMs('"Free";r=0;t=12, "daily";r=0;t=300'), 300_000);
  // A day-long wait is capped at fifteen minutes.
  assertEquals(rateLimitWaitMs('"daily";r=0;t=51234'), 15 * 60_000);
  // Nothing readable: one minute.
  for (const header of [null, '', 'nonsense', '"Free";r=8;t=0']) assertEquals(rateLimitWaitMs(header), 60_000, String(header));
});

Deno.test('a GraphQL error in the body counts as a failure', async () => {
  const bad = () => new Response(JSON.stringify({ errors: [{ message: 'nope' }] }), { status: 200 });
  await withFetch([bad], () => assertRejects(() => searchAudiobooks('graphql error fixture')));
});

Deno.test('without the secret nothing is requested', async () => {
  secret = undefined;
  try {
    assertEquals(hardcoverConfigured(), false);
    const { calls } = await withFetch([searchAnswer([doc(7)])], async () => {
      await assertRejects(() => searchAudiobooks('no secret fixture'), Error, 'not configured');
      await assertRejects(() => fetchAudiobookDetail('7'), Error, 'not configured');
    });
    assertEquals(calls.length, 0);
  } finally {
    secret = 'Bearer made-up-token';
  }
  assertEquals(hardcoverConfigured(), true);
});

Deno.test("opening an audiobook reads its default audio edition; an id that is not Hardcover's is never sent", async () => {
  const book = {
    id: 8, description: 'About it.', audio_seconds: null,
    default_audio_edition: {
      id: 80, asin: 'B000TEST01', audio_seconds: 58253, edition_format: 'Audible',
      cached_contributors: [
        { author: { name: 'Avery Writer' }, contribution: 'Author' },
        { author: { name: 'Nora Reader' }, contribution: 'Narrator' },
      ],
    },
  };
  const { result, calls } = await withFetch(
    [() => new Response(JSON.stringify({ data: { books_by_pk: book } }), { status: 200 })],
    () => fetchAudiobookDetail('8'),
  );
  assertEquals(result, { narrators: ['Nora Reader'], lengthMinutes: 971, asin: 'B000TEST01', abridged: null, description: 'About it.' });
  assertEquals(calls[0].body?.variables, { id: 8 });

  const gone = await withFetch(
    [() => new Response(JSON.stringify({ data: { books_by_pk: null } }), { status: 200 })],
    () => fetchAudiobookDetail('9'),
  );
  assertEquals(gone.result, null);

  const unsent = await withFetch([searchAnswer([])], () => assertRejects(() => fetchAudiobookDetail('8; drop')));
  assertEquals(unsent.calls.length, 0);
});

Deno.test("only Hardcover's own https image hosts are fetched", () => {
  assertEquals(hardcoverImageUrl('https://assets.hardcover.app/editions/1/cover.jpg')?.hostname, 'assets.hardcover.app');
  assertEquals(hardcoverImageUrl('https://hardcover.app/x.png')?.hostname, 'hardcover.app');
  for (const bad of [
    'http://assets.hardcover.app/x.jpg', 'https://assets.hardcover.app.example.com/x.jpg', 'https://nothardcover.app/x.jpg',
    'https://169.254.169.254/latest', 'https://localhost/x.jpg', 'file:///etc/passwd', 'not a url', null, 42,
  ]) {
    assertEquals(hardcoverImageUrl(bad), null, String(bad));
  }
});

/** A stand-in for the service-role client: what the catalog already stores, and what gets uploaded. */
function fakeAdmin(storedCovers: Record<string, string | null> = {}, uploadError: string | null = null) {
  const uploads: Array<{ bucket: string; path: string; bytes: number; options: Record<string, unknown> }> = [];
  const admin = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          in: (_column: string, ids: string[]) => Promise.resolve({
            data: table === 'media_items'
              ? ids.filter((id) => id in storedCovers).map((id) => ({ source_id: id, cover_url: storedCovers[id] }))
              : [],
            error: null,
          }),
        }),
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        upload: (path: string, bytes: Uint8Array, options: Record<string, unknown>) => {
          uploads.push({ bucket, path, bytes: bytes.byteLength, options });
          return Promise.resolve({ error: uploadError ? { message: uploadError } : null });
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://plot.example/storage/v1/object/public/${bucket}/${path}` } }),
      }),
    },
  };
  return { admin, uploads };
}
const image = (type = 'image/jpeg', size = 2048) => () =>
  new Response(new Uint8Array(size), { status: 200, headers: { 'content-type': type } });
const hardcoverItem = (id: string, cover: string | null = `https://assets.hardcover.app/editions/${id}/cover.jpg`) =>
  ({ kind: 'audiobook', source: 'hardcover', sourceId: id, title: `Item ${id}`, coverUrl: null, sourceCoverUrl: cover });

Deno.test("a new cover is copied into Plot's bucket, and Hardcover's address never leaves", async () => {
  const { admin, uploads } = fakeAdmin();
  const other = { kind: 'book', source: 'openlibrary', sourceId: 'OL1W', coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg' };
  const { result, calls } = await withFetch([image('image/jpeg; charset=binary')], () => hostCovers(admin, [hardcoverItem('11'), other], 'test'));
  assertEquals(calls.map((c) => c.url), ['https://assets.hardcover.app/editions/11/cover.jpg']);
  assertEquals(uploads, [{
    bucket: 'catalog-covers', path: 'hardcover/11.jpg', bytes: 2048,
    options: { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' },
  }]);
  assertEquals(result[0].coverUrl, 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/11.jpg');
  assertEquals('sourceCoverUrl' in result[0], false);
  assertEquals(JSON.stringify(result).includes('assets.hardcover.app'), false);
  // Another source's item is passed through as it was.
  assertEquals(result[1], other);
});

Deno.test('a cover the catalog already holds is reused with no download', async () => {
  const mine = 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/12.jpg';
  const { admin, uploads } = fakeAdmin({ '12': mine });
  const { result, calls } = await withFetch([image()], () => hostCovers(admin, [hardcoverItem('12')], 'test'));
  assertEquals(calls.length, 0);
  assertEquals(uploads.length, 0);
  assertEquals(result[0].coverUrl, mine);
});

Deno.test("a stored address that is Hardcover's own does not count as held: it is copied", async () => {
  const { admin, uploads } = fakeAdmin({ '13': 'https://assets.hardcover.app/editions/13/cover.jpg' });
  const { result } = await withFetch([image('image/png')], () => hostCovers(admin, [hardcoverItem('13')], 'test'));
  assertEquals(uploads.map((u) => u.path), ['hardcover/13.png']);
  assertEquals(result[0].coverUrl?.endsWith('/catalog-covers/hardcover/13.png'), true);
});

Deno.test('a cover that cannot be copied leaves the item with none, and never throws', async () => {
  const cases: Array<[string, () => Response, string | null]> = [
    ['not an image', image('text/html'), null],
    ['an SVG', image('image/svg+xml'), null],
    ['too large', image('image/jpeg', 4 * 1024 * 1024 + 1), null],
    ['empty', image('image/jpeg', 0), null],
    ['gone', () => new Response('', { status: 404 }), null],
    ['upload refused', image(), 'bucket missing'],
  ];
  for (const [name, answer, uploadError] of cases) {
    const { admin, uploads } = fakeAdmin({}, uploadError);
    const { result } = await withFetch([answer], () => hostCovers(admin, [hardcoverItem('14')], 'test'));
    assertEquals(result[0].coverUrl, null, name);
    assertEquals('sourceCoverUrl' in result[0], false, name);
    if (!uploadError) assertEquals(uploads.length, 0, name);
  }
  // An address that is not Hardcover's is not fetched at all (it is reported,
  // by host only, which is the one request made).
  const { admin } = fakeAdmin();
  const { result, calls } = await withFetch([image()], () =>
    hostCovers(admin, [hardcoverItem('15', 'https://example.com/cover.jpg?token=x'), hardcoverItem('16', null)], 'test'));
  assertEquals(calls.length, 1);
  assertEquals(new URL(calls[0].url).hostname === 'example.com', false);
  assertEquals(JSON.stringify(calls[0].body).includes('token=x'), false);
  assertEquals(result.map((i) => i.coverUrl), [null, null]);
});

Deno.test('covers are copied two at a time, and a search does not wait past its budget for them', async () => {
  // Storage that never answers, as production's did on 31 Dec 2026.
  let running = 0;
  let most = 0;
  const release: Array<() => void> = [];
  const { admin } = fakeAdmin();
  admin.storage.from = (bucket: string) => ({
    upload: () => {
      running++;
      most = Math.max(most, running);
      return new Promise<{ error: null }>((resolve) => release.push(() => { running--; resolve({ error: null }); }));
    },
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://plot.example/storage/v1/object/public/${bucket}/${path}` } }),
  });
  const items = ['21', '22', '23', '24', '25', '26'].map((id) => hardcoverItem(id));
  const started = Date.now();
  const { result, calls } = await withFetch([image()], () => hostCovers(admin, items, 'test', 50));
  assertEquals(Date.now() - started < 1000, true);
  assertEquals(most, 2);
  assertEquals(calls.length, 2);
  assertEquals(result.map((i) => i.coverUrl), [null, null, null, null, null, null]);
  assertEquals(result.some((i) => 'sourceCoverUrl' in i), false);

  // While those two copies still hold the slots, another search starts none.
  const second = await withFetch([image()], () => hostCovers(admin, [hardcoverItem('27')], 'test', 50));
  assertEquals(second.calls.length, 0);
  assertEquals(second.result[0].coverUrl, null);

  // Once they finish, the slots are free again and a cover is copied.
  for (const done of release.splice(0)) done();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { admin: fresh } = fakeAdmin();
  const third = await withFetch([image()], () => hostCovers(fresh, [hardcoverItem('28')], 'test'));
  assertEquals(third.result[0].coverUrl?.endsWith('/catalog-covers/hardcover/28.jpg'), true);
});

// Last in the file: it leaves this worker paused, as a real 429 would.
Deno.test("once Hardcover says the limit is reached, nothing more is sent until it resets", async () => {
  const remembered = await withFetch([searchAnswer([doc(30)])], () => searchAudiobooks('remembered fixture'));
  assertEquals(remembered.result.length, 1);

  const limited = () => new Response(JSON.stringify({ error: 'Too Many Requests' }), {
    status: 429, headers: { ratelimit: '"Free";r=0;t=40, "daily";r=4000;t=51234' },
  });
  const { calls } = await withFetch([limited, searchAnswer([doc(31)])], async () => {
    await assertRejects(() => searchAudiobooks('limit reached fixture'), Error, 'hardcover 429');
    assertEquals(hardcoverPaused(), true);
    // A new search answers with none and is not sent; nor is opening an audiobook.
    assertEquals(await searchAudiobooks('another new fixture'), []);
    await assertRejects(() => fetchAudiobookDetail('31'), Error, 'limit reached');
    // A remembered answer is still served.
    assertEquals((await searchAudiobooks('remembered fixture')).length, 1);
  });
  assertEquals(calls.length, 1);
});
