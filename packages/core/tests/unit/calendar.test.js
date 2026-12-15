import assert from 'node:assert/strict';
import test from 'node:test';

import {
  msUntilNextLocalMidnight,
  buildWatchlistMovieCalendarEvents,
  buildWatchlistCalendarSignature,
  buildWatchingCalendarSignature,
  buildReminderCalendarSignature,
  getCalendarRelativeLabel,
  buildCalendarEvents,
  filterCalendarEvents,
  groupCalendarEventsByDay,
  groupCalendarDaysByMonth,
  describeCalendarEvent,
  calendarEventMeta,
  calendarEventBehind,
} from '../../calendar.js';

test('msUntilNextLocalMidnight returns a full day from local midnight', () => {
  assert.equal(msUntilNextLocalMidnight(new Date(2024, 0, 15, 0, 0, 0, 0)), 86400000);
});

test('msUntilNextLocalMidnight returns 1ms from one millisecond before midnight', () => {
  assert.equal(msUntilNextLocalMidnight(new Date(2024, 0, 15, 23, 59, 59, 999)), 1);
});

test('msUntilNextLocalMidnight returns half a day from local noon', () => {
  assert.equal(msUntilNextLocalMidnight(new Date(2024, 0, 15, 12, 0, 0, 0)), 43200000);
});

const today = '2024-06-15';

test('buildWatchlistMovieCalendarEvents returns nothing for a tv item', () => {
  assert.deepEqual(buildWatchlistMovieCalendarEvents({ media_type: 'tv', release_date: '2024-07-01' }, today), []);
});

test('buildWatchlistMovieCalendarEvents returns nothing when there is no release or streaming date', () => {
  assert.deepEqual(buildWatchlistMovieCalendarEvents({ media_type: 'movie' }, today), []);
});

test('buildWatchlistMovieCalendarEvents returns nothing once both dates are in the past', () => {
  const item = { media_type: 'movie', release_date: '2024-01-01', streaming_date: '2024-01-02' };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), []);
});

test('buildWatchlistMovieCalendarEvents emits a single streaming event when only streaming is upcoming', () => {
  const item = { media_type: 'movie', release_date: '2024-01-01', streaming_date: '2024-07-01' };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), [
    { date: '2024-07-01', type: 'streaming', label: 'Streaming', item },
  ]);
});

test('buildWatchlistMovieCalendarEvents emits a single same-day event when release and streaming coincide', () => {
  const item = { media_type: 'movie', release_date: '2024-07-01', streaming_date: '2024-07-01' };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), [
    { date: '2024-07-01', type: 'streaming', label: 'Streaming', item },
  ]);
});

test('buildWatchlistMovieCalendarEvents emits a cinema event plus a later separate streaming event', () => {
  const item = { media_type: 'movie', release_date: '2024-07-01', streaming_date: '2024-08-01' };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), [
    { date: '2024-07-01', type: 'cinema', label: 'Theaters', item },
    { date: '2024-08-01', type: 'streaming', label: 'Streaming', item },
  ]);
});

test('buildWatchlistMovieCalendarEvents labels a release date with no known streaming date at all as "cinema"', () => {
  // Compare with the case above: knowing about a *later* streaming date makes
  // the release-date event "cinema", and not knowing about one at all should
  // too — a bare release_date with no streaming_date is the one case that
  // most needs a "Theaters" label, since nothing else marks it as a theatrical
  // date rather than a streaming one.
  const item = { media_type: 'movie', release_date: '2024-07-01' };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), [
    { date: '2024-07-01', type: 'cinema', label: 'Theaters', item },
  ]);
});

test('buildWatchlistMovieCalendarEvents treats a release date equal to today as upcoming', () => {
  const item = { media_type: 'movie', release_date: today };
  assert.deepEqual(buildWatchlistMovieCalendarEvents(item, today), [
    { date: today, type: 'cinema', label: 'Theaters', item },
  ]);
});

test('buildWatchlistCalendarSignature is stable regardless of input order and does not mutate the input', () => {
  const a = { tmdb_id: 1, media_type: 'movie', title: 'B' };
  const b = { tmdb_id: 2, media_type: 'movie', name: 'A' };
  const arr = [b, a];

  const sig1 = buildWatchlistCalendarSignature([a, b]);
  const sig2 = buildWatchlistCalendarSignature(arr);

  assert.equal(sig1, sig2);
  assert.deepEqual(arr, [b, a]);
});

test('buildWatchlistCalendarSignature defaults to an empty signature with no items', () => {
  assert.equal(buildWatchlistCalendarSignature(), '');
});

