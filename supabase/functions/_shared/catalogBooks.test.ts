import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { booksByAuthor, cacheItems, lookupIsbns, searchBooks, studyAid, trendingBooks, writtenBy } from './catalogBooks.ts';
import subjects from './fixtures/openLibrarySubjects.json' with { type: 'json' };
import searches from './fixtures/openLibrarySearch.json' with { type: 'json' };

// Inline documents stand in for Open Library's answer; nothing names a real work.
// fixtures/openLibrarySubjects.json and openLibrarySearch.json hold real Open
// Library answers; their ids are never used as ids.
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

Deno.test('a search Open Library declines to run (422, "the" or "pr") is no books, asked once, not a failure', async () => {
  let calls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (() => { calls += 1; return Promise.resolve(new Response('{"detail":"too short"}', { status: 422 })); }) as typeof fetch;
  try {
    assertEquals(await searchBooks('the'), []);
  } finally {
    globalThis.fetch = real;
  }
  assertEquals(calls, 1);
});

Deno.test('saving results writes its batches at the same time, not one after another', async () => {
  let open = 0;
  let most = 0;
  const tables: string[] = [];
  const admin = {
    from: (table: string) => ({
      upsert: (rows: Array<Record<string, unknown>>) => {
        tables.push(table);
        open += 1;
        most = Math.max(most, open);
        const done = new Promise<{ data: unknown[]; error: null }>((resolve) => setTimeout(() => {
          open -= 1;
          resolve({ data: rows.map((r) => ({ id: `id-${r.source_id}`, source: r.source, source_id: r.source_id })), error: null });
        }, 20));
        // media_items reads its ids back with .select(); the per-kind tables are awaited as they are.
        return Object.assign(done, { select: () => done });
      },
    }),
  };
  const item = (kind: string, source: string, sourceId: string, more: Record<string, unknown> = {}) => ({
    kind, group: 'books', source, sourceId, title: sourceId, releaseDate: null, year: null, coverUrl: 'https://plot.example/c.jpg',
    description: null, genres: [], creators: [], externalIds: {}, extension: {}, ...more,
  });
  const started = Date.now();
  const saved = await cacheItems(admin, [
    item('book', 'openlibrary', 'OL1W'),
    item('anime', 'anilist', '5', { description: 'About it.' }),
    item('audiobook', 'hardcover', '7', { coverUrl: null }),
    item('game', 'igdb', '9', { description: 'A game.' }),
  ], 'test');
  assertEquals(saved.map((i: { id: string }) => i.id), ['id-OL1W', 'id-5', 'id-7', 'id-9']);
  // Three media_items batches, then four per-kind tables: two waits, not seven.
  assertEquals(tables.filter((t) => t === 'media_items').length, 3);
  assertEquals(tables.slice(3).sort(), ['media_anime', 'media_audiobook', 'media_book', 'media_game']);
  assertEquals(most >= 3, true);
  assertEquals(Date.now() - started < 100, true);
});

