import { assertEquals } from 'jsr:@std/assert@1';
import { forgetCovers, serveCover } from './catalogCover.ts';
import { pendingCoverAddress, sealCoverPayload, sealCoversWith } from './catalogHardcover.ts';

// Tests run with no access to the environment (as catalogBooks.test.ts does).
Deno.env.get = () => undefined;

const SOURCE = 'https://assets.hardcover.app/editions/51/cover.jpg';
const image = (type = 'image/jpeg', size = 2048) => () => new Response(new Uint8Array(size), { status: 200, headers: { 'content-type': type } });

/** Seals as a search would, serves with a scripted Hardcover, and reports what was fetched. */
async function run<T>(answers: Array<() => Response>, work: (address: string) => Promise<T>, source = SOURCE, id = '51') {
  const real = globalThis.fetch;
  const fetched: string[] = [];
  globalThis.fetch = ((url: unknown) => {
    fetched.push(String(url));
    return Promise.resolve().then(answers[Math.min(fetched.length - 1, answers.length - 1)]);
  }) as typeof fetch;
  sealCoversWith({ base: 'https://plot.example', secret: 'test-secret-one' });
  forgetCovers();
  try {
    return { result: await work(String(await pendingCoverAddress(id, source))), fetched };
  } finally {
    globalThis.fetch = real;
    sealCoversWith(null);
    forgetCovers();
  }
}

Deno.test("a sealed address is answered with the image, from Hardcover's address and nowhere else, safe to show", async () => {
  const { result: res, fetched } = await run([image('image/png', 900)], (address) => serveCover(new Request(address)));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get('content-type'), 'image/png');
  assertEquals(res.headers.get('x-content-type-options'), 'nosniff');
  assertEquals(res.headers.get('content-security-policy'), "default-src 'none'");
  assertEquals(res.headers.get('cache-control'), 'public, max-age=604800, immutable');
  assertEquals((await res.arrayBuffer()).byteLength, 900);
  assertEquals(fetched, [SOURCE]);
});

Deno.test('asking for the same cover again, or many times at once, downloads it once', async () => {
  const { result, fetched } = await run([image()], async (address) => {
    const together = await Promise.all([1, 2, 3, 4].map(() => serveCover(new Request(address))));
    const later = await serveCover(new Request(address));
    for (const res of [...together, later]) await res.arrayBuffer();
    return [...together, later].map((res) => res.status);
  });
  assertEquals(result, [200, 200, 200, 200, 200]);
  assertEquals(fetched.length, 1);
});

Deno.test('only GET is answered, and nothing is downloaded for anything else', async () => {
  const { result, fetched } = await run([image()], async (address) => {
    const statuses: number[] = [];
    for (const method of ['HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS']) statuses.push((await serveCover(new Request(address, { method }))).status);
    return statuses;
  });
  assertEquals(result, [405, 405, 405, 405, 405]);
  assertEquals(fetched.length, 0);
});

Deno.test('an address that was not sealed here, was altered, or is missing is not found, and nothing is downloaded', async () => {
  const { result, fetched } = await run([image()], async (address) => {
    const base = 'https://plot.example/functions/v1/catalog-cover';
    const statuses: number[] = [];
    for (const bad of [base, `${base}?c=`, `${base}?c=not-a-token`, `${address.slice(0, -4)}AAAA`, `${base}?c=${encodeURIComponent(SOURCE)}`, `${base}?url=${encodeURIComponent(SOURCE)}`]) {
      const res = await serveCover(new Request(bad));
      assertEquals(res.headers.get('cache-control'), 'no-store');
      statuses.push(res.status);
    }
    return statuses;
  });
  assertEquals(result, [404, 404, 404, 404, 404, 404]);
  assertEquals(fetched.length, 0);
});

Deno.test("even a correctly sealed address is refused when it names a host that is not Hardcover's, or an id that is not one", async () => {
  const { result, fetched } = await run([image()], async () => {
    const day = Math.floor(Date.now() / 86_400_000);
    const statuses: number[] = [];
    for (const payload of [
      { i: '52', u: 'https://example.com/cover.jpg', d: day },
      { i: '52', u: 'http://assets.hardcover.app/cover.jpg', d: day },
      { i: '52', u: 'https://169.254.169.254/latest/meta-data', d: day },
      { i: '../52', u: SOURCE, d: day },
      { i: '52', u: SOURCE, d: day - 9 },
      { i: '52', u: SOURCE },
    ]) {
      const res = await serveCover(new Request(`https://plot.example/functions/v1/catalog-cover?c=${await sealCoverPayload(payload)}`));
      statuses.push(res.status);
    }
    // The same sealing with a good payload does work, so the refusals above are about the contents.
    const good = await serveCover(new Request(`https://plot.example/functions/v1/catalog-cover?c=${await sealCoverPayload({ i: '52', u: SOURCE, d: day })}`));
    await good.arrayBuffer();
    return [...statuses, good.status];
  });
  assertEquals(result, [404, 404, 404, 404, 404, 404, 200]);
  assertEquals(fetched, [SOURCE]);
});

Deno.test('a cover that is not an image Plot takes (HTML, SVG, too large, gone) is not found, and is asked for again next time', async () => {
  for (const answer of [image('text/html'), image('image/svg+xml'), image('image/jpeg', 4 * 1024 * 1024 + 1), () => new Response('', { status: 404 })]) {
    const { result, fetched } = await run([answer, image()], async (address) => {
      const first = await serveCover(new Request(address));
      const second = await serveCover(new Request(address));
      await second.arrayBuffer();
      return [first.status, second.status];
    });
    assertEquals(result, [404, 200]);
    assertEquals(fetched.length, 2);
  }
});
