import { assertEquals } from 'jsr:@std/assert@1';
import { countStillUnplaced, type FindTitles, type Unplaced } from './simklUnplaced.ts';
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
const finds = (answers: Record<string, Array<{ media_type: string; id: number }> | null>): FindTitles =>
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