Deno.test("for a Hardcover audiobook only a cover in Plot's bucket is stored: a sealed address or none is left out, so a stored cover is never replaced", async () => {
  const written: Array<Record<string, unknown>> = [];
  const admin = {
    from: (table: string) => ({
      upsert: (rows: Array<Record<string, unknown>>) => {
        if (table === 'media_items') written.push(...rows);
        const done = Promise.resolve({ data: rows.map((r) => ({ id: `id-${r.source_id}`, source: r.source, source_id: r.source_id })), error: null });
        return Object.assign(done, { select: () => done });
      },
    }),
  };
  const audiobook = (sourceId: string, coverUrl: string | null) => ({
    kind: 'audiobook', group: 'books', source: 'hardcover', sourceId, title: sourceId, releaseDate: null, year: null, coverUrl,
    description: 'About it.', genres: [], creators: [], externalIds: {}, extension: {},
  });
  const held = 'https://plot.example/storage/v1/object/public/catalog-covers/hardcover/1.jpg';
  const saved = await cacheItems(admin, [
    audiobook('1', held),
    audiobook('2', 'https://plot.example/functions/v1/catalog-cover?c=abc'),
    audiobook('3', null),
  ], 'test');
  const row = (id: string) => written.find((r) => r.source_id === id) ?? {};
  assertEquals(row('1').cover_url, held);
  assertEquals('cover_url' in row('2'), false);
  assertEquals('cover_url' in row('3'), false);
  // A book whose cover was borrowed carries a sealed address until the copy lands: left out too.
  const [book] = await cacheItems(admin, [{ ...audiobook('OL5W', 'https://plot.example/functions/v1/catalog-cover?c=def'), kind: 'book', source: 'openlibrary' }], 'test');
  assertEquals('cover_url' in row('OL5W'), false);
  assertEquals(book.coverUrl, 'https://plot.example/functions/v1/catalog-cover?c=def');
  // The app still gets what the search found, sealed address included.
  assertEquals(saved.map((i: { coverUrl: string | null }) => i.coverUrl), [held, 'https://plot.example/functions/v1/catalog-cover?c=abc', null]);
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

type Doc = { title: string; author_name: string[]; cover_i?: number };
const searched = (q: string): Doc[] => {
  const docs = (searches.searches as Record<string, Doc[]>)[q];
  if (!docs) throw new Error(`no fixture for ${q}`);
  return docs;
};
const aids = (q: string) => searched(q).filter(studyAid).map((d) => d.title);

Deno.test('summaries, study guides and workbooks are told apart from the books they are about', () => {
  assertEquals(aids('Project Hail Mary'), [
    'SUMMARY and REVIEW : PROJECT HAIL MARY', "Summary of Andy Weir's Project Hail Mary", 'Summary of Project Hail Mary by Andy Weir',
    'Summary and Analysis of Project Hail Mary by Andy Weir', 'WorkBook For', 'Study Guide -- The Other Wes Moore by Wes Moore',
  ]);
  assertEquals(aids('Atomic Habits'), ['Companion Workbook : Atomic Habits', 'Summary of Atomic Habits by James Clear', 'Summary of Atomic Habits', 'SUMMARY : ATOMIC HABITS']);
  assertEquals(aids('To Kill a Mockingbird'), ['Cliffsnotes to kill a mockingbird', 'To Kill a Mockingbird']);
  assertEquals(aids('1984'), ['SparkNotes for 1984 by George Orwell']);
  assertEquals(aids('It Ends with Us').length, 3);
  // Real books and their criticism stay: Hamlet itself carries "Study guides" as a subject.
  for (const q of ['Dune', 'Pride and Prejudice', 'The Great Gatsby', 'Hamlet', 'The Martian', 'Fourth Wing']) assertEquals(aids(q), [], q);
  for (const q of Object.keys(searches.searches)) {
    const first = searched(q)[0];
    assertEquals(studyAid(first), false, `${q}: ${first.title}`);
  }
  for (const title of [
    'The Analysis of Mind', 'Notes on a Scandal', 'A Study in Scarlet', 'The Summer Book', 'Summer of the Monkeys', 'Summary Justice',
    "The Artist's Way Workbook", 'The Dialectical Behavior Therapy Skills Workbook', 'Trivia',
  ]) {
    assertEquals(studyAid({ title, author_name: ['A. Writer'] }), false, title);
  }
  assertEquals(studyAid({ title: 'Made-up Novel', author_name: ['Cliffs Notes'] }), true);
  assertEquals(studyAid({ title: 'Made-up Novel Trivia Quiz Book', author_name: ['A. Writer'] }), true);
  assertEquals(studyAid(null), false);
});

Deno.test('no book is left out for its subjects any more', () => {
  // Lolita, de Sade, Anne Rice's Sleeping Beauty books and dark romance all stay (24 Dec 2026).
  const left = Object.entries(subjects.works as Record<string, { author: string }>)
    .filter(([title, w]) => studyAid({ title, author_name: [w.author] })).map(([title]) => title);
  assertEquals(left, []);
});

Deno.test('book search leaves out study aids and puts books without a cover last', async () => {
  const docs = json({ docs: searched('Project Hail Mary') });
  const { result } = await withFetch([docs], () => searchBooks('Project Hail Mary'));
  const books = result as Array<{ title: string; coverUrl: string | null }>;
  assertEquals(books.map((b) => b.title), ['Project Hail Mary', 'The Martian / Artemis / Project Hail Mary', 'Project Hail Mary', 'Project Hail Mary: A Novel']);
  assertEquals(books.map((b) => Boolean(b.coverUrl)), [true, false, false, false]);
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

Deno.test('the weekly list leaves out study aids, in one request, and fails rather than go out empty', async () => {
  const trending = json({ works: [work(1, 'Made-up Habits'), work(2, 'Summary of Made-up Habits'), work(3, 'Made-up Dark Romance')] });
  const { result, calls } = await withFetch([trending], () => trendingBooks(12));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Habits', 'Made-up Dark Romance']);
  assertEquals(calls(), 1);
  await assertRejects(() => withFetch([status(404)], () => trendingBooks(12)).then((r) => r.result));
  await assertRejects(() => withFetch([json({ works: [work(4, 'Made-up Study Guide')] })], () => trendingBooks(12)).then((r) => r.result), Error, 'left nothing');
});

Deno.test('more by an author keeps every book of theirs but a study aid', async () => {
  const docs = json({ docs: [
    { ...work(4, 'Made-up Thriller'), subject: ['Thrillers'] },
    { ...work(5, 'Made-up Erotica'), subject: ['Erotica', 'BDSM'] },
    { ...work(6, 'Made-up Pulp'), subject: ['Pornographic fiction'] },
    { ...work(7, 'Summary of Made-up Thriller by A. Writer') },
    { ...work(8, 'Made-up Dark Romance'), subject: ['dark romance'] },
    { ...work(9, 'Made-up Sixth') }, { ...work(10, 'Made-up Seventh') },
  ] });
  const { result } = await withFetch([docs], () => booksByAuthor('A. Writer', 6));
  assertEquals((result as Array<{ title: string }>).map((b) => b.title), ['Made-up Thriller', 'Made-up Erotica', 'Made-up Pulp', 'Made-up Dark Romance', 'Made-up Sixth', 'Made-up Seventh']);
});
