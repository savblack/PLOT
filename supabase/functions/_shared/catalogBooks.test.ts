import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { adultBook, booksByAuthor, lookupIsbns, searchBooks, trendingBooks } from './catalogBooks.ts';
import subjects from './fixtures/openLibrarySubjects.json' with { type: 'json' };

// Inline documents stand in for Open Library's answer; nothing names a real work.
// fixtures/openLibrarySubjects.json holds real works' subjects, read by title only.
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
const olSubjects = (title: string): string[] => {
  const work = (subjects.works as Record<string, { subject: string[] }>)[title];
  if (!work) throw new Error(`no fixture for ${title}`);
  return work.subject;
};

Deno.test('explicit books are told apart by their subjects', () => {
  for (const rule of ['chosen', 'unasked'] as const) {
    assertEquals(adultBook(['Erotica'], rule), true);
    assertEquals(adultBook(['Erotic fiction'], rule), true);
    assertEquals(adultBook(['Sadomasochism -- Fiction'], rule), true);
    assertEquals(adultBook(['dubcon'], rule), true);
    assertEquals(adultBook(['Pornography'], rule), true);
    assertEquals(adultBook(DYSTOPIA, rule), false);
    assertEquals(adultBook(COOKBOOK, rule), false);
    assertEquals(adultBook(['Young adult fiction', 'Adult', 'Dark'], rule), false);
    assertEquals(adultBook(['Fiction, erotica, general', 'Classics'], rule), false);
    assertEquals(adultBook(['Erotic literature', 'Erotic stories'], rule), false);
    assertEquals(adultBook(undefined, rule), false);
    assertEquals(adultBook([42, null], rule), false);
  }
  // Reader tags for explicit romance only keep a book off a list nobody asked for.
  assertEquals(adultBook(DARK_ROMANCE, 'chosen'), false);
  assertEquals(adultBook(DARK_ROMANCE, 'unasked'), true);
  assertEquals(adultBook(NEW_ADULT, 'unasked'), true);
  assertEquals(adultBook(['Romance, erotic'], 'unasked'), true);
  assertEquals(adultBook(['Romance, erotic'], 'chosen'), false);
  assertEquals(adultBook(['Smuts, Jan Christiaan, 1870-1950'], 'unasked'), false);
});

Deno.test('mainstream romance, romantasy and fiction pass both rules', () => {
  for (const title of [
    'Fourth Wing', 'Iron Flame', 'A Court of Thorns and Roses', 'A Court of Mist and Fury', 'Throne of Glass',
    'House of Earth and Blood', 'It Ends With Us', 'Verity', 'Ugly Love', 'The Seven Husbands of Evelyn Hugo', 'Twilight',
    'The Hunger Games', 'Icebreaker', 'Outlander', 'The Duke and I', 'Book Lovers', 'Red, White & Royal Blue',
    'The Love Hypothesis', 'The Housemaid', 'Shatter Me', 'The Song of Achilles', 'Normal People', 'Beach Read',
    // Classics and Anne Rice's vampires carry a publisher's erotica subject, not a reader's.
    'Sons and Lovers', "Lady Chatterley's Lover", 'Interview With the Vampire', 'The Queen of the Damned',
  ]) {
    assertEquals(adultBook(olSubjects(title), 'unasked'), false, title);
    assertEquals(adultBook(olSubjects(title), 'chosen'), false, title);
  }
});

Deno.test('erotica goes from every list; dark romance only from the unasked one', () => {
  for (const title of ['The Claiming of Sleeping Beauty', "Beauty's Punishment", 'Fifty Shades of Grey', 'Lolita']) {
    assertEquals(adultBook(olSubjects(title), 'chosen'), true, title);
    assertEquals(adultBook(olSubjects(title), 'unasked'), true, title);
  }
  for (const title of ['Haunting Adeline', 'Twisted Love', 'Twisted Games', 'Credence']) {
    assertEquals(adultBook(olSubjects(title), 'chosen'), false, title);
    assertEquals(adultBook(olSubjects(title), 'unasked'), true, title);
  }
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

Deno.test('more by an author leaves out an erotica book, book by book', async () => {
  const docs = json({ docs: [
    { ...work(4, 'Made-up Thriller'), subject: ['Thrillers'] },
    { ...work(5, 'Made-up Erotica'), subject: ['Erotica', 'BDSM'] },
    { ...work(6, 'Made-up Dark Romance'), subject: NEW_ADULT },
    { ...work(7, 'Made-up Erotica Two'), subject: ['Erotic fiction'] },
    { ...work(8, 'Made-up Classic'), subject: ['Fiction, erotica, general', 'Classics'] },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  // Two erotica books never drop the author: their other books still come.
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Thriller', 'Made-up Dark Romance', 'Made-up Classic']);
});