test('buildWatchlistCalendarSignature prefers title over name and fills missing fields with empty strings', () => {
  const sig = buildWatchlistCalendarSignature([{ tmdb_id: 1, media_type: 'movie', title: 'B', name: 'Ignored' }]);
  assert.equal(sig, '1|movie|B|||');
});

test('buildWatchingCalendarSignature encodes season/episode progress fields', () => {
  const sig = buildWatchingCalendarSignature([{ tmdb_id: 3, current_season: 1, current_episode: 2, title: 'X' }]);
  assert.equal(sig, '3|1|2|X|');
});

test('buildWatchingCalendarSignature defaults to an empty signature with no items', () => {
  assert.equal(buildWatchingCalendarSignature(), '');
});

test('buildReminderCalendarSignature encodes episode air fields', () => {
  const sig = buildReminderCalendarSignature([
    { tvmaze_ep_id: 9, show_name: 'Y', network_name: 'NBC', air_date: '2024-06-15', air_time: '20:00' },
  ]);
  assert.equal(sig, '9|Y|NBC|2024-06-15|20:00');
});

test('buildReminderCalendarSignature defaults to an empty signature with no items', () => {
  assert.equal(buildReminderCalendarSignature(), '');
});

test('getCalendarRelativeLabel recognizes today, tomorrow, and yesterday', () => {
  assert.equal(getCalendarRelativeLabel('2024-06-15', '2024-06-15'), 'Today');
  assert.equal(getCalendarRelativeLabel('2024-06-16', '2024-06-15'), 'Tomorrow');
  assert.equal(getCalendarRelativeLabel('2024-06-14', '2024-06-15'), 'Yesterday');
});

test('getCalendarRelativeLabel formats any other date as a weekday/month/day string', () => {
  assert.equal(getCalendarRelativeLabel('2024-06-20', '2024-06-15'), 'Thursday, Jun 20');
  assert.equal(getCalendarRelativeLabel('2024-06-10', '2024-06-15'), 'Monday, Jun 10');
});

/* ── buildCalendarEvents ──────────────────────────────────────────────────
   The derivation both apps now share. Mobile used to re-derive all of this in
   useCalendarEvents.ts and disagreed on every rule asserted below, so these
   cases are written against the divergences rather than the happy path.
   Fetchers are injected, so none of this touches the network. */

const TODAY = '2026-08-12';

function fakeFetchers({ details = {}, seasons = {} } = {}) {
  return {
    fetchTvDetails: async (id) => details[id] ?? null,
    fetchSeason:    async (id, season) => seasons[`${id}:${season}`] ?? null,
  };
}

test('buildCalendarEvents keeps one row for a same-day batch and records where it ends', async () => {
  // A made-up show (negative id) that drops three episodes on one day, then one a week later.
  const events = await buildCalendarEvents({
    watchlist: [{ tmdb_id: -41, media_type: 'tv', title: 'Batch Show' }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: { [-41]: { next_episode_to_air: { season_number: 1 } } },
      seasons: { '-41:1': { episodes: [
        { season_number: 1, episode_number: 9, air_date: '2026-08-14', name: 'Nine' },
        { season_number: 1, episode_number: 10, air_date: '2026-08-14', name: 'Ten' },
        { season_number: 1, episode_number: 11, air_date: '2026-08-14', name: 'Eleven' },
        { season_number: 1, episode_number: 12, air_date: '2026-08-21', name: 'Twelve' },
      ] } },
    }),
  });
  assert.deepEqual(events.map(e => [e.date, e.label, e.lastEpisode ?? null]), [
    ['2026-08-14', 'S01E09-E11', 11],
    ['2026-08-21', 'S01E12', null],
  ]);
  assert.equal(describeCalendarEvent(events[0]), 'S01E09-E11');
  assert.equal(describeCalendarEvent(events[1]), 'S01E12 · Twelve');
});

test('buildCalendarEvents drops releases that already happened', async () => {
  const events = await buildCalendarEvents({
    watchlist: [
      { tmdb_id: 1, media_type: 'movie', title: 'Past',   release_date: '2026-08-01' },
      { tmdb_id: 2, media_type: 'movie', title: 'Future', release_date: '2026-09-01' },
    ],
    todayStr: TODAY,
    ...fakeFetchers(),
  });

  assert.deepEqual(events.map(e => e.item.title), ['Future']);
});

