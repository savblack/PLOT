// A person's feed is only rewritten when every lookup it is built from was
// answered. An unanswered one (timeout, outage, out of time) must leave the
// person as they were, never store "nothing out".
import { assertEquals } from 'jsr:@std/assert@1';
import { feedComplete } from './peopleFeedJob.ts';

const entry = (ok: boolean, films: number[], shows: number[]) => ({
  ok, candidates: { films: films.map(tmdbId => ({ tmdbId })), shows: shows.map(tmdbId => ({ tmdbId })) },
});
const unknown = (films: number[] = [], shows: number[] = []) => ({ films: new Set(films), shows: new Set(shows) });

Deno.test('complete when the credits loaded and nothing they name is unknown', () => {
  assertEquals(feedComplete(entry(true, [1, 2], [3]), unknown()), true);
  assertEquals(feedComplete(entry(true, [], []), unknown([9], [9])), true);
});

Deno.test('not complete when the credits did not load', () => {
  assertEquals(feedComplete(entry(false, [], []), unknown()), false);
});

Deno.test('not complete when one of their films or shows could not be read', () => {
  assertEquals(feedComplete(entry(true, [1, 2], [3]), unknown([2])), false);
  assertEquals(feedComplete(entry(true, [1, 2], [3]), unknown([], [3])), false);
  // A film id and a show id are different things even when the number matches.
  assertEquals(feedComplete(entry(true, [1], [3]), unknown([3], [1])), true);
});
