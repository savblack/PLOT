import { assertEquals } from 'jsr:@std/assert@1';
import { countStillUnplaced, exactTitles, plannedSeries, type FindParent, type FindTitles, type Unplaced } from './simklUnplaced.ts';
import series from '../../../packages/core/tests/fixtures/imports/tmdb-episode-series.json' with { type: 'json' };

type Row = Record<string, unknown>;
function fakeDb(history: Row[]) {
  return {
    from() {
      const filters: Array<(row: Row) => boolean> = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters.push(row => row[column] === value); return query; },
        in: (column: string, values: unknown[]) => { filters.push(row => values.includes(row[column])); return query; },
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: history.filter(row => filters.every(test => test(row))), error: null }),
      };
      return query;
    },
  };
}
const USER = 'user-a';
// The TMDB id comes from a recorded TMDB response. The IMDb and TVDB ids are made up.
const ID = series.result.id;
const season: Unplaced = { title: 'Later Season', hint: 'tv', externalIds: { tvdb: '100' } };
const special: Unplaced = { title: 'A Special', hint: 'tv', externalIds: {} };
const film: Unplaced = { title: 'A Film', hint: 'movie', externalIds: { imdb: 'tt0000001' } };
const finds = (answers: Record<string, Array<{ media_type: string; id: number; title?: string }> | null>): FindTitles =>
  (source, id) => Promise.resolve(`${source}:${id}` in answers ? answers[`${source}:${id}`] : []);
const seriesAnswer = { 'tvdb_id:100': [{ media_type: 'tv', id: ID }] };
// deno-lint-ignore no-explicit-any
const run = (history: Row[], items: Unplaced[], find: FindTitles, deadline?: number) => countStillUnplaced(fakeDb(history) as any, USER, items, { find, deadline });

Deno.test('a later season of a series already in history is not counted', async () => {
  assertEquals(await run([{ user_id: USER, tmdb_id: ID, media_type: 'tv' }], [season], finds(seriesAnswer)), 0);
});

Deno.test('a title whose series is not in this account\'s history is counted', async () => {
  assertEquals(await run([], [season], finds(seriesAnswer)), 1);
  assertEquals(await run([{ user_id: 'user-b', tmdb_id: ID, media_type: 'tv' }], [season], finds(seriesAnswer)), 1);
  // The same number as a film is a different title.
  assertEquals(await run([{ user_id: USER, tmdb_id: ID, media_type: 'movie' }], [season], finds(seriesAnswer)), 1);
});

Deno.test('no outside id, or one TMDB does not know, is counted', async () => {
  assertEquals(await run([], [special, film], finds({})), 2);
});

Deno.test('a title TMDB could not be asked about is not counted', async () => {
  assertEquals(await run([], [season, film], finds({ 'tvdb_id:100': null, 'imdb_id:tt0000001': null })), 0);
  // Out of time before the lookup: the same.
  assertEquals(await run([], [season], finds(seriesAnswer), Date.now() - 1), 0);
});

Deno.test('titles past the lookup cap are counted, and no titles is zero', async () => {
  const many = Array.from({ length: 25 }, (_, i) => ({ ...season, title: `Season ${i}` }));
  const history = [{ user_id: USER, tmdb_id: ID, media_type: 'tv' }];
  assertEquals(await run(history, many, finds(seriesAnswer)), 5);
  assertEquals(await run(history, [], finds({})), 0);
});

Deno.test('a planned title is placed only when an outside id names exactly one title of its kind', async () => {
  const named = { media_type: 'tv', id: ID, title: ' The Series ' };
  const find = finds({
    'tvdb_id:100': [named, { media_type: 'movie', id: ID, title: 'A film with the same number' }],
    'tvdb_id:200': [named],
    'imdb_id:tt0000001': [{ media_type: 'tv', id: ID, title: 'Not a film' }],
    'imdb_id:tt0000002': null,
    'tvdb_id:300': [{ media_type: 'tv', id: ID }],
  });
  const out = await exactTitles([
    season,                                                                        // one series among the answers
    { title: 'Another Season', hint: 'tv', externalIds: { tvdb: '200' } },          // the same series again
    film,                                                                          // found, but as the wrong kind
    { title: 'Unreached', hint: 'movie', externalIds: { imdb: 'tt0000002' } },      // TMDB not reached
    { title: 'Nameless', hint: 'tv', externalIds: { tvdb: '300' } },                // no title to save
    special,                                                                       // no outside id
    { title: 'A film by TVDB', hint: 'movie', externalIds: { tvdb: '100' } },       // TMDB does not find films by TVDB id
  ], { find });
  assertEquals(out, { titles: [{ tmdb_id: ID, media_type: 'tv', title: 'The Series' }], placed: 2 });
});

Deno.test('two series under one outside id are not guessed between, and time running out stops the lookups', async () => {
  const two = finds({ 'tvdb_id:100': [{ media_type: 'tv', id: ID, title: 'One' }, { media_type: 'tv', id: ID + 1, title: 'Two' }] });
  assertEquals(await exactTitles([season], { find: two }), { titles: [], placed: 0 });
  let asked = 0;
  const counting: FindTitles = () => { asked += 1; return Promise.resolve([{ media_type: 'tv', id: ID, title: 'One' }]); };
  assertEquals(await exactTitles([season], { find: counting, deadline: Date.now() - 1 }), { titles: [], placed: 0 });
  assertEquals(asked, 0);
});

// Simkl ids here are made up; the TMDB id is the recorded one.
const laterSeason: Unplaced = { title: 'Series Season 2', hint: 'tv', externalIds: {}, simkl: 9001 };
const parents = (answers: Record<number, number | null | undefined>): FindParent => id => Promise.resolve(answers[id]);

Deno.test('a later season with no outside id is not counted when Simkl files it under a series already in history', async () => {
  const none: FindTitles = () => { throw new Error('TMDB is not asked when Simkl names the series'); };
  // deno-lint-ignore no-explicit-any
  const count = (history: Row[], parent: FindParent, find = none) => countStillUnplaced(fakeDb(history) as any, USER, [laterSeason], { find, parent });
  const watched = [{ user_id: USER, tmdb_id: ID, media_type: 'tv' }];
  assertEquals(await count(watched, parents({ 9001: ID })), 0);
  assertEquals(await count([], parents({ 9001: ID })), 1);
  // Simkl could not be asked: nothing is said.
  assertEquals(await count([], parents({ 9001: null })), 0);
  // Simkl names no series, and there is no outside id to fall back on.
  assertEquals(await count(watched, parents({ 9001: undefined })), 1);
});

Deno.test('planned seasons become their series, once, and the rest is handed on', async () => {
  const other: Unplaced = { title: 'Series Season 3', hint: 'tv', externalIds: {}, simkl: 9002 };
  const unknown: Unplaced = { title: 'Unknown Season', hint: 'tv', externalIds: {}, simkl: 9003 };
  const out = await plannedSeries([laterSeason, other, unknown, film, special], parents({ 9001: ID, 9002: ID, 9003: undefined }));
  assertEquals(out, {
    titles: [{ tmdb_id: ID, media_type: 'tv', title: 'Series Season 2', anime: true }],
    rest: [unknown, film, special],
  });
  // Out of time: Simkl is not asked and everything is handed on.
  const never: FindParent = () => { throw new Error('asked'); };
  assertEquals(await plannedSeries([laterSeason], never, Date.now() - 1), { titles: [], rest: [laterSeason] });
});
