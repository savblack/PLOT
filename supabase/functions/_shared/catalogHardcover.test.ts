import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import {
  fetchAudiobookDetail, fillFromHardcover, hardcoverConfigured, hardcoverImageUrl, hardcoverPaused, coversSettled, downloadCover, hostCovers, sameBook, openPendingCover, pendingCoverAddress, plotCoverAddress, sealCoversWith, rateLimitWaitMs, searchAudiobooks,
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
  // What copyLater writes back: the catalog row's new cover address, by source id.
  const saved: Record<string, string> = {};
  const rows = { missingFor: 0 };
  // Rows that had no cover and were given the sealed address, by source id.
  const filled: Record<string, string> = {};
  // What hostCovers creates for an audiobook the catalog has never held.
  const created: Array<{ table: string; rows: Array<Record<string, unknown>>; options: Record<string, unknown> }> = [];
  const admin = {
    from: (table: string) => ({
      upsert: (newRows: Array<Record<string, unknown>>, options: Record<string, unknown>) => {
        created.push({ table, rows: newRows, options });
        return Promise.resolve<{ error: { message: string } | null }>({ error: null });
      },
      update: (values: { cover_url: string }) => ({
        eq: () => ({
          eq: (_column: string, id: string) => ({
            // A row that has no cover at all is given the sealed address after the answer.
            is: () => {
              if (table === 'media_items') filled[id] = values.cover_url;
              return Promise.resolve({ error: null });
            },
            select: () => {
              // `missingFor` writes find no row yet, as when the search is still saving it.
              if (rows.missingFor > 0) {
                rows.missingFor -= 1;
                return Promise.resolve({ data: [], error: null });
              }
              if (table === 'media_items') saved[id] = values.cover_url;
              return Promise.resolve({ data: [{ id: `row-${id}` }], error: null });
            },
          }),
        }),
      }),
      select: () => ({
        in: () => ({
          in: (_column: string, ids: string[]) => Promise.resolve({
            data: table === 'media_items'
              ? ids.filter((id) => id in storedCovers)
                .map((id) => ({ source: id.startsWith('OL') ? 'openlibrary' : 'hardcover', source_id: id, cover_url: storedCovers[id] }))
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
  return { admin, uploads, saved, rows, created, filled };
}
const image = (type = 'image/jpeg', size = 2048) => () =>
  new Response(new Uint8Array(size), { status: 200, headers: { 'content-type': type } });
const hardcoverItem = (id: string, cover: string | null = `https://assets.hardcover.app/editions/${id}/cover.jpg`) =>
  ({ kind: 'audiobook', source: 'hardcover', sourceId: id, title: `Item ${id}`, coverUrl: null, sourceCoverUrl: cover });

Deno.test("a new cover does not hold the answer: it is copied afterwards and its address saved, and Hardcover's address never leaves", async () => {
  const { admin, uploads, saved } = fakeAdmin();
  const other = { kind: 'book', source: 'openlibrary', sourceId: 'OL1W', coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg' };
  const { result, calls } = await withFetch([image('image/jpeg; charset=binary')], async () => {
    const answer = await hostCovers(admin, [hardcoverItem('11'), other], 'test');
    // The answer is out before anything was downloaded or uploaded.
    assertEquals(uploads.length, 0);
    await coversSettled();
    return answer;
  });
  assertEquals(result[0].coverUrl, null);
  assertEquals('sourceCoverUrl' in result[0], false);
  assertEquals(JSON.stringify(result).includes('assets.hardcover.app'), false);
  // Another source's item is passed through as it was.
  assertEquals(result[1], other);
  assertEquals(calls.map((c) => c.url), ['https://assets.hardcover.app/editions/11/cover.jpg']);
  assertEquals(uploads, [{
    bucket: 'catalog-covers', path: 'hardcover/11.jpg', bytes: 2048,
    options: { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' },
  }]);
  assertEquals(saved, { '11': 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/11.jpg' });
});

Deno.test('a cover the catalog already holds is reused with no download', async () => {
  const mine = 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/12.jpg';
  const { admin, uploads } = fakeAdmin({ '12': mine });
  const { result, calls } = await withFetch([image()], async () => {
    const answer = await hostCovers(admin, [hardcoverItem('12')], 'test');
    await coversSettled();
    return answer;
  });
  assertEquals(calls.length, 0);
  assertEquals(uploads.length, 0);
  assertEquals(result[0].coverUrl, mine);
});

Deno.test("a stored address that is Hardcover's own does not count as held: it is not sent, and the cover is copied", async () => {
  const { admin, uploads, saved } = fakeAdmin({ '13': 'https://assets.hardcover.app/editions/13/cover.jpg' });
  const { result } = await withFetch([image('image/png')], async () => {
    const answer = await hostCovers(admin, [hardcoverItem('13')], 'test');
    await coversSettled();
    return answer;
  });
  assertEquals(result[0].coverUrl, null);
  assertEquals(uploads.map((u) => u.path), ['hardcover/13.png']);
  assertEquals(saved['13']?.endsWith('/catalog-covers/hardcover/13.png'), true);
});

Deno.test('a cover that cannot be copied saves no address, and never throws', async () => {
  const cases: Array<[string, () => Response, string | null]> = [
    ['not an image', image('text/html'), null],
    ['an SVG', image('image/svg+xml'), null],
    ['too large', image('image/jpeg', 4 * 1024 * 1024 + 1), null],
    ['empty', image('image/jpeg', 0), null],
    ['gone', () => new Response('', { status: 404 }), null],
    ['upload refused', image(), 'bucket missing'],
  ];
  for (const [name, answer, uploadError] of cases) {
    const { admin, uploads, saved } = fakeAdmin({}, uploadError);
    const { result } = await withFetch([answer], async () => {
      const out = await hostCovers(admin, [hardcoverItem('14')], 'test');
      await coversSettled();
      return out;
    });
    assertEquals(result[0].coverUrl, null, name);
    assertEquals('sourceCoverUrl' in result[0], false, name);
    assertEquals(saved, {}, name);
    if (!uploadError) assertEquals(uploads.length, 0, name);
  }
  // An address that is not Hardcover's is not fetched at all (it is reported,
  // by host only, which is the one request made).
  const { admin, saved } = fakeAdmin();
  const { result, calls } = await withFetch([image()], async () => {
    const out = await hostCovers(admin, [hardcoverItem('15', 'https://example.com/cover.jpg?token=x'), hardcoverItem('16', null)], 'test');
    await coversSettled();
    return out;
  });
  assertEquals(calls.length, 1);
  assertEquals(new URL(calls[0].url).hostname === 'example.com', false);
  assertEquals(JSON.stringify(calls[0].body).includes('token=x'), false);
  assertEquals(result.map((i) => i.coverUrl), [null, null]);
  assertEquals(saved, {});
});

Deno.test('covers are copied two at a time across searches, and one being copied is not queued twice', async () => {
  let running = 0;
  let most = 0;
  const release: Array<() => void> = [];
  const { admin, saved } = fakeAdmin();
  const paths: string[] = [];
  admin.storage.from = (bucket: string) => ({
    upload: (path: string) => {
      paths.push(path);
      running++;
      most = Math.max(most, running);
      return new Promise<{ error: null }>((resolve) => release.push(() => { running--; resolve({ error: null }); }));
    },
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://plot.example/storage/v1/object/public/${bucket}/${path}` } }),
  });
  const real = globalThis.fetch;
  globalThis.fetch = (() => Promise.resolve(image()())) as typeof fetch;
  try {
    const started = Date.now();
    // Three searches as a title is typed, sharing most of their results.
    const first = await hostCovers(admin, ['21', '22', '23', '24'].map((id) => hardcoverItem(id)), 'test');
    await hostCovers(admin, ['22', '23', '24', '25'].map((id) => hardcoverItem(id)), 'test');
    await hostCovers(admin, ['21', '25', '26'].map((id) => hardcoverItem(id)), 'test');
    // None of them waited for storage, which has not answered yet.
    assertEquals(Date.now() - started < 500, true);
    assertEquals(first.map((i) => i.coverUrl), [null, null, null, null]);
    // Let storage answer one upload at a time until the queue is empty.
    for (let turn = 0; turn < 200 && Object.keys(saved).length < 6; turn++) {
      release.shift()?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await coversSettled();
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(most, 2);
  assertEquals(paths.slice().sort(), ['21', '22', '23', '24', '25', '26'].map((id) => `hardcover/${id}.jpg`));
  assertEquals(Object.keys(saved).sort(), ['21', '22', '23', '24', '25', '26']);
});

Deno.test('a cover copied before its catalog row exists has its address saved on a second look', async () => {
  const { admin, saved, rows } = fakeAdmin();
  rows.missingFor = 1;
  await withFetch([image()], async () => {
    await hostCovers(admin, [hardcoverItem('31')], 'test', 5);
    await coversSettled();
  });
  assertEquals(saved['31']?.endsWith('/catalog-covers/hardcover/31.jpg'), true);
});

/** Runs with something to seal cover addresses with, then goes back to the environment. */
async function withSealing<T>(run: () => Promise<T>, secret = 'test-secret-one'): Promise<T> {
  sealCoversWith({ base: 'https://plot.example', secret });
  try {
    return await run();
  } finally {
    sealCoversWith(null);
  }
}
const DAY = 24 * 60 * 60 * 1000;
const tokenOf = (address: string | null) => new URL(String(address)).searchParams.get('c') ?? '';

Deno.test("a cover Plot does not hold yet goes out as Plot's own sealed address, so the first search shows it", async () => {
  await withSealing(async () => {
    const { admin, created } = fakeAdmin();
    const source = 'https://assets.hardcover.app/editions/41/cover.jpg';
    const { result } = await withFetch([image()], async () => {
      const answer = await hostCovers(admin, [hardcoverItem('41', source)], 'test');
      await coversSettled();
      return answer;
    });
    const address = result[0].coverUrl;
    assertEquals(address.startsWith('https://plot.example/functions/v1/catalog-cover?c='), true);
    // Hardcover's address is in there, but not readably.
    assertEquals(JSON.stringify(result).includes('hardcover.app'), false);
    assertEquals(address.includes('assets'), false);
    assertEquals(await openPendingCover(tokenOf(address)), { sourceId: '41', source });
    // The audiobook's row is created with that address, so its own page has
    // a cover at once. Created only: a row that exists is not touched.
    assertEquals(created.length, 1);
    assertEquals([created[0].table, created[0].options], ['media_items', { onConflict: 'source,source_id', ignoreDuplicates: true }]);
    assertEquals(created[0].rows.map((r) => [r.source, r.source_id, r.kind, r.title, r.cover_url]), [['hardcover', '41', 'audiobook', 'Item 41', address]]);
    assertEquals(JSON.stringify(created).includes('hardcover.app'), false);
    assertEquals('sourceCoverUrl' in created[0].rows[0], false);
    // It is not what a later search may write over a stored cover: only a bucket address is (cacheItems).
    assertEquals(plotCoverAddress(address), false);
    assertEquals(plotCoverAddress('https://plot.example/storage/v1/object/public/catalog-covers/hardcover/41.jpg'), true);
  });
});

Deno.test('creating the row never holds up or breaks a search: a refusal or a crash there still answers with covers', async () => {
  await withSealing(async () => {
    for (const fail of ['refused', 'throws']) {
      const { admin } = fakeAdmin();
      const from = admin.from;
      admin.from = (table: string) => ({
        ...from(table),
        upsert: () => {
          if (fail === 'throws') throw new Error('network');
          return Promise.resolve<{ error: { message: string } | null }>({ error: { message: 'permission denied' } });
        },
      });
      const { result } = await withFetch([image()], async () => {
        const answer = await hostCovers(admin, [hardcoverItem('45')], 'test');
        await coversSettled();
        return answer;
      });
      assertEquals(result[0].coverUrl.startsWith('https://plot.example/functions/v1/catalog-cover?c='), true, fail);
    }
  });
});

Deno.test('a sealed cover address is the same all day, and is refused when altered, made with another key, or over a week old', async () => {
  const source = 'https://assets.hardcover.app/editions/42/cover.jpg';
  const noon = Date.UTC(2026, 11, 31, 12);
  const { first, token } = await withSealing(async () => {
    const first = await pendingCoverAddress('42', source, noon);
    assertEquals(await pendingCoverAddress('42', source, noon + 3 * 60 * 60 * 1000), first);
    const token = tokenOf(first);
    assertEquals(await openPendingCover(token, noon + 7 * DAY), { sourceId: '42', source });
    assertEquals(await openPendingCover(token, noon + 8 * DAY), null);
    assertEquals(await openPendingCover(token, noon - 2 * DAY), null);
    // A day of slack the other way, for a worker whose clock is still on yesterday.
    assertEquals(await openPendingCover(token, noon - DAY), { sourceId: '42', source });
    // One changed character anywhere, a cut, junk, nothing.
    for (const at of [0, 20, token.length - 1]) {
      const swapped = token.slice(0, at) + (token[at] === 'A' ? 'B' : 'A') + token.slice(at + 1);
      assertEquals(await openPendingCover(swapped, noon), null, `changed at ${at}`);
    }
    for (const bad of [token.slice(0, -6), '', 'not a token', 'A'.repeat(3000)]) assertEquals(await openPendingCover(bad, noon), null);
    return { first, token };
  });
  assertEquals(typeof first, 'string');
  // A different key cannot open it.
  await withSealing(async () => assertEquals(await openPendingCover(token, noon), null), 'test-secret-two');
});

Deno.test("only one of Hardcover's image addresses is ever sealed, and without a key or an id nothing is", async () => {
  await withSealing(async () => {
    for (const source of ['https://example.com/a.jpg', 'http://assets.hardcover.app/a.jpg', 'https://hardcover.app.evil.test/a.jpg', null, 7]) {
      assertEquals(await pendingCoverAddress('43', source), null, String(source));
    }
    assertEquals(await pendingCoverAddress('not-an-id', 'https://assets.hardcover.app/a.jpg'), null);
    // An address too long to be opened again is not handed out.
    assertEquals(await pendingCoverAddress('43', `https://assets.hardcover.app/${'a'.repeat(1600)}.jpg`), null);
  });
  // With no key, or nowhere to point the address, nothing is sealed or opened.
  for (const settings of [{ base: 'https://plot.example', secret: '' }, { base: '', secret: 'test-secret-one' }]) {
    sealCoversWith(settings);
    try {
      assertEquals(await pendingCoverAddress('43', 'https://assets.hardcover.app/a.jpg'), null);
    } finally {
      sealCoversWith(null);
    }
  }
  sealCoversWith({ base: 'https://plot.example', secret: '' });
  try {
    assertEquals(await openPendingCover('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), null);
  } finally {
    sealCoversWith(null);
  }
});

Deno.test('downloading a cover takes only a JPEG, PNG or WebP from Hardcover, without following a redirect', async () => {
  const good = await withFetch([image('image/webp', 512)], () => downloadCover('https://assets.hardcover.app/editions/44/cover.webp', 'test'));
  assertEquals([good.result?.type, good.result?.ext, good.result?.bytes.byteLength], ['image/webp', 'webp', 512]);
  for (const answer of [image('text/html'), image('image/svg+xml'), image('image/jpeg', 4 * 1024 * 1024 + 1), () => new Response('', { status: 404 })]) {
    assertEquals((await withFetch([answer], () => downloadCover('https://assets.hardcover.app/x.jpg', 'test'))).result, null);
  }
  let redirect: RequestRedirect | undefined;
  const real = globalThis.fetch;
  globalThis.fetch = ((_url: unknown, init?: RequestInit) => { redirect = init?.redirect; return Promise.resolve(image()()); }) as typeof fetch;
  try {
    await downloadCover('https://assets.hardcover.app/x.jpg', 'test');
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(redirect, 'error');
});

Deno.test('two records are the same book only with the same main title and the same lead author', () => {
  const book = (title: string, ...names: string[]) => ({ title, creators: names.map((name) => ({ name, role: 'author' })) });
  assertEquals(sameBook(book('Citizen Kim', 'Jonathan Van Meter'), book('Citizen Kim: The Woman Who Created the Future', 'Jonathan Van Meter')), true);
  assertEquals(sameBook(book('Les Mis\u00e9rables', 'Victor Hugo'), book('Les Miserables (Abridged)', 'VICTOR HUGO', 'Someone Else')), true);
  // The same title by somebody else is another book.
  assertEquals(sameBook(book('Dune', 'Frank Herbert'), book('Dune', 'Brian Herbert')), false);
  // An adaptation that lists the original author second is another book.
  assertEquals(sameBook(book('The Hobbit', 'Charles Dixon', 'J.R.R. Tolkien'), book('The Hobbit', 'J.R.R. Tolkien')), false);
  // The same author's other book.
  assertEquals(sameBook(book('Dune', 'Frank Herbert'), book('Dune Messiah', 'Frank Herbert')), false);
  // Nothing to compare.
  assertEquals(sameBook(book('', 'A'), book('', 'A')), false);
  assertEquals(sameBook(book('Dune'), book('Dune')), false);
});

Deno.test("a book's cover borrowed from Hardcover is served by Plot, copied under Hardcover's id and saved on the book's own row", async () => {
  sealCoversWith({ base: 'https://plot.example', secret: 'test-secret' });
  try {
    const { admin, uploads, saved, created, filled } = fakeAdmin({ OL2W: null });
    const borrowed = (id: string) => ({
      kind: 'book', source: 'openlibrary', sourceId: id, title: `Book ${id}`, coverUrl: null,
      sourceCoverUrl: 'https://assets.hardcover.app/books/77/cover.jpg', coverFrom: '77',
    });
    const { result } = await withFetch([image(), image()], async () => {
      const answer = await hostCovers(admin, [borrowed('OL1W'), borrowed('OL2W')], 'test');
      await coversSettled();
      return answer;
    });
    for (const item of result) {
      assertEquals(item.coverUrl.startsWith('https://plot.example/functions/v1/catalog-cover?c='), true);
      assertEquals('sourceCoverUrl' in item, false);
      assertEquals('coverFrom' in item, false);
    }
    assertEquals(JSON.stringify(result).includes('hardcover.app'), false);
    assertEquals(uploads.map((u) => u.path), ['hardcover/77.jpg', 'hardcover/77.jpg']);
    const mine = 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/77.jpg';
    assertEquals(saved, { OL1W: mine, OL2W: mine });
    // Both are offered for creation (only a new one is created); neither row carries Hardcover's address or id.
    assertEquals(created[0].rows.map((r) => r.source_id), ['OL1W', 'OL2W']);
    assertEquals(JSON.stringify(created).includes('hardcover.app'), false);
    assertEquals(JSON.stringify(created).includes('coverFrom'), false);
    // The row that existed with no cover gets the sealed address after the answer.
    assertEquals(Object.keys(filled), ['OL2W']);
    assertEquals(filled.OL2W, result[1].coverUrl);
  } finally {
    sealCoversWith(null);
  }
});

Deno.test("what Open Library lacks about a book is filled from Hardcover's record of the same book, gaps only, with one request shared with the audiobook search", async () => {
  const olBook = (sourceId: string, title: string, extra: Record<string, unknown> = {}) => ({
    kind: 'book', group: 'books', source: 'openlibrary', sourceId, title, releaseDate: null, year: null, coverUrl: null,
    description: null, genres: [], creators: [{ name: 'Avery Writer', role: 'author' }], externalIds: {}, ...extra,
  });
  const complete = olBook('OL3W', 'Complete', { year: 1999, coverUrl: 'https://covers.openlibrary.org/b/id/3-L.jpg', description: 'Known.' });
  const { result, calls } = await withFetch(
    [searchAnswer([
      doc(41, { title: 'Gap Fixture: A Subtitle', has_audiobook: false, description: 'What it is about.' }),
      doc(42, { title: 'Half Known', has_audiobook: false, description: 'From Hardcover.', release_year: 2010, release_date: '2010-01-02' }),
    ])],
    async () => {
      const audiobooks = await searchAudiobooks('gap fixture');
      const books = await fillFromHardcover('Gap  Fixture', [
        olBook('OL1W', 'Gap Fixture'),
        olBook('OL2W', 'Half Known', { year: 2001, releaseDate: '2001-01-01', description: 'From Open Library.' }),
        complete,
        olBook('OL4W', 'Nobody Has This'),
      ]);
      return { audiobooks, books };
    },
  );
  // The book has no audiobook, so the audiobook search does not show it.
  assertEquals(result.audiobooks, []);
  assertEquals(calls.length, 1);
  const [gap, half, whole, unknown] = result.books;
  assertEquals([gap.description, gap.year, gap.releaseDate, gap.genres], ['What it is about.', 2021, '2021-05-04', ['Science fiction']]);
  assertEquals([gap.sourceCoverUrl, gap.coverFrom], ['https://assets.hardcover.app/editions/41/cover.jpg', '41']);
  assertEquals([gap.kind, gap.source, gap.sourceId, gap.title], ['book', 'openlibrary', 'OL1W', 'Gap Fixture']);
  // What Open Library gave stays; only the missing cover is borrowed.
  assertEquals([half.description, half.year, half.releaseDate, half.coverFrom], ['From Open Library.', 2001, '2001-01-01', '42']);
  assertEquals(whole, complete);
  assertEquals('coverFrom' in unknown, false);
});

Deno.test('filling from Hardcover never fails a book search', async () => {
  const book = { kind: 'book', source: 'openlibrary', sourceId: 'OL9W', title: 'Down Fixture', coverUrl: null, creators: [{ name: 'A', role: 'author' }] };
  const { result } = await withFetch([() => new Response('no', { status: 500 })], () => fillFromHardcover('down fixture', [book]));
  assertEquals(result, [book]);
  secret = undefined;
  try {
    const { result: off, calls } = await withFetch([searchAnswer([])], () => fillFromHardcover('off fixture', [book]));
    assertEquals(off, [book]);
    assertEquals(calls.length, 0);
  } finally {
    secret = 'Bearer made-up-token';
  }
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
