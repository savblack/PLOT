// Same-day episode alerts: when an episode dated today is certainly out.
import { assertEquals } from 'jsr:@std/assert@1';
import {
  regionsCarrying, releasedBy, releaseInstant, sameDayBlock, sameDayService, seasonAiringOn,
} from './episodeSameDay.ts';
import type { TmdbEpisode } from './newEpisodeAired.ts';

const ep = (episode_number: number, air_date: string | null, season_number = 2): TmdbEpisode =>
  ({ season_number, episode_number, air_date });

const show = (networks: string[], type: string | null = 'Scripted', genres: string[] = ['Drama']) =>
  ({ networks: networks.map(name => ({ name })), type, genres: genres.map(name => ({ name })) });

Deno.test('only a show with one network, and a known one, has a release rule', () => {
  assertEquals(sameDayService(show(['Netflix'])), 'netflix');
  assertEquals(sameDayService(show(['Apple TV'])), 'apple');
  assertEquals(sameDayService(show(['Apple TV+'])), 'apple');
  assertEquals(sameDayService(show(['Prime Video'])), 'prime');
  // A second network means a broadcast somewhere: the streaming time is not the rule's.
  assertEquals(sameDayService(show(['Netflix', 'La 1'])), null);
  assertEquals(sameDayService(show(['NBC', 'Peacock'])), null);
  // US-evening and unverified services stay next-day.
  for (const name of ['HBO', 'HBO Max', 'Max', 'Disney+', 'Hulu', 'Paramount+', 'Paramount+ with Showtime', 'Peacock', 'Stan', 'Binge', 'Netflix Kids']) {
    assertEquals(sameDayService(show([name])), null, name);
  }
  assertEquals(sameDayService(show([])), null);
  assertEquals(sameDayService(null), null);
  assertEquals(sameDayService({ networks: [{}], type: 'Scripted' }), null);
});

Deno.test('live events, sport and talk shows keep the next-day alert', () => {
  assertEquals(sameDayService(show(['Netflix'], 'Miniseries')), 'netflix');
  assertEquals(sameDayService(show(['Netflix'], 'Documentary', ['Documentary'])), 'netflix');
  // TMDB types a live tennis event, and pre-recorded reality, the same way.
  assertEquals(sameDayService(show(['Netflix'], 'Reality', ['Reality'])), null);
  assertEquals(sameDayService(show(['Netflix'], 'Talk Show', ['Comedy', 'Talk'])), null);
  assertEquals(sameDayService(show(['Netflix'], 'News', ['Crime', 'Talk'])), null);
  assertEquals(sameDayService(show(['Netflix'], 'Scripted', ['Comedy', 'Talk'])), null);
  assertEquals(sameDayService(show(['Netflix'], 'Scripted', ['News'])), null);
  // No type on the record: not vouched for.
  assertEquals(sameDayService(show(['Netflix'], null)), null);
});

Deno.test('the release moment is midnight US Pacific, winter and summer', () => {
  assertEquals(releaseInstant('2026-12-30')?.toISOString(), '2026-12-30T08:00:00.000Z');
  assertEquals(releaseInstant('2026-07-15')?.toISOString(), '2026-07-15T07:00:00.000Z');
  // The days the US clocks change (8 March and 1 November 2026): midnight is still on the old offset.
  assertEquals(releaseInstant('2026-03-08')?.toISOString(), '2026-03-08T08:00:00.000Z');
  assertEquals(releaseInstant('2026-03-09')?.toISOString(), '2026-03-09T07:00:00.000Z');
  assertEquals(releaseInstant('2026-11-01')?.toISOString(), '2026-11-01T07:00:00.000Z');
  assertEquals(releaseInstant('2026-11-02')?.toISOString(), '2026-11-02T08:00:00.000Z');
  assertEquals(releaseInstant('soon'), null);
});

Deno.test('an episode is out only after the release moment plus the margin', () => {
  // The 10:00 UTC run, in winter: two hours after an 08:00 UTC release.
  assertEquals(releasedBy('2026-12-30', new Date('2026-12-30T10:00:00Z')), true);
  // A run by hand earlier in the UTC day must not announce it.
  assertEquals(releasedBy('2026-12-30', new Date('2026-12-30T03:00:00Z')), false);
  assertEquals(releasedBy('2026-12-30', new Date('2026-12-30T08:30:00Z')), false);
  assertEquals(releasedBy('2026-12-30', new Date('2026-12-30T08:45:00Z')), true);
  // Tomorrow's episode is never out.
  assertEquals(releasedBy('2026-12-31', new Date('2026-12-30T09:00:00Z')), false);
});

Deno.test('a country counts only when the service is listed there to stream', () => {
  const providers = {
    results: {
      US: { flatrate: [{ provider_name: 'Netflix' }, { provider_name: 'Netflix Standard with Ads' }] },
      AU: { flatrate: [{ provider_name: 'Netflix Standard with Ads' }] },
      GB: { flatrate: [{ provider_name: 'Sky Go' }], buy: [{ provider_name: 'Netflix' }] },
      DE: {},
    },
  };
  assertEquals([...regionsCarrying(providers, 'netflix')].sort(), ['AU', 'US']);
  assertEquals([...regionsCarrying(providers, 'apple')], []);
  // A resold channel is not the service itself releasing at its own time.
  assertEquals([...regionsCarrying({ results: { US: { flatrate: [{ provider_name: 'Apple TV Amazon Channel' }] } } }, 'apple')], []);
  assertEquals([...regionsCarrying({ results: { AU: { flatrate: [{ provider_name: 'Apple TV+' }] } } }, 'apple')], ['AU']);
  assertEquals([...regionsCarrying({ results: { AU: { flatrate: [{ provider_name: 'Amazon Prime Video with Ads' }] } } }, 'prime')], ['AU']);
  assertEquals([...regionsCarrying(null, 'netflix')], []);
  assertEquals([...regionsCarrying({}, 'netflix')], []);
});

Deno.test('today\'s episode is found whether TMDB calls it last or next', () => {
  const today = '2026-12-30';
  assertEquals(seasonAiringOn(ep(4, '2026-12-23'), ep(5, today), today), 2);
  assertEquals(seasonAiringOn(ep(5, today), ep(6, '2027-01-06'), today), 2);
  assertEquals(seasonAiringOn(ep(8, '2025-02-18', 2), ep(1, today, 3), today), 3);
  assertEquals(seasonAiringOn(ep(4, '2026-12-23'), ep(5, '2026-12-31'), today), null);
  assertEquals(seasonAiringOn(null, null, today), null);
});

Deno.test('a same-day drop of several episodes is one block', () => {
  const today = '2026-12-30';
  assertEquals(sameDayBlock(2, [ep(4, '2026-12-23'), ep(5, today), ep(6, '2027-01-06')], today),
    { airDate: today, season: 2, firstEpisode: 5, count: 1 });
  assertEquals(sameDayBlock(3, [ep(1, today, 3), ep(2, today, 3), ep(3, today, 3), ep(4, '2027-01-06', 3)], today),
    { airDate: today, season: 3, firstEpisode: 1, count: 3 });
  assertEquals(sameDayBlock(2, [ep(4, '2026-12-23'), ep(5, null)], today), null);
  assertEquals(sameDayBlock(2, undefined, today), null);
});
