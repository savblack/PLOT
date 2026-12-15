import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { lookupIsbns, searchBooks } from './catalogBooks.ts';

// Inline documents stand in for Open Library's answer; nothing names a real work.
const DOCS = { docs: [{ key: '/works/OL1W', title: 'A Test Book', author_name: ['A. Writer'], isbn: ['9780000000002'] }] };

// The suite runs with no permissions (scripts/check-edge-types.sh), and the
// User-Agent reads an optional env var. Answer "not set" instead of asking.
Deno.env.get = () => undefined;

/** Replace fetch with a script of answers; returns how many requests were made. */
async function withFetch(answers: Array<() => Response | Promise<Response>>, run: () => Promise<unknown>) {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (() => {
    const answer = answers[Math.min(calls, answers.length - 1)];
    calls += 1;
    return Promise.resolve().then(answer);
  }) as typeof fetch;
  try {
    return { result: await run(), calls: () => calls };
  } finally {
    globalThis.fetch = real;
  }
}

const ok = () => new Response(JSON.stringify(DOCS), { status: 200 });
const status = (code: number) => () => new Response('', { status: code });
const timedOut = () => { throw new DOMException('timed out', 'TimeoutError'); };

Deno.test('a book search that is too slow is tried once more', async () => {
  const { result, calls } = await withFetch([timedOut, ok], () => searchBooks('a test book'));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['A Test Book']);
  assertEquals(calls(), 2);
});

Deno.test('a busy Open Library is tried once more', async () => {
  for (const code of [500, 503, 429]) {
    const { result, calls } = await withFetch([status(code), ok], () => searchBooks('a test book'));
    assertEquals((result as unknown[]).length, 1);
    assertEquals(calls(), 2);
  }
});

Deno.test('two failures in a row are a failed search, after exactly two requests', async () => {
  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (() => { calls += 1; return Promise.resolve().then(timedOut); }) as typeof fetch;
  try {
    await assertRejects(() => searchBooks('a test book'), Error, 'openlibrary TimeoutError');
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(calls, 2);
});

Deno.test('a request Open Library refuses is not tried again', async () => {
  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (() => { calls += 1; return Promise.resolve(new Response('', { status: 400 })); }) as typeof fetch;
  try {
    await assertRejects(() => searchBooks('a test book'), Error, 'openlibrary 400');
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(calls, 1);
});

Deno.test('an ISBN lookup is not retried here: the import already retries the batch', async () => {
  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (() => { calls += 1; return Promise.resolve().then(timedOut); }) as typeof fetch;
  try {
    await assertRejects(() => lookupIsbns(['9780000000002']), Error, 'openlibrary TimeoutError');
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(calls, 1);
});
