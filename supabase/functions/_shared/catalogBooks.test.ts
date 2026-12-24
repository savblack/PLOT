import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { adultBook, booksByAuthor, lookupIsbns, searchBooks, trendingBooks, writtenBy } from './catalogBooks.ts';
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

Deno.test('only a pornography genre tag leaves a book out', () => {
  assertEquals(adultBook(['Pornographic fiction']), true);
  assertEquals(adultBook(['Pornographic Novels']), true);
  assertEquals(adultBook(['Erotic Photography']), false);
  assertEquals(adultBook(['Pornographic literature -- History and criticism']), false);
  assertEquals(adultBook([' Pornographic Fiction, American ']), true);
  assertEquals(adultBook(['porn stories']), true);
  // A topic, not a genre: Open Library puts it on Ulysses.
  assertEquals(adultBook(['Pornography']), false);
  assertEquals(adultBook(['Pornographic films', 'Pornography -- Social aspects']), false);
  for (const subject of ['Erotica', 'Erotic fiction', 'BDSM', 'Sadomasochism -- Fiction', 'dubcon', 'Smut', 'Spicy', 'Dark Romance', 'Romance, erotic']) {
    assertEquals(adultBook([subject]), false, subject);
  }
  assertEquals(adultBook(DARK_ROMANCE), false);
  assertEquals(adultBook(NEW_ADULT), false);
  assertEquals(adultBook(DYSTOPIA), false);
  assertEquals(adultBook(COOKBOOK), false);
  assertEquals(adultBook(undefined), false);
  assertEquals(adultBook([42, null]), false);
});

Deno.test('every real book but pornography passes', () => {
  const left = Object.keys(subjects.works).filter((title) => adultBook(olSubjects(title)));
  assertEquals(left, ['Les 120 Journées de Sodome']);
  // The ones earlier rules caught, by name.
  for (const title of [
    'Lolita', 'The Claiming of Sleeping Beauty', "Beauty's Punishment", 'Fifty Shades of Grey', 'Haunting Adeline',
    'Twisted Love', 'Fourth Wing', 'A Court of Thorns and Roses', 'It Ends With Us', 'Ulysses', 'Full Dark, No Stars',
  ]) assertEquals(adultBook(olSubjects(title)), false, title);
});

Deno.test('an author matches by name, not by a shared word', () => {
  assertEquals(writtenBy(['A. Writer'], 'A. Writer'), true);
  assertEquals(writtenBy(['A.B. Writer'], 'A. B. Writer'), true);
  assertEquals(writtenBy(['Writer, Ann'], 'Ann Writer'), true);
  assertEquals(writtenBy(['Ann Writer'], 'Writer, Ann'), true);
  // Two different people, not one name reordered.
  assertEquals(writtenBy(['Writer Ann'], 'Ann Writer'), false);
  assertEquals(writtenBy(['Ánn Wríter'], 'ann writer'), true);
  assertEquals(writtenBy(['Someone Else', 'A. Writer'], 'A. Writer'), true);
  // The shape of the live "E. L. James" answer: names sharing one word.
  assertEquals(writtenBy(['Other Writer'], 'A. Writer'), false);
  assertEquals(writtenBy(['A. Writerson'], 'A. Writer'), false);
  assertEquals(writtenBy(['T. A. Brown'], 'A. Writer'), false);
  assertEquals(writtenBy(undefined, 'A. Writer'), false);
  assertEquals(writtenBy(['A. Writer'], ' . '), false);
});

Deno.test('more by an author leaves out books by somebody else', async () => {
  const docs = json({ docs: [
    work(8, 'Made-up First'),
    { ...work(9, 'Made-up Classic'), author_name: ['Other Writer'] },
    { ...work(10, 'Made-up Textbook'), author_name: ['T. A. Brown', 'B. Writerson'] },
    work(11, 'Made-up Second'),
  ] });
  // Too few by the author, so the exact-name search fills in, without repeats.
  const exact = json({ docs: [work(11, 'Made-up Second'), work(12, 'Made-up Third'), { ...work(13, 'Made-up Other'), author_name: ['Other Writer'] }] });
  const { result, calls } = await withFetch([docs, exact], () => booksByAuthor('A. Writer', 6));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up First', 'Made-up Second', 'Made-up Third']);
  assertEquals(calls(), 2);
  // A failed fill keeps what the first search found.
  const { result: kept } = await withFetch([docs, status(500)], () => booksByAuthor('A. Writer', 6));
  assertEquals((kept as Array<{ title: string }>).map((b) => b.title), ['Made-up First', 'Made-up Second']);
});

const json = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });
const work = (n: number, title: string) => ({ key: `/works/OL${n}W`, title, author_name: ['A. Writer'], cover_i: n });

Deno.test('the weekly list never carries a pornographic book, and fails rather than go out unchecked', async () => {
  const trending = json({ works: [work(1, 'Made-up Habits'), work(2, 'Made-up Pulp'), work(3, 'Made-up Dark Romance')] });
  const subjects = json({ docs: [
    { key: '/works/OL1W', subject: ['Self-help techniques'] },
    { key: '/works/OL2W', subject: ['Pornographic fiction'] },
    { key: '/works/OL3W', subject: DARK_ROMANCE },
  ] });
  const { result, calls } = await withFetch([trending, subjects], () => trendingBooks(12));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Habits', 'Made-up Dark Romance']);
  assertEquals(calls(), 2);
  await assertRejects(() => withFetch([trending, status(404)], () => trendingBooks(12)).then((r) => r.result));
  // A quietly short subjects answer is a failure, not an empty shelf kept for hours.
  await assertRejects(() => withFetch([trending, json({ docs: [] })], () => trendingBooks(12)).then((r) => r.result), Error, 'incomplete');
});

Deno.test('more by an author leaves out a pornographic book only, book by book', async () => {
  const docs = json({ docs: [
    { ...work(4, 'Made-up Thriller'), subject: ['Thrillers'] },
    { ...work(5, 'Made-up Erotica'), subject: ['Erotica', 'BDSM'] },
    { ...work(6, 'Made-up Pulp'), subject: ['Pornographic fiction'] },
    { ...work(7, 'Made-up Dark Romance'), subject: NEW_ADULT },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Thriller', 'Made-up Erotica', 'Made-up Dark Romance']);
});
