// A lookup that has to ask (alsoAs.ts): which of Wikidata's books and other
// screen versions a movie ends up with. Every source is a stand-in: `fetch`
// is replaced, the catalog is in memory, and the ids are made up and never
// leave this file.
import { assertEquals } from 'jsr:@std/assert@1';
import { alsoAs } from './alsoAs.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

function memoryAdmin() {
  const tables: Record<string, Row[]> = { media_items: [], media_also_as: [] };
  let next = 0;
  const admin = {
    from(table: string) {
      let rows = tables[table] ??= [];
      // deno-lint-ignore no-explicit-any
      const q: any = {
        select: () => q,
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return q; },
        in: (c: string, vs: unknown[]) => { rows = rows.filter((r) => vs.includes(r[c])); return q; },
        ilike: (c: string, v: string) => { rows = rows.filter((r) => String(r[c]).toLowerCase() === v.toLowerCase()); return q; },
        limit: (n: number) => Promise.resolve({ data: rows.slice(0, n), error: null }),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        // deno-lint-ignore no-explicit-any
        then: (ok: any) => ok({ data: rows, error: null }),
        upsert: (payload: Row | Row[], opts: { onConflict?: string }) => {
          const keys = String(opts?.onConflict ?? 'id').split(',');
          const out = (Array.isArray(payload) ? payload : [payload]).map((p) => {
            const found = tables[table].find((r) => keys.every((k) => r[k] === p[k]));
            if (found) return Object.assign(found, p);
            const row = { id: `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`, ...p };
            tables[table].push(row);
            return row;
          });
          // deno-lint-ignore no-explicit-any
          return { select: () => Promise.resolve({ data: out, error: null }), then: (ok: any) => ok({ data: out, error: null }) };
        },
      };
      return q;
    },
  };
  return { admin, tables };
}

const v = (value: string) => ({ value });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// The movie's own Wikidata entry, as every row describes it.
const PAGE = { title: v('A Test Story'), released: v('2001-03-01T00:00:00Z') };
// Wikidata gives the novel three Open Library ids: the right one under an id
// Open Library has since merged into OL9W, its sequel's, and one that is gone.
const BOOK_ROWS = ['OL1W', 'OL2W', 'OL3W'].map((olid) => ({
  ...PAGE, olid: v(olid), first: v('1950-01-01T00:00:00Z'), workNames: v('A Test Story|Historia testowa'),
}));
const OTHER_ROWS = [
  { subject: PAGE.title, released: PAGE.released, title: v('A Test Story'), tv: v('21'), first: v('2020-01-01T00:00:00Z') },
  // TMDB calls this id something else: not linked.
  { subject: PAGE.title, released: PAGE.released, title: v('A Test Story'), movie: v('22'), first: v('1980-01-01T00:00:00Z') },
];
const DOCS: Record<string, Row> = {
  OL2W: { key: '/works/OL2W', title: 'A Test Story Returns', first_publish_year: 1955, author_name: ['Author One'] },
  OL9W: { key: '/works/OL9W', title: 'A Test Story', first_publish_year: 1950, author_name: ['Author One'] },
};
const WORKS: Record<string, Row> = {
  OL1W: { type: { key: '/type/redirect' }, location: '/works/OL9W' },
  OL9W: { type: { key: '/type/work' }, title: 'A Test Story' },
};
const TMDB: Record<string, Row> = {
  'movie/11': { id: 11, title: 'A Test Story', release_date: '2001-03-01' },
  'tv/21': { id: 21, name: 'A Test Story', first_air_date: '2020-02-02', poster_path: '/made-up.jpg' },
  'movie/22': { id: 22, title: 'Unrelated', release_date: '1980-01-01' },
};

