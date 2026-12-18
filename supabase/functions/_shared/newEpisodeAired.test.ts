// Which episode the daily run announces. The back-to-back case is the one that
// used to be skipped: TMDB's "last aired" was already the next day's episode.
import { assertEquals } from 'jsr:@std/assert@1';
import {
  airedBlock, airedLookup, previousSeasonBlock, seasonBeganAfter, type TmdbEpisode,
} from './newEpisodeAired.ts';

// The run on 2026-12-18 announces the 16th and 17th.
const SINCE = '2026-12-16';
const UNTIL = '2026-12-17';
const ep = (episode_number: number, air_date: string | null, season_number = 3): TmdbEpisode =>
  ({ season_number, episode_number, air_date });

Deno.test('nothing recent: no lookup', () => {
  assertEquals(airedLookup(ep(4, '2026-12-10'), SINCE, UNTIL), { kind: 'none' });
  assertEquals(airedLookup(null, SINCE, UNTIL), { kind: 'none' });
  assertEquals(airedLookup(ep(4, null), SINCE, UNTIL), { kind: 'none' });
});

Deno.test('a premiere in the window needs no season list', () => {
  assertEquals(airedLookup(ep(1, '2026-12-17'), SINCE, UNTIL),
    { kind: 'single', block: { airDate: '2026-12-17', season: 3, firstEpisode: 1, count: 1 } });
});

Deno.test('a premiere dated today is not out yet', () => {
  // A first season: nothing can sit before it. (A later season's premiere asks
  // for the season before; see the finale tests below.)
  assertEquals(airedLookup(ep(1, '2026-12-18', 1), SINCE, UNTIL), { kind: 'none' });
});

Deno.test('a later episode in the window asks for the season, to widen a same-day drop', () => {
  assertEquals(airedLookup(ep(8, '2026-12-17'), SINCE, UNTIL), { kind: 'season', seasonNumber: 3 });
});

Deno.test('an episode dated today asks for the season, because yesterday may hold one', () => {
  assertEquals(airedLookup(ep(8, '2026-12-18'), SINCE, UNTIL), { kind: 'season', seasonNumber: 3 });
});

Deno.test('a weekly episode is one row', () => {
  const season = [ep(6, '2026-12-03'), ep(7, '2026-12-10'), ep(8, '2026-12-17'), ep(9, '2026-12-24')];
  assertEquals(airedBlock(ep(8, '2026-12-17'), season, SINCE, UNTIL),
    { airDate: '2026-12-17', season: 3, firstEpisode: 8, count: 1 });
});

Deno.test('a same-day drop is one block from its first episode', () => {
  const season = [ep(1, '2026-12-17'), ep(2, '2026-12-17'), ep(3, '2026-12-17')];
  assertEquals(airedBlock(ep(3, '2026-12-17'), season, SINCE, UNTIL),
    { airDate: '2026-12-17', season: 3, firstEpisode: 1, count: 3 });
});

Deno.test('back-to-back days: yesterday is announced though TMDB already names today', () => {
  const season = [ep(5, '2026-12-16'), ep(6, '2026-12-17'), ep(7, '2026-12-18'), ep(8, '2026-12-19')];
  assertEquals(airedBlock(ep(7, '2026-12-18'), season, SINCE, UNTIL),
    { airDate: '2026-12-17', season: 3, firstEpisode: 6, count: 1 });
});

Deno.test('an episode dated today with nothing before it in the window is not announced', () => {
  const season = [ep(6, '2026-12-11'), ep(7, '2026-12-18')];
  assertEquals(airedBlock(ep(7, '2026-12-18'), season, SINCE, UNTIL), null);
});

Deno.test('scheduled episodes after the last aired one are ignored', () => {
  // TMDB says episode 5 (the 10th) was the last to air; a mis-dated later row must not count.
  const season = [ep(5, '2026-12-10'), ep(6, '2026-12-17')];
  assertEquals(airedBlock(ep(5, '2026-12-10'), season, SINCE, UNTIL), null);
});

Deno.test('a season list that did not load falls back to the show record', () => {
  assertEquals(airedBlock(ep(8, '2026-12-17'), [], SINCE, UNTIL),
    { airDate: '2026-12-17', season: 3, firstEpisode: 8, count: 1 });
  assertEquals(airedBlock(ep(8, '2026-12-18'), undefined, SINCE, UNTIL), null);
});

// A finale one night and the next season's premiere the night after.

Deno.test('a new season opening today asks for the season before it', () => {
  assertEquals(airedLookup(ep(1, '2026-12-18', 4), SINCE, UNTIL), { kind: 'previous', seasonNumber: 3 });
});

Deno.test('a first season opening today has no season before it', () => {
  assertEquals(airedLookup(ep(1, '2026-12-18', 1), SINCE, UNTIL), { kind: 'none' });
});

Deno.test('yesterday\'s finale is announced though TMDB already names the premiere', () => {
  const finaleSeason = [ep(9, '2026-12-10'), ep(10, '2026-12-17')];
  assertEquals(previousSeasonBlock(3, finaleSeason, SINCE, UNTIL),
    { airDate: '2026-12-17', season: 3, firstEpisode: 10, count: 1 });
});

Deno.test('a season that ended long ago announces nothing', () => {
  assertEquals(previousSeasonBlock(3, [ep(9, '2026-05-01'), ep(10, '2026-05-08')], SINCE, UNTIL), null);
  assertEquals(previousSeasonBlock(3, [], SINCE, UNTIL), null);
  assertEquals(previousSeasonBlock(3, undefined, SINCE, UNTIL), null);
});

Deno.test('a two-episode premiere today still looks at the season before', () => {
  const premiere = [ep(1, '2026-12-18', 4), ep(2, '2026-12-18', 4), ep(3, '2026-12-25', 4)];
  assertEquals(seasonBeganAfter(ep(2, '2026-12-18', 4), premiere, UNTIL), true);
});

Deno.test('a season already under way does not look back a season', () => {
  const season = [ep(5, '2026-12-11', 4), ep(6, '2026-12-18', 4)];
  assertEquals(seasonBeganAfter(ep(6, '2026-12-18', 4), season, UNTIL), false);
  // In the window, a first season, or a list that did not load: no.
  assertEquals(seasonBeganAfter(ep(2, '2026-12-17', 4), [ep(1, '2026-12-17', 4), ep(2, '2026-12-17', 4)], UNTIL), false);
  assertEquals(seasonBeganAfter(ep(2, '2026-12-18', 1), [ep(1, '2026-12-18', 1), ep(2, '2026-12-18', 1)], UNTIL), false);
  assertEquals(seasonBeganAfter(ep(2, '2026-12-18', 4), [], UNTIL), false);
});