test('buildCalendarEvents collapses a same-day release and streaming date into one Streaming event', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{
      tmdb_id: 3, media_type: 'movie', title: 'Day And Date',
      release_date: '2026-09-01', streaming_date: '2026-09-01',
    }],
    todayStr: TODAY,
    ...fakeFetchers(),
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'streaming');
  assert.equal(events[0].label, 'Streaming');
});

test('buildCalendarEvents labels a cinema window Theaters and keeps the later streaming date', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{
      tmdb_id: 4, media_type: 'movie', title: 'Theatrical',
      release_date: '2026-09-01', streaming_date: '2026-11-01',
    }],
    todayStr: TODAY,
    ...fakeFetchers(),
  });

  assert.deepEqual(
    events.map(e => [e.date, e.label]),
    [['2026-09-01', 'Theaters'], ['2026-11-01', 'Streaming']],
  );
});

test('buildCalendarEvents shows the next airing of an in-progress show when you are still in an older season', async () => {
  const events = await buildCalendarEvents({
    watching: [{ tmdb_id: 9, title: 'Show', current_season: 4, current_episode: 20 }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: {
        9: {
          next_episode_to_air: { season_number: 6, episode_number: 7, air_date: '2026-09-02' },
          seasons: [
            { season_number: 4, episode_count: 22 },
            { season_number: 5, episode_count: 22 },
            { season_number: 6, episode_count: 22 },
          ],
        },
      },
      seasons: {
        '9:4': { episodes: [
          { episode_number: 20, season_number: 4, air_date: '2025-04-01' },
          { episode_number: 21, season_number: 4, air_date: '2025-04-08' },
          { episode_number: 22, season_number: 4, air_date: '2025-04-15' },
        ] },
        '9:6': { episodes: [
          { episode_number: 6, season_number: 6, air_date: '2026-08-05' },
          { episode_number: 7, season_number: 6, air_date: '2026-09-02' },
          { episode_number: 8, season_number: 6, air_date: '2026-09-09' },
        ] },
      },
    }),
  });

  assert.deepEqual(events.map(e => [e.date, e.label]), [['2026-09-02', 'S06E07'], ['2026-09-09', 'S06E08']]);
  // 3 left in S4 + 22 in S5 + 6 already out in S6.
  assert.equal(events[0].behind, 31);
});

test('buildCalendarEvents leaves the behind count unknown when a skipped season has no episode count', async () => {
  const events = await buildCalendarEvents({
    watching: [{ tmdb_id: 9, title: 'Show', current_season: 1, current_episode: 1 }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: { 9: { next_episode_to_air: { season_number: 3 }, seasons: [] } },
      seasons: {
        '9:1': { episodes: [{ episode_number: 1, season_number: 1, air_date: '2024-01-01' }] },
        '9:3': { episodes: [{ episode_number: 1, season_number: 3, air_date: '2026-09-02' }] },
      },
    }),
  });

  assert.deepEqual(events.map(e => e.label), ['S03E01']);
  assert.equal(events[0].behind, null);
});

test('buildCalendarEvents skips in-progress episodes you are already past', async () => {
  const events = await buildCalendarEvents({
    watching: [{ tmdb_id: 9, title: 'Show', current_season: 2, current_episode: 5 }],
    todayStr: TODAY,
    ...fakeFetchers({
      seasons: {
        '9:2': { episodes: [
          { episode_number: 4, season_number: 2, air_date: '2026-09-01' },
          { episode_number: 5, season_number: 2, air_date: '2026-09-08' },
          { episode_number: 6, season_number: 2, air_date: '2026-09-15' },
        ] },
      },
    }),
  });

  assert.deepEqual(events.map(e => e.label), ['S02E05', 'S02E06']);
});

test('buildCalendarEvents dedupes a show that is both saved and in progress', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{ tmdb_id: 7, media_type: 'tv', title: 'Both' }],
    watching:  [{ tmdb_id: 7, title: 'Both', current_season: 1, current_episode: 1 }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: { 7: { next_episode_to_air: { season_number: 1 } } },
      seasons: { '7:1': { episodes: [{ episode_number: 1, season_number: 1, air_date: '2026-09-01' }] } },
    }),
  });

  assert.equal(events.length, 1);
});

test('buildCalendarEvents returns nothing when cancelled mid-build', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{ tmdb_id: 1, media_type: 'movie', title: 'X', release_date: '2026-09-01' }],
    todayStr: TODAY,
    isCancelled: () => true,
    ...fakeFetchers(),
  });

  assert.deepEqual(events, []);
});