// AniList media, with only what alsoAs.ts reads.
const media = (id: number, type: string, format: string, title: string, year: number, edges: Row[] = []): Row => ({
  id, type, format, title: { romaji: title, english: title, native: null }, startDate: { year }, genres: ['Adventure'],
  coverImage: { large: null }, studios: { nodes: [] }, staff: { edges: [] }, relations: { edges },
});
const MANGA = media(5, 'MANGA', 'MANGA', 'A Test Manga', 2010);
const SEASON_ONE = { ...media(51, 'ANIME', 'TV', 'A Test Manga', 2014), title: { romaji: 'Tesuto no Manga', english: 'A Test Manga', native: null } };
const SEASON_TWO = media(52, 'ANIME', 'TV', 'A Test Manga 2nd Season', 2016);
// A season Wikidata has no entry for yet.
const SEASON_THREE = { ...media(54, 'ANIME', 'TV', 'Tesuto no Manga 3rd Season', 2019), title: { romaji: 'Tesuto no Manga 3rd Season', english: null, native: null } };
// An anime Wikidata does not tie to a TMDB title.
const WEB_SERIES = media(53, 'ANIME', 'ONA', 'A Test Manga: Shorts', 2018);
const ANILIST: Record<number, Row> = {
  5: { ...MANGA, relations: { edges: [SEASON_ONE, SEASON_TWO, SEASON_THREE, WEB_SERIES].map((node) => ({ relationType: 'ADAPTATION', node })) } },
  51: { ...SEASON_ONE, relations: { edges: [{ relationType: 'ADAPTATION', node: MANGA }] } },
  52: { ...SEASON_TWO, relations: { edges: [{ relationType: 'ADAPTATION', node: MANGA }] } },
  // Wikidata wrongly ties this one to the show below: its name is not the show's, so its manga is not linked.
  59: { ...media(59, 'ANIME', 'TV', 'Another Anime', 2014), relations: { edges: [{ relationType: 'ADAPTATION', node: media(9, 'MANGA', 'MANGA', 'Another Manga', 2011) }] } },
};
const ANIME_SHOW = { id: 61, name: 'A Test Manga', first_air_date: '2014-04-01', poster_path: null, genres: [{ id: 16 }] };

// What Wikidata holds under one novel's entry, which also carries its sequel's Open Library id (OL2W).
const SCREEN_OF_BOOK = [{ title: v('A Test Story'), movie: v('11'), first: v('2001-03-01T00:00:00Z'), workNames: v('A Test Story|Historia testowa') }];

function standIn(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === 'graphql.anilist.co') {
    const ids: number[] = JSON.parse(String(init?.body ?? '{}')).variables?.ids ?? [];
    return Promise.resolve(json({ data: { Page: { media: ids.map((id) => ANILIST[id]).filter(Boolean) } } }));
  }
  if (url.hostname === 'query.wikidata.org') {
    const query = url.searchParams.get('query') ?? '';
    let bindings: Row[] = [];
    if (/wdt:P648 "OL(2|9)W"/.test(query)) bindings = query.includes('?adapt wdt:P144 ?work') ? SCREEN_OF_BOOK : [];
    else if (query.includes('"11"')) bindings = query.includes('?workNames') ? BOOK_ROWS : query.includes('?adapt != ?x') ? OTHER_ROWS : [];
    // Both seasons are seasons of the one show.
    else if (query.includes('VALUES ?anilist')) bindings = [{ anilist: v('51'), tv: v('61'), own: v('false') }, { anilist: v('52'), tv: v('61'), own: v('false') }];
    else if (query.includes('"61"') && query.includes('SELECT DISTINCT ?anilist')) bindings = [{ anilist: v('51') }, { anilist: v('52') }, { anilist: v('59') }];
    return Promise.resolve(json({ results: { bindings } }));
  }
  if (url.hostname === 'api.themoviedb.org') {
    const path = url.pathname.replace('/3/', '');
    const body = path === 'tv/61' ? ANIME_SHOW : TMDB[path];
    return Promise.resolve(body ? json(body) : json({}, 404));
  }
  if (url.hostname === 'openlibrary.org' && url.pathname === '/search.json') {
    const q = url.searchParams.get('q') ?? '';
    return Promise.resolve(json({ docs: Object.keys(DOCS).filter((olid) => q.includes(`"/works/${olid}"`)).map((olid) => DOCS[olid]) }));
  }
  if (url.hostname === 'openlibrary.org') {
    const body = WORKS[url.pathname.replace('/works/', '').replace('.json', '')];
    return Promise.resolve(body ? json(body) : json({}, 404));
  }
  return Promise.reject(new Error(`unexpected request to ${url.hostname}`));
}

/** Runs `check` with every source replaced by the stand-ins above. */
async function withStandIns(check: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = standIn as typeof fetch;
  // The contact address in the User-Agent is a function secret; these tests run without any.
  const realEnv = Deno.env.get;
  Deno.env.get = () => undefined;
  try {
    await check();
  } finally {
    globalThis.fetch = real;
    Deno.env.get = realEnv;
  }
}
const ASKED = { formats: true, games: true, anime: true, manga: true } as const;
const admitted = () => Promise.resolve(true);
// deno-lint-ignore no-explicit-any
const shape = (links: unknown[]) => links.map((link: any) => [link.kind, link.title, link.year]);

