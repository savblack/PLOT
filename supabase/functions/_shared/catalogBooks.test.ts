import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { adultBookLevel, adultBookSubjects, booksByAuthor, lookupIsbns, searchBooks, trendingBooks } from './catalogBooks.ts';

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

// Subjects as Open Library gives them (search.json `subject`, 23 Dec 2026).
const DARK_ROMANCE = ['Dark Romance', 'Romance', 'Dark', 'Spicy', 'Smut', 'Stalker', 'Thriller', 'Fiction, romance, general'];
const NEW_ADULT = ['Fiction, romance, new adult', 'Romance', 'new adult romance', 'forbidden love', 'dark romance', 'angst'];
const DYSTOPIA = ['Science fiction', 'Dystopian fiction', 'Young adult fiction', 'Survival', 'Reading Level-Grade 9'];
const COOKBOOK = ['Cooking', 'Spicy food', 'Cooking (Hot peppers)'];

Deno.test('explicit books are told apart by their subjects', () => {
  assertEquals(adultBookSubjects(DARK_ROMANCE), true);
  assertEquals(adultBookSubjects(NEW_ADULT), true);
  assertEquals(adultBookSubjects(['FICTION, EROTICA, General']), true);
  assertEquals(adultBookSubjects(['Erotic literature']), true);
  assertEquals(adultBookSubjects(DYSTOPIA), false);
  assertEquals(adultBookSubjects(COOKBOOK), false);
  assertEquals(adultBookSubjects(['Sadomasochism -- Fiction']), true);
  assertEquals(adultBookSubjects(['Romance, erotic']), true);
  assertEquals(adultBookSubjects(['dubcon']), true);
  assertEquals(adultBookSubjects(['Young adult fiction', 'Adult', 'Dark']), false);
  assertEquals(adultBookLevel(['Fiction, erotica, general', 'Classics']), 'weak');
  assertEquals(adultBookLevel(['Erotica']), 'strong');
  assertEquals(adultBookSubjects(undefined), false);
  assertEquals(adultBookSubjects([42, null]), false);
});

const json = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });
const work = (n: number, title: string) => ({ key: `/works/OL${n}W`, title, author_name: ['A. Writer'], cover_i: n });

Deno.test('the weekly list never carries an explicit book, and fails rather than go out unchecked', async () => {
  const trending = json({ works: [work(1, 'Made-up Habits'), work(2, 'Made-up Dark Romance'), work(3, 'Made-up Dystopia')] });
  const subjects = json({ docs: [
    { key: '/works/OL1W', subject: ['Self-help techniques'] },
    { key: '/works/OL2W', subject: DARK_ROMANCE },
    { key: '/works/OL3W', subject: DYSTOPIA },
  ] });
  const { result, calls } = await withFetch([trending, subjects], () => trendingBooks(12));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Habits', 'Made-up Dystopia']);
  assertEquals(calls(), 2);
  await assertRejects(() => withFetch([trending, status(404)], () => trendingBooks(12)).then((r) => r.result));
  // A quietly short subjects answer is a failure, not an empty shelf kept for hours.
  await assertRejects(() => withFetch([trending, json({ docs: [] })], () => trendingBooks(12)).then((r) => r.result), Error, 'incomplete');
});

Deno.test('more by an author leaves out an explicit book', async () => {
  const docs = json({ docs: [
    { ...work(4, 'Made-up Thriller'), subject: ['Thrillers'] },
    { ...work(5, 'Made-up Smut'), subject: NEW_ADULT },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Thriller']);
});

Deno.test('an author whose best-known books are explicit is not suggested at all', async () => {
  const docs = json({ docs: [
    { ...work(6, 'Made-up God of One'), subject: ['Romance', 'Dark', 'Erotica'] },
    { ...work(7, 'Made-up God of Two'), subject: [] },
    { ...work(8, 'Made-up God of Three'), subject: ['dark romance', 'bdsm'] },
    { ...work(9, 'Made-up King'), subject: ['Fiction, romance, general'] },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  assertEquals(result, []);
});

Deno.test('a classic with a publisher erotica subject is left out, but its author is not', async () => {
  const docs = json({ docs: [
    { ...work(10, 'Made-up Classic One'), subject: ['Fiction, erotica, general', 'Classics'] },
    { ...work(11, 'Made-up Classic Two'), subject: ['Erotic literature'] },
    { ...work(12, 'Made-up Classic Three'), subject: ['Classics'] },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Classic Three']);
});