test('buildCalendarEvents survives a fetcher that throws', async () => {
  const events = await buildCalendarEvents({
    watchlist: [
      { tmdb_id: 5, media_type: 'tv', title: 'Broken' },
      { tmdb_id: 6, media_type: 'movie', title: 'Fine', release_date: '2026-09-01' },
    ],
    todayStr: TODAY,
    fetchTvDetails: async () => { throw new Error('TMDB down'); },
    fetchSeason:    async () => null,
  });

  assert.deepEqual(events.map(e => e.item.title), ['Fine']);
});

test('buildCalendarEvents sorts every source into one date order', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{ tmdb_id: 1, media_type: 'movie', title: 'Late', release_date: '2026-12-01' }],
    reminders: [{ tvmaze_ep_id: 11, show_name: 'Early', air_date: '2026-08-20', air_time: '20:30' }],
    todayStr: TODAY,
    ...fakeFetchers(),
  });

  assert.deepEqual(events.map(e => e.date), ['2026-08-20', '2026-12-01']);
  assert.equal(events[0].type, 'reminder');
});

test('buildCalendarEvents counts how many aired episodes an in-progress show is behind', async () => {
  const events = await buildCalendarEvents({
    watching: [{ tmdb_id: 9, title: 'Show', current_season: 2, current_episode: 5 }],
    todayStr: TODAY,
    ...fakeFetchers({
      seasons: {
        '9:2': { episodes: [
          { episode_number: 5, season_number: 2, air_date: '2026-09-08' },
          { episode_number: 7, season_number: 2, air_date: '2026-09-22' },
        ] },
      },
    }),
  });

  assert.deepEqual(events.map(e => e.behind), [0, 2]);
});

test('buildCalendarEvents merges the saved and in-progress copies of one airing', async () => {
  const events = await buildCalendarEvents({
    watchlist: [{ tmdb_id: 7, media_type: 'tv', title: 'Both' }],
    watching:  [{ tmdb_id: 7, title: 'Both', current_season: 1, current_episode: 1 }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: { 7: { next_episode_to_air: { season_number: 1 }, networks: [{ name: 'HBO' }] } },
      seasons: { '7:1': { episodes: [{ episode_number: 3, season_number: 1, air_date: '2026-09-01' }] } },
    }),
  });

  assert.equal(events.length, 1);
  assert.equal(events[0].item.network_name, 'HBO');
  assert.equal(events[0].behind, 2);
});

test('buildCalendarEvents carries genre ids from the saved row, the show details, or the in-progress details', async () => {
  const events = await buildCalendarEvents({
    watchlist: [
      { tmdb_id: 1, media_type: 'movie', title: 'Film', release_date: '2026-09-01', genre_ids: [878] },
      { tmdb_id: 2, media_type: 'tv',    title: 'Saved show' },              // no row genres -> details
    ],
    watching: [{ tmdb_id: 3, title: 'In progress', current_season: 1, current_episode: 1 }],
    todayStr: TODAY,
    ...fakeFetchers({
      details: {
        2: { next_episode_to_air: { season_number: 1 }, genres: [{ id: 18, name: 'Drama' }] },
        3: { genres: [{ id: 35, name: 'Comedy' }], networks: [{ name: 'FX' }] },
      },
      seasons: {
        '2:1': { episodes: [{ episode_number: 1, season_number: 1, air_date: '2026-09-02' }] },
        '3:1': { episodes: [{ episode_number: 1, season_number: 1, air_date: '2026-09-03' }] },
      },
    }),
  });

  assert.deepEqual(events.map(e => e.item.genre_ids), [[878], [18], [35]]);
  assert.equal(events[2].item.network_name, 'FX');
});

test('filterCalendarEvents applies the Show types the way the release filter does', () => {
  const events = [
    { date: '2026-09-01', type: 'episode',   item: { media_type: 'tv' } },
    { date: '2026-09-02', type: 'cinema',    item: { media_type: 'movie' } },
    { date: '2026-09-03', type: 'streaming', item: { media_type: 'movie' } },
    { date: '2026-09-04', type: 'reminder',  item: { media_type: 'tv' } },
  ];
  assert.deepEqual(filterCalendarEvents(events, ['tv']).map(e => e.type), ['episode', 'reminder']);
  assert.deepEqual(filterCalendarEvents(events, ['cinema']).map(e => e.type), ['cinema']);
  assert.deepEqual(filterCalendarEvents(events, ['movie']).map(e => e.type), ['streaming']);
  assert.equal(filterCalendarEvents(events, ['tv', 'cinema', 'movie']).length, 4);
  assert.equal(filterCalendarEvents(events, []).length, 4);
});

