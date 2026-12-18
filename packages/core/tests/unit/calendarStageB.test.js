import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calendarDayLabel, calendarDays, calendarRow, calendarRowText, dayOnOrAfter, monthTitle, monthWeeks, releasedRows, shiftMonth,
} from '../../calendarStageB.js';
import { CALENDAR_STAGE_B } from '../../copy/calendarStageB.js';

// Made-up titles: negative ids are not TMDB ids.
const TODAY = '2026-12-04';
const episode = (id, date, s, e, extra = {}) => ({ date, type: 'episode', label: `S${s} E${e}`, item: { tmdb_id: id, media_type: 'tv', title: `Show ${id}`, poster_path: '/p.jpg', network_name: 'Service A', episode: { season_number: s, episode_number: e, name: 'Named' }, ...extra } });
const movie = (id, extra = {}) => ({ tmdb_id: id, media_type: 'movie', title: `Movie ${id}`, poster_path: null, ...extra });

test('calendarRow reads an episode and a movie date', () => {
  const row = calendarRow(episode(-1, TODAY, 2, 5));
  assert.deepEqual([row.tmdbId, row.mediaType, row.kind, row.season, row.episode, row.place, row.episodeName], [-1, 'tv', 'tv', 2, 5, 'Service A', 'Named']);
  const film = calendarRow({ date: '2026-12-18', type: 'cinema', item: movie(-2) });
  assert.deepEqual([film.kind, film.season, film.place, film.type], ['movie', null, '', 'cinema']);
  // A TV-guide reminder has no title page.
  assert.equal(calendarRow({ date: TODAY, type: 'reminder', item: { title: 'Guide', tmdb_id: null, media_type: 'tv', id: 7 } }).tmdbId, null);
  assert.equal(calendarRow(episode(-3, TODAY, 1, 1, { genre_ids: [16], original_language: 'ja' })).kind, 'anime');
});

test('releasedRows lists saved movies from the last two months, newest first, once each', () => {
  const rows = releasedRows([
    movie(-1, { release_date: '2026-11-20' }),
    movie(-2, { release_date: '2026-10-20', streaming_date: '2026-12-01' }),
    movie(-3, { release_date: '2026-06-01' }),
    movie(-4, { release_date: '2026-12-18' }),
    { tmdb_id: -5, media_type: 'tv', title: 'Show', release_date: '2026-11-30' },
  ], TODAY);
  assert.deepEqual(rows.map(r => [r.tmdbId, r.date, r.type]), [[-2, '2026-12-01', 'streaming'], [-1, '2026-11-20', 'cinema']]);
});

test('calendarDays groups each scope by day in its own order', () => {
  const input = { events: [episode(-1, TODAY, 2, 5), episode(-6, TODAY, 1, 1), episode(-1, '2026-12-11', 2, 6)], watchlist: [movie(-2, { release_date: '2026-11-20' })], todayStr: TODAY };
  assert.deepEqual(calendarDays({ ...input, scope: 'upcoming' }).map(d => [d.ds, d.rows.length]), [[TODAY, 2], ['2026-12-11', 1]]);
  assert.deepEqual(calendarDays({ ...input, scope: 'released' }).map(d => d.ds), ['2026-11-20']);
  assert.deepEqual(calendarDays({ ...input, scope: 'all' }).map(d => d.ds), ['2026-11-20', TODAY, '2026-12-11']);
});

test('the month grid starts on Sunday and pads to whole weeks', () => {
  const weeks = monthWeeks(2026, 11);
  assert.equal(weeks.length, 5);
  assert.deepEqual(weeks[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.equal(weeks[4][4], '2026-12-31');
  assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth({ year: 2026, month: 0 }, -1), { year: 2025, month: 11 });
  assert.equal(monthTitle({ year: 2026, month: 11 }), 'December 2026');
});

test('day labels and picking a day', () => {
  assert.equal(calendarDayLabel('2026-12-04', TODAY), 'Fri, Dec 4');
  assert.equal(calendarDayLabel('2027-01-12', TODAY), 'Tue, Jan 12, 2027');
  assert.equal(dayOnOrAfter([{ ds: '2026-12-11' }, { ds: TODAY }], '2026-12-06'), '2026-12-11');
  assert.equal(dayOnOrAfter([{ ds: TODAY }], '2026-12-06'), null);
  assert.equal(CALENDAR_STAGE_B.weekdays.length, 7);
});

test('a row says what it is and where', () => {
  const C = CALENDAR_STAGE_B;
  assert.deepEqual(calendarRowText(calendarRow(episode(-1, TODAY, 2, 5)), TODAY, C), { sub: 'Season 2, Episode 5', tag: 'On Service A', now: true });
  assert.deepEqual(calendarRowText(calendarRow(episode(-1, '2026-12-11', 2, 6)), TODAY, C), { sub: 'Season 2, Episode 6', tag: 'Coming to Service A', now: false });
  // A same-day batch names its whole run.
  assert.equal(calendarRowText(calendarRow({ ...episode(-1, '2026-12-18', 1, 9), lastEpisode: 15 }), TODAY, C).sub, 'Season 1, Episodes 9 to 15');
  assert.deepEqual(calendarRowText(calendarRow({ date: '2026-12-18', type: 'cinema', item: movie(-2) }), TODAY, C), { sub: C.inTheaters, tag: C.inTheaters, now: false });
  assert.deepEqual(calendarRowText(calendarRow({ date: '2026-12-01', type: 'streaming', item: movie(-2) }), TODAY, C), { sub: C.streaming, tag: C.outNow, now: true });
});

test('every Calendar string resolves', () => {
  const walk = (value, path) => {
    assert.notEqual(value, undefined, path);
    if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`);
  };
  walk(CALENDAR_STAGE_B, 'CALENDAR_STAGE_B');
});