Deno.test('a manga links its anime as the TMDB show once, however many seasons, and an anime TMDB is not tied to as its own entry', () => withStandIns(async () => {
  const { admin, tables } = memoryAdmin();
  tables.media_items.push({ id: '00000000-0000-4000-8000-0000000000a1', kind: 'manga', source: 'anilist', source_id: 'manga:5', title: 'A Test Manga', creators: [] });
  const answer = await alsoAs(admin, { kind: 'book', id: '00000000-0000-4000-8000-0000000000a1', ...ASKED }, admitted, { tmdbKey: 'test-key', igdb: null });
  assertEquals(answer.failed, []);
  assertEquals(shape(answer.links), [['tv', 'A Test Manga', 2014], ['anime', 'A Test Manga: Shorts', 2018]]);
  assertEquals(tables.media_also_as.map((row) => [row.subject, row.version]), [['anilist:manga:5', 4]]);
  // An app that did not say it can draw an anime link gets the show only.
  const older = await alsoAs(admin, { kind: 'book', id: '00000000-0000-4000-8000-0000000000a1', formats: true, games: true }, admitted, { tmdbKey: 'test-key', igdb: null });
  assertEquals(shape(older.links), [['tv', 'A Test Manga', 2014]]);
}));

Deno.test('an anime in the catalog links its manga', () => withStandIns(async () => {
  const store = memoryAdmin();
  store.tables.media_items.push({ id: '00000000-0000-4000-8000-0000000000a2', kind: 'anime', source: 'anilist', source_id: 'anime:51', title: 'A Test Manga', creators: [] });
  const answer = await alsoAs(store.admin, { kind: 'book', id: '00000000-0000-4000-8000-0000000000a2', ...ASKED }, admitted, { tmdbKey: 'test-key', igdb: null });
  assertEquals(shape(answer.links), [['manga', 'A Test Manga', 2010]]);
}));

Deno.test('a show that is an anime links its manga, and not the manga of an anime Wikidata wrongly ties to it', () => withStandIns(async () => {
  const { admin } = memoryAdmin();
  const answer = await alsoAs(admin, { kind: 'tv', tmdbId: 61, ...ASKED }, admitted, { tmdbKey: 'test-key', igdb: null });
  assertEquals(answer.failed, []);
  assertEquals(shape(answer.links), [['manga', 'A Test Manga', 2010]]);
  // An app that did not ask for manga links gets none.
  const older = await alsoAs(admin, { kind: 'tv', tmdbId: 61, formats: true, games: true }, admitted, { tmdbKey: 'test-key', igdb: null });
  assertEquals(older.links, []);
}));

Deno.test('a movie links the book Open Library agrees on (followed to its new id), not the sequel, then its other screen version', async () => {
  await withStandIns(async () => {
    const { admin, tables } = memoryAdmin();
    const answer = await alsoAs(admin, { kind: 'movie', tmdbId: 11, formats: true, games: true }, () => Promise.resolve(true), { tmdbKey: 'test-key', igdb: null });
    assertEquals(answer.failed, []);
    // deno-lint-ignore no-explicit-any
    assertEquals(answer.links.map((link: any) => [link.kind, link.title, link.year]), [
      ['book', 'A Test Story', 1950],
      ['tv', 'A Test Story', 2020],
    ]);
    // The book is held under the id Open Library uses now.
    const book = tables.media_items.find((row) => row.title === 'A Test Story');
    assertEquals(book?.source_id, 'OL9W');
    // Stored, so the next open asks nobody. IGDB is not set up here, so it is an answer without its games.
    assertEquals(tables.media_also_as.map((row) => [row.subject, row.links.length, row.version]), [['tmdb:movie:11', 2, 1]]);
  });
});

Deno.test('a book gets the movies of the Wikidata entry that has its name, and a sequel whose id sits on that entry gets none', async () => {
  await withStandIns(async () => {
    const { admin, tables } = memoryAdmin();
    tables.media_items.push(
      { id: '00000000-0000-4000-8000-0000000000b1', kind: 'book', source: 'openlibrary', source_id: 'OL9W', title: 'A Test Story', creators: [] },
      { id: '00000000-0000-4000-8000-0000000000b2', kind: 'book', source: 'openlibrary', source_id: 'OL2W', title: 'A Test Story Returns', creators: [] },
    );
    const sources = { tmdbKey: 'test-key', igdb: null };
    const novel = await alsoAs(admin, { kind: 'book', id: '00000000-0000-4000-8000-0000000000b1' }, () => Promise.resolve(true), sources);
    // deno-lint-ignore no-explicit-any
    assertEquals(novel.links.map((link: any) => [link.kind, link.title, link.year]), [['movie', 'A Test Story', 2001]]);
    const sequel = await alsoAs(admin, { kind: 'book', id: '00000000-0000-4000-8000-0000000000b2' }, () => Promise.resolve(true), sources);
    assertEquals(sequel, { links: [], failed: [] });
  });
});