test('filterCalendarEvents keeps genre matches and events with no genre data', () => {
  const events = [
    { date: '2026-09-01', type: 'episode',  item: { media_type: 'tv', genre_ids: [18] } },
    { date: '2026-09-02', type: 'cinema',   item: { media_type: 'movie', genre_ids: [878] } },
    { date: '2026-09-03', type: 'reminder', item: { media_type: 'tv' } },  // EPG: no TMDB genres
  ];
  assert.deepEqual(filterCalendarEvents(events, undefined, [18]).map(e => e.type), ['episode', 'reminder']);
  assert.deepEqual(filterCalendarEvents(events, ['movie', 'cinema'], [878]).map(e => e.type), ['cinema']);
});

test('filterCalendarEvents searches event titles case-insensitively', () => {
  const events = [
    { date: '2026-09-01', type: 'episode', item: { media_type: 'tv', name: 'Lanterns' } },
    { date: '2026-09-02', type: 'streaming', item: { media_type: 'movie', title: 'Dune' } },
  ];
  assert.deepEqual(filterCalendarEvents(events, undefined, [], ' LANT ').map(e => e.item.name), ['Lanterns']);
  assert.equal(filterCalendarEvents(events, undefined, [], 'missing').length, 0);
});

test('groupCalendarEventsByDay keeps one entry per day from today forward, in order', () => {
  const events = [
    { date: '2024-06-14', type: 'cinema', item: { title: 'Past' } },
    { date: '2024-06-15', type: 'episode', item: { title: 'A' } },
    { date: '2024-06-15', type: 'streaming', item: { title: 'B' } },
    { date: '2024-07-02', type: 'cinema', item: { title: 'C' } },
  ];
  const days = groupCalendarEventsByDay(events, '2024-06-15');
  assert.deepEqual(days.map(d => d.ds), ['2024-06-15', '2024-07-02']);
  assert.deepEqual(days[0].events.map(e => e.item.title), ['A', 'B']);
  assert.deepEqual(groupCalendarEventsByDay([], '2024-06-15'), []);
});

test('groupCalendarDaysByMonth groups days under their month and sums the count', () => {
  const days = [
    { ds: '2024-12-30', events: [1, 2] },
    { ds: '2024-12-31', events: [3] },
    { ds: '2025-01-01', events: [4] },
  ];
  const months = groupCalendarDaysByMonth(days, d => d.events.length);
  assert.deepEqual(
    months.map(m => [m.key, m.year, m.month, m.count, m.days.length]),
    [['2024-12', 2024, 11, 3, 2], ['2025-01', 2025, 0, 1, 1]],
  );
  assert.deepEqual(groupCalendarDaysByMonth([], () => 1), []);
});

test('describeCalendarEvent says what each kind of date is', () => {
  assert.equal(
    describeCalendarEvent({ type: 'episode', label: 'S05E03', item: { episode: { name: 'Blindsided', episode_number: 3 } } }),
    'S05E03 · Blindsided',
  );
  assert.equal(
    describeCalendarEvent({ type: 'episode', label: 'S02E01', item: { episode: { episode_number: 1 } } }),
    'S02E01 · Season premiere',
  );
  assert.equal(
    describeCalendarEvent({ type: 'episode', label: 'S02E04', item: { episode: { episode_number: 4 } } }),
    'S02E04',
  );
  assert.equal(describeCalendarEvent({ type: 'cinema', label: 'Cinema', item: {} }), 'In theaters');
  assert.equal(describeCalendarEvent({ type: 'streaming', label: 'Streaming', item: {} }), 'Streaming');
  assert.equal(describeCalendarEvent({ type: 'reminder', label: '8:30 pm', item: {} }), 'Reminder');
  assert.equal(describeCalendarEvent({ type: 'other', label: 'Something' }), 'Something');
});

test('calendarEventMeta joins the network and air time it knows', () => {
  assert.equal(calendarEventMeta({ item: { network_name: 'ABC', air_time: '8:30 pm' } }), 'ABC · 8:30 pm');
  assert.equal(calendarEventMeta({ item: { network_name: 'Apple TV+' } }), 'Apple TV+');
  assert.equal(calendarEventMeta({ item: {} }), '');
  assert.equal(calendarEventMeta({}), '');
});

test('calendarEventBehind only counts for an episode you are behind on', () => {
  assert.equal(calendarEventBehind({ type: 'episode', behind: 2 }), 2);
  assert.equal(calendarEventBehind({ type: 'episode', behind: 0 }), 0);
  assert.equal(calendarEventBehind({ type: 'episode' }), 0);
  assert.equal(calendarEventBehind({ type: 'cinema', behind: 3 }), 0);
});
