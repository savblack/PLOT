import { assertEquals } from 'jsr:@std/assert@1';
import { buildFeedEvents, type FeedSources } from './calendarFeedEvents.ts';
import { slimShow, type SeasonResult, type ShowResult } from './calendarSeasons.ts';

// The ids below are stand-ins, never sent to TMDB: every lookup is scripted.
const TODAY = '2027-01-10';
const NONE: FeedSources = { watchlist: [], watching: [], reminders: [] };

function tmdb(shows: Record<number, unknown>, seasons: Record<string, Array<Record<string, unknown>> | 'fail'>) {
  const asked: string[] = [];
  return {
    asked,
    fetchShow: (id: number): Promise<ShowResult> => {
      asked.push(`show:${id}`);
      return Promise.resolve(id in shows ? { ok: true, show: slimShow(shows[id]) } : { ok: false });
    },
    fetchSeason: (id: number, season: number): Promise<SeasonResult> => {
      asked.push(`season:${id}:${season}`);
      const found = seasons[`${id}:${season}`];
      if (!found || found === 'fail') return Promise.resolve({ ok: false });
      return Promise.resolve({ ok: true, episodes: found as never });
    },
  };
}

Deno.test('a saved movie gets its theater date and its streaming date', async () => {
  const { events } = await buildFeedEvents({
    sources: { ...NONE, watchlist: [{ tmdb_id: -1, media_type: 'movie', title: 'Paper Lanterns', release_date: '2027-02-01', streaming_date: '2027-03-15' }] },
    today: TODAY,
    ...tmdb({}, {}),
  });
  assertEquals(events, [
    { date: '2027-02-01', type: 'cinema', summary: 'Paper Lanterns', description: 'Theaters', uid: 'plot-cinema--1-2027-02-01@plot.tv' },
    { date: '2027-03-15', type: 'streaming', summary: 'Paper Lanterns', description: 'Streaming', uid: 'plot-streaming--1-2027-03-15@plot.tv' },
  ]);
});

Deno.test('a saved show that has not been started gets its upcoming episodes', async () => {
  const lookups = tmdb(
    { [-2]: { next_episode_to_air: { season_number: 3 }, number_of_seasons: 3 } },
    { '-2:3': [
      { season_number: 3, episode_number: 1, air_date: '2027-01-03', name: 'Already out' },
      { season_number: 3, episode_number: 2, air_date: '2027-01-17', name: 'Next week' },
    ] },
  );
  const { events, shows, failed } = await buildFeedEvents({
    sources: { ...NONE, watchlist: [{ tmdb_id: -2, media_type: 'tv', title: 'Hollow Hours', release_date: '2024-05-01', streaming_date: null }] },
    today: TODAY,
    ...lookups,
  });
  assertEquals(events, [
    { date: '2027-01-17', type: 'episode', summary: 'Hollow Hours S03E02', description: 'Next week', uid: 'plot-episode--2-S03E02@plot.tv' },
  ]);
  assertEquals([shows, failed], [1, 0]);
});

Deno.test('a viewer on an older season still gets the season that airs next', async () => {
  const lookups = tmdb(
    { [-3]: { next_episode_to_air: { season_number: 6 }, seasons: [{ season_number: 5, episode_count: 10 }] } },
    {
      '-3:5': [{ season_number: 5, episode_number: 4, air_date: '2026-03-01', name: 'Old' }],
      '-3:6': [{ season_number: 6, episode_number: 7, air_date: '2027-01-20', name: 'New' }],
    },
  );
  const { events } = await buildFeedEvents({
    sources: { ...NONE, watching: [{ tmdb_id: -3, title: 'Corner Store', current_season: 5, current_episode: 4 }] },
    today: TODAY,
    ...lookups,
  });
  assertEquals(events.map((e) => [e.date, e.summary, e.uid]), [['2027-01-20', 'Corner Store S06E07', 'plot-episode--3-S06E07@plot.tv']]);
});

Deno.test('a TV guide reminder keeps its channel and time', async () => {
  const { events } = await buildFeedEvents({
    sources: { ...NONE, reminders: [{ tvmaze_ep_id: 77, show_name: 'Late Edition', network_name: 'Channel 9', air_date: '2027-01-12', air_time: '20:30' }] },
    today: TODAY,
    ...tmdb({}, {}),
  });
  assertEquals(events, [
    { date: '2027-01-12', type: 'reminder', summary: 'Late Edition', description: 'Channel 9 · 20:30', uid: 'plot-reminder-77-2027-01-12@plot.tv' },
  ]);
});

Deno.test('a show TMDB could not answer for is counted, not served as "no episodes"', async () => {
  const lookups = tmdb({ [-4]: {} }, { '-4:1': 'fail' });
  const { events, shows, failed } = await buildFeedEvents({
    sources: { ...NONE, watching: [{ tmdb_id: -4, title: 'Static', current_season: 1, current_episode: 1 }] },
    today: TODAY,
    ...lookups,
  });
  assertEquals(events, []);
  assertEquals([shows, failed], [1, 1]);
});

Deno.test('a show on the watchlist and in progress is one show, and lookups stop once the feed will be refused', async () => {
  const watching = Array.from({ length: 30 }, (_, i) => ({ tmdb_id: -(100 + i), title: `Show ${i}`, current_season: 1, current_episode: 1 }));
  const lookups = tmdb({}, {});
  const { shows, failed } = await buildFeedEvents({
    sources: { ...NONE, watching, watchlist: [{ tmdb_id: -100, media_type: 'tv', title: 'Show 0', release_date: null, streaming_date: null }] },
    today: TODAY,
    ...lookups,
    concurrency: 2,
  });
  assertEquals(shows, 30);
  // Three failed shows out of thirty is enough to refuse; the rest are not asked about.
  assertEquals(failed >= 3, true);
  assertEquals(lookups.asked.length < 20, true);
});
