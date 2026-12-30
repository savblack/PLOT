// Same-day episode alerts: when an episode dated today is certainly out.
import { assertEquals } from 'jsr:@std/assert@1';
import {
  BATCH_MIN_EPISODES, batchService, eveningRegions, eveningReleasedBy, eveningShow, regionsCarrying, releasedBy, releaseInstant, sameDayBlock, sameDayService, seasonAiringOn,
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

Deno.test('the evening run takes a show only when every network is one evening service\'s own', () => {
  assertEquals(eveningShow(show(['Disney+'])), true);
  assertEquals(eveningShow(show(['Disney+'], 'Miniseries')), true);
  // Hulu's FX shows come out at 9 p.m. Pacific, after the evening run.
  assertEquals(eveningShow(show(['Hulu', 'Disney+'])), false);
  assertEquals(eveningShow(show(['Hulu'])), false);
  // Two services at once is neither's schedule.
  assertEquals(eveningShow(show(['HBO', 'Disney+'])), false);
  assertEquals(eveningShow(show(['Disney+ Hotstar'])), false);
  assertEquals(eveningShow(show(['Disney+'], 'Reality', ['Reality'])), false);
  assertEquals(eveningShow(show(['HBO'])), true);
  // TMDB lists the renamed service more than once for one show.
  assertEquals(eveningShow(show(['Max', 'HBO Max'])), true);
  assertEquals(eveningShow(show(['HBO Max', 'Max', 'HBO Max'])), true);
  // Someone else's schedule.
  assertEquals(eveningShow(show(['HBO', 'BBC One'])), false);
  assertEquals(eveningShow(show(['Crave'])), false);
  assertEquals(eveningShow(show(['Cinemax'])), false);
  assertEquals(eveningShow(show(['Netflix'])), false);
  // Talk, news and reality go out live or cannot be told from live.
  assertEquals(eveningShow(show(['HBO'], 'News', ['Talk', 'Comedy', 'News'])), false);
  assertEquals(eveningShow(show(['HBO'], 'Reality', ['Documentary', 'Reality'])), false);
  assertEquals(eveningShow(show(['HBO'], 'Documentary', ['Documentary'])), true);
  assertEquals(eveningShow(show([])), false);
  assertEquals(eveningShow(null), false);
  assertEquals(eveningShow({ networks: [{ name: 'HBO' }, {}], type: 'Scripted' }), false);
  // The morning rule still leaves HBO alone.
  assertEquals(sameDayService(show(['HBO'])), null);
});

Deno.test('an HBO episode is out from 11:15 p.m. US Eastern on its date', () => {
  // Winter: 11:15 p.m. EST is 04:15 UTC the next day. The run is at 04:30 UTC.
  assertEquals(eveningReleasedBy('2026-12-29', new Date('2026-12-30T04:30:00Z')), true);
  assertEquals(eveningReleasedBy('2026-12-29', new Date('2026-12-30T04:15:00Z')), true);
  assertEquals(eveningReleasedBy('2026-12-29', new Date('2026-12-30T04:14:00Z')), false);
  // The daily run that morning must not announce it.
  assertEquals(eveningReleasedBy('2026-12-29', new Date('2026-12-29T10:00:00Z')), false);
  // Summer: 11:15 p.m. EDT is 03:15 UTC.
  assertEquals(eveningReleasedBy('2026-07-12', new Date('2026-07-13T03:14:00Z')), false);
  assertEquals(eveningReleasedBy('2026-07-12', new Date('2026-07-13T03:15:00Z')), true);
  assertEquals(eveningReleasedBy('soon', new Date('2026-07-13T03:15:00Z')), false);
});

Deno.test('the evening run reaches only the US and Australia, and only where the service itself has the show', () => {
  const hbo = (providers: unknown) => ({ ...show(['HBO']), 'watch/providers': providers });
  const disney = (providers: unknown) => ({ ...show(['Disney+']), 'watch/providers': providers });
  const providers = {
    results: {
      US: { flatrate: [{ provider_name: 'HBO Max Amazon Channel' }, { provider_name: 'HBO Max' }] },
      AU: { flatrate: [{ provider_name: 'Foxtel Now' }, { provider_name: 'HBO Max' }] },
      // Carried, but the release time there has not been checked.
      NL: { flatrate: [{ provider_name: 'HBO Max' }] },
    },
  };
  assertEquals([...eveningRegions(hbo(providers))].sort(), ['AU', 'US']);
  // Licensed to another service in Australia: those followers wait for the next day.
  assertEquals([...eveningRegions(hbo({ results: { US: { flatrate: [{ provider_name: 'HBO Max' }] }, AU: { flatrate: [{ provider_name: 'Stan' }] } } }))], ['US']);
  // A resold channel alone is not the service releasing at its own time.
  assertEquals([...eveningRegions(hbo({ results: { US: { flatrate: [{ provider_name: 'HBO Max Amazon Channel' }] } } }))], []);
  assertEquals([...eveningRegions(hbo(null))], []);
  // Each show is matched to its own service, never the other one.
  const both = { results: { US: { flatrate: [{ provider_name: 'Disney Plus' }, { provider_name: 'Hulu' }] }, AU: { flatrate: [{ provider_name: 'Disney Plus' }, { provider_name: 'HBO Max' }] } } };
  assertEquals([...eveningRegions(disney(both))].sort(), ['AU', 'US']);
  assertEquals([...eveningRegions(hbo(both))], ['AU']);
  // Not an evening show at all.
  assertEquals([...eveningRegions({ ...show(['Netflix']), 'watch/providers': both })], []);
  assertEquals([...eveningRegions(null)], []);
});

Deno.test('a reality show has a release rule only as a batch, on the same three services', () => {
  assertEquals(batchService(show(['Netflix'], 'Reality', ['Reality'])), 'netflix');
  assertEquals(batchService(show(['Prime Video'], 'Reality', ['Reality', 'Comedy'])), 'prime');
  // Always-on kinds are sameDayService's, not this one's.
  assertEquals(batchService(show(['Netflix'])), null);
  assertEquals(sameDayService(show(['Netflix'], 'Reality', ['Reality'])), null);
  // A daily show TMDB types Reality but files under Talk; other services; broadcasts.
  assertEquals(batchService(show(['Netflix'], 'Reality', ['Talk'])), null);
  assertEquals(batchService(show(['Hulu'], 'Reality', ['Reality'])), null);
  assertEquals(batchService(show(['ABC', 'Disney+'], 'Reality', ['Reality'])), null);
  assertEquals(batchService(show(['Netflix'], 'Talk Show', ['Talk'])), null);
  // The caller compares a date's block with this: one live episode a day never reaches it.
  assertEquals(BATCH_MIN_EPISODES, 2);
  assertEquals(sameDayBlock(2, [ep(3, '2026-12-30')], '2026-12-30')?.count, 1);
  assertEquals(sameDayBlock(2, [ep(6, '2026-12-30'), ep(7, '2026-12-30')], '2026-12-30')?.count, 2);
});
