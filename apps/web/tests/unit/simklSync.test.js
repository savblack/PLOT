import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSimklHistory, parseSimklNeverWatched, parseSimklUnmatched, parseSimklUnmatchedPlanned, parseSimklWatchlist, simklAutoSyncDue, simklAnimeCatchUpDue, simklAnimeMediaType, simklHistoryRowWasMisimported,
  SIMKL_ANIME_AT, SIMKL_AUTO_SYNC_MIN_MS, SIMKL_STATUS_FIX_AT,
} from '../../../../supabase/functions/_shared/simklSync.js';

test('parseSimklHistory reads completed movies and shows with TMDB ids', () => {
  assert.deepEqual(parseSimklHistory({ movies: [{
    movie: { title: 'Arrival', ids: { simkl: 1, tmdb: 329865 } },
    last_watched_at: '2026-09-20T12:00:00Z', user_rating: 9,
  }] }, { shows: [{
    show: { title: 'Severance', ids: { simkl: 2, tmdb: 95396 } },
    last_watched_at: '2026-09-21T12:00:00Z',
  }] }), [
    { tmdb_id: 329865, media_type: 'movie', title: 'Arrival', watched_at: '2026-09-20', rating: 9 },
    { tmdb_id: 95396, media_type: 'tv', title: 'Severance', watched_at: '2026-09-21', rating: null },
  ]);
});

test('parseSimklHistory skips entries Plot cannot identify safely', () => {
  assert.deepEqual(parseSimklHistory({ movies: [
    { movie: { title: 'No TMDB id', ids: { simkl: 1 } } },
    { movie: { ids: { tmdb: 2 } } },
  ] }, {}), []);
});

// Simkl's all-items answer lists every title on the person's lists with a
// status. The ids are negative on purpose: no real TMDB title has one, so none
// of these can be mistaken for a looked-up title.
const listed = (key, n, extra) => ({ [key]: { title: `Title ${n}`, ids: { simkl: n, tmdb: -n } }, ...extra });

test('parseSimklHistory leaves out titles the person has not watched', () => {
  const parsed = parseSimklHistory({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'dropped', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 4, { status: 'completed', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 5, { status: 'completed', last_watched_at: null }),
  ] }, { shows: [
    listed('show', 6, { status: 'plantowatch', last_watched_at: null }),
    listed('show', 7, { status: 'watching', last_watched_at: null }),
    listed('show', 8, { status: 'watching', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 9, { status: 'hold', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 10, { status: 'hold', last_watched_at: null }),
    listed('show', 11, { status: 'dropped', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 12, { status: 'completed', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 13, { last_watched_at: null }),
  ] });
  assert.deepEqual(parsed.map(item => item.tmdb_id), [-4, -5, -8, -9, -12]);
  // An undated completed title stays undated here; the sync function dates it.
  assert.equal(parsed.find(item => item.tmdb_id === -5).watched_at, null);
});

test('an automatic sync waits out the window since the last sync', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(simklAutoSyncDue(null, now), true);
  assert.equal(simklAutoSyncDue('not a date', now), true);
  assert.equal(simklAutoSyncDue(new Date(now - SIMKL_AUTO_SYNC_MIN_MS + 1000).toISOString(), now), false);
  assert.equal(simklAutoSyncDue(new Date(now - SIMKL_AUTO_SYNC_MIN_MS).toISOString(), now), true);
});

test('parseSimklWatchlist takes only plan-to-watch titles, once each', () => {
  const parsed = parseSimklWatchlist({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'completed', last_watched_at: '2026-05-14T06:49:56Z' }),
    { movie: { title: 'No TMDB id', ids: { simkl: 4 } }, status: 'plantowatch' },
  ] }, { shows: [
    listed('show', 5, { status: 'PlanToWatch', last_watched_at: null }),
    listed('show', 6, { status: 'watching', last_watched_at: '2026-05-15T00:35:15Z' }),
    listed('show', 7, { status: 'hold', last_watched_at: null }),
    listed('show', 8, {}),
  ] });
  assert.deepEqual(parsed, [
    { tmdb_id: -1, media_type: 'movie', title: 'Title 1' },
    { tmdb_id: -5, media_type: 'tv', title: 'Title 5' },
  ]);
});

test('no title is both watched and planned from one Simkl answer', () => {
  const answer = { movies: ['plantowatch', 'dropped', 'completed'].map((status, n) => listed('movie', n + 1, { status, last_watched_at: null })) };
  const watched = parseSimklHistory(answer, {}).map(item => item.tmdb_id);
  const planned = parseSimklWatchlist(answer, {}).map(item => item.tmdb_id);
  assert.deepEqual(watched, [-3]);
  assert.deepEqual(planned, [-1]);
});

test('parseSimklNeverWatched: planned or dropped, with no watch of any kind', () => {
  const never = parseSimklNeverWatched({ movies: [
    listed('movie', 1, { status: 'plantowatch', last_watched_at: null }),
    listed('movie', 2, { status: 'dropped', last_watched_at: null }),
    listed('movie', 3, { status: 'dropped', last_watched_at: '2026-05-14T06:49:56Z' }),
    listed('movie', 4, { status: 'completed', last_watched_at: null }),
  ] }, { shows: [
    listed('show', 5, { status: 'plantowatch', last_watched_at: null, watched_episodes_count: 0 }),
    listed('show', 6, { status: 'dropped', last_watched_at: null, watched_episodes_count: 3 }),
    listed('show', 7, { status: 'watching', last_watched_at: null }),
    listed('show', 8, {}),
  ] });
  assert.deepEqual(never.map(item => `${item.media_type}:${item.tmdb_id}`), ['movie:-1', 'movie:-2', 'tv:-5']);
});

test('a history row is only called a mis-import when every mark of the old import is there', () => {
  const connected = '2026-11-09T22:54:00Z';
  const old = { created_at: '2026-11-09T23:19:05.123Z', watched_at: '2026-11-09', rating: null, note: null, mood: null, dnf: false };
  const wrong = (row, connectedAt = connected) => simklHistoryRowWasMisimported(row, connectedAt);
  assert.equal(wrong(old), true);
  assert.equal(wrong({ ...old, note: '  ' }), true);
  // The shape Postgres returns for a timestamptz.
  assert.equal(wrong({ ...old, created_at: '2026-11-09T23:19:05.123456+00:00', watched_at: '2026-11-09T00:00:00+00:00' }), true);
  // Anything that marks the row as the person's own keeps it.
  assert.equal(wrong({ ...old, rating: 7 }), false);
  assert.equal(wrong({ ...old, note: 'loved it' }), false);
  assert.equal(wrong({ ...old, mood: 'cozy' }), false);
  assert.equal(wrong({ ...old, dnf: true }), false);
  // A real Simkl watch date, or a watch logged for another day.
  assert.equal(wrong({ ...old, watched_at: '2024-03-02' }), false);
  assert.equal(wrong({ ...old, watched_at: null }), false);
  // Nothing made after the fix, and nothing without a creation time.
  assert.equal(wrong({ ...old, created_at: SIMKL_STATUS_FIX_AT, watched_at: '2026-12-26' }), false);
  assert.equal(wrong({ ...old, created_at: '2027-01-02T10:00:00Z', watched_at: '2027-01-02' }), false);
  assert.equal(wrong({ ...old, created_at: null }), false);
});

test('a quick watched-today log is never mistaken for the old import', () => {
  // Logged in Plot with one tap: dated today, nothing added. Same marks as the old import.
  const quickLog = { created_at: '2026-10-03T19:00:00Z', watched_at: '2026-10-03', rating: null, note: null, mood: null, dnf: false };
  // Made before Simkl was connected, so the old import cannot have made it.
  assert.equal(simklHistoryRowWasMisimported(quickLog, '2026-11-09T22:54:00Z'), false);
  // An account that connected Simkl after the fix never had the old import.
  assert.equal(simklHistoryRowWasMisimported(quickLog, '2027-01-15T10:00:00Z'), false);
  assert.equal(simklHistoryRowWasMisimported(quickLog, SIMKL_STATUS_FIX_AT), false);
  // No connection date known: keep everything.
  assert.equal(simklHistoryRowWasMisimported(quickLog, null), false);
  assert.equal(simklHistoryRowWasMisimported(quickLog, undefined), false);
});

// The shape of /sync/all-items/anime, taken from a real account on 27 Dec 2026:
// the title sits under `show`, `anime_type` says what kind of title it is, and
// only some entries carry a TMDB id. Ids here are negative placeholders.
const anime = (n, anime_type, extra = {}, tmdb = -n) => ({
  status: 'completed', last_watched_at: '2026-09-25T00:00:00Z', watched_episodes_count: 1, total_episodes_count: 1,
  anime_type, show: { title: `Anime ${n}`, year: 2001, ids: { simkl: n, mal: String(n), ...(tmdb ? { tmdb: String(tmdb) } : {}) } },
  ...extra,
});

test('anime: a film is a movie, a series or ONA is a show, and anything else is left out', () => {
  assert.equal(simklAnimeMediaType({ anime_type: 'movie' }), 'movie');
  assert.equal(simklAnimeMediaType({ anime_type: 'tv' }), 'tv');
  assert.equal(simklAnimeMediaType({ anime_type: 'ONA' }), 'tv');
  for (const type of ['ova', 'special', 'music video', '', null, undefined, 7]) assert.equal(simklAnimeMediaType({ anime_type: type }), null);

  const parsed = parseSimklHistory({}, {}, { anime: [
    anime(1, 'movie'),
    anime(2, 'tv'),
    anime(3, 'ona'),
    anime(4, 'ova'),                 // even with an id: nothing says film or series
    anime(5, 'tv', {}, 0),           // a later season: Simkl gives it no TMDB id
    anime(6, 'special', {}, 0),
  ] });
  assert.deepEqual(parsed.map(item => [item.media_type, item.tmdb_id, item.anime]), [['movie', -1, true], ['tv', -2, true], ['tv', -3, true]]);
  assert.equal(parsed[0].watched_at, '2026-09-25');
});

test('anime follows the same watched, planned and dropped rules as everything else', () => {
  const response = { anime: [
    anime(1, 'tv', { status: 'plantowatch', last_watched_at: null, watched_episodes_count: 0 }),
    anime(2, 'tv', { status: 'dropped', last_watched_at: null, watched_episodes_count: 0 }),
    anime(3, 'movie', { status: 'completed' }),
    anime(4, 'tv', { status: 'watching', last_watched_at: null, watched_episodes_count: 0 }),
  ] };
  assert.deepEqual(parseSimklHistory({}, {}, response).map(item => item.tmdb_id), [-3]);
  assert.deepEqual(parseSimklWatchlist({}, {}, response), [{ tmdb_id: -1, media_type: 'tv', title: 'Anime 1', anime: true }]);
  assert.deepEqual(parseSimklNeverWatched({}, {}, response).map(item => `${item.media_type}:${item.tmdb_id}`), ['tv:-1', 'tv:-2']);
});

test('a changes-only answer carries movies, shows and anime together, and each title counts once', () => {
  // /sync/all-items?date_from= returns all three buckets in one object.
  const changes = {
    movies: [listed('movie', 1, { status: 'completed', last_watched_at: '2026-09-20T12:00:00Z' })],
    shows: [listed('show', 2, { status: 'completed', last_watched_at: '2026-09-21T12:00:00Z' })],
    anime: [anime(3, 'tv'), anime(4, 'tv', {}, -3), anime(5, 'movie', { last_watched_at: '2026-01-01T00:00:00Z' }, -1)],
  };
  const parsed = parseSimklHistory(changes, changes, changes);
  // Two seasons sharing one series are one title; an anime film already listed as a movie is not repeated.
  assert.deepEqual(parsed.map(item => `${item.media_type}:${item.tmdb_id}`), ['movie:-1', 'tv:-2', 'tv:-3']);
  assert.equal(parsed[0].anime, undefined);
  // Callers that pass no anime answer get what they always got.
  assert.deepEqual(parseSimklHistory(changes, changes).map(item => item.tmdb_id), [-1, -2]);
});

test('when a title is listed twice, the latest watch and any rating are kept', () => {
  const parsed = parseSimklHistory({}, {}, { anime: [
    anime(1, 'tv', { last_watched_at: '2024-01-05T00:00:00Z', user_rating: 8 }),
    anime(2, 'tv', { last_watched_at: '2026-03-09T00:00:00Z' }, -1),   // a later season of the same series
    anime(3, 'tv', { last_watched_at: null }, -1),
  ] });
  assert.deepEqual(parsed.map(item => [item.tmdb_id, item.watched_at, item.rating]), [[-1, '2026-03-09', 8]]);
});

test('a connection last synced before anime was read owes one whole anime read', () => {
  const at = Date.parse(SIMKL_ANIME_AT);
  assert.equal(simklAnimeCatchUpDue(new Date(at - 1000).toISOString()), true);
  assert.equal(simklAnimeCatchUpDue('2026-09-26T09:42:04.896+00:00'), true);
  // Synced since: its anime has been read, by that sync or by this catch-up.
  assert.equal(simklAnimeCatchUpDue(SIMKL_ANIME_AT), false);
  assert.equal(simklAnimeCatchUpDue(new Date(at + 1000).toISOString()), false);
  // Never synced: the first sync reads every bucket anyway.
  assert.equal(simklAnimeCatchUpDue(null), false);
  assert.equal(simklAnimeCatchUpDue(undefined), false);
  assert.equal(simklAnimeCatchUpDue('not a date'), false);
});

test('watched titles Simkl sends no usable TMDB id for are listed for matching', () => {
  // Placeholder ids below zero are never real TMDB titles; Simkl, IMDb and TVDB ids here are made up.
  const movies = { movies: [
    { status: 'completed', last_watched_at: '2026-01-02T00:00:00Z', movie: { title: 'Placed Film', year: 2020, ids: { tmdb: '11' } } },
    { status: 'completed', last_watched_at: '2026-01-03T10:00:00Z', movie: { title: ' Unplaced Film ', year: 2019, ids: { imdb: 'tt1234567' } } },
    { status: 'plantowatch', movie: { title: 'Planned, no id', year: 2021, ids: {} } },
    { status: 'dropped', last_watched_at: '2026-01-01T00:00:00Z', movie: { title: 'Dropped, no id', ids: {} } },
  ] };
  const shows = { shows: [
    { status: 'watching', show: { title: 'Not started, no id', ids: {} } },
    { status: 'watching', last_watched_at: '2026-02-01T00:00:00Z', show: { title: 'Unplaced Show', year: 'soon', ids: { tvdb: 4242, imdb: 'nope' } } },
  ] };
  const anime = { anime: [
    { status: 'completed', anime_type: 'tv', show: { title: 'First Season', ids: { tmdb: '12' } } },
    { status: 'completed', anime_type: 'tv', show: { title: 'Second Season', year: 2017, ids: { tvdb: '4242' } } },
    { status: 'completed', anime_type: 'special', show: { title: 'A Special', ids: { tmdb: '13' } } },
    { status: 'completed', anime_type: 'movie', show: { title: 'Anime Film', ids: {} } },
    { status: 'completed', anime_type: 'tv', show: { title: 'second season', year: 2017, ids: {} } },
    { status: 'completed', anime_type: 'tv', show: { ids: {} } },
  ] };
  assert.deepEqual(parseSimklUnmatched(movies, shows, anime), [
    { title: 'Unplaced Film', hint: 'movie', year: '2019', date: '2026-01-03', externalIds: { imdb: 'tt1234567' } },
    { title: 'Unplaced Show', hint: 'tv', year: null, date: '2026-02-01', externalIds: { tvdb: '4242' } },
    { title: 'Second Season', hint: 'tv', year: '2017', date: null, externalIds: { tvdb: '4242' } },
    // A kind that does not say film or series: listed even with an id.
    { title: 'A Special', hint: 'tv', year: null, date: null, externalIds: {} },
    { title: 'Anime Film', hint: 'movie', year: null, date: null, externalIds: {} },
  ]);
  assert.deepEqual(parseSimklUnmatched(null, undefined, {}), []);
});

test('planned titles Simkl sends no usable TMDB id for are listed apart from watched ones', () => {
  const movies = { movies: [
    { status: 'plantowatch', movie: { title: 'Planned Film', year: 2021, ids: { imdb: 'tt7654321' } } },
    { status: 'plantowatch', movie: { title: 'Planned and placed', ids: { tmdb: '21' } } },
    { status: 'completed', movie: { title: 'Watched, no id', ids: {} } },
    { status: 'dropped', movie: { title: 'Dropped, no id', ids: {} } },
  ] };
  const anime = { anime: [
    { status: 'plantowatch', anime_type: 'tv', show: { title: 'Planned Season', ids: { tvdb: 77, simkl: 9001 } } },
    // Only a season of a series carries Simkl's id: an OVA's page names the series too, and the series is not what was planned.
    { status: 'plantowatch', anime_type: 'ova', show: { title: 'Planned OVA', ids: { simkl: 9002 } } },
  ] };
  assert.deepEqual(parseSimklUnmatchedPlanned(movies, {}, anime), [
    { title: 'Planned Film', hint: 'movie', year: '2021', date: null, externalIds: { imdb: 'tt7654321' } },
    { title: 'Planned Season', hint: 'tv', year: null, date: null, externalIds: { tvdb: '77' }, simkl: 9001 },
    { title: 'Planned OVA', hint: 'tv', year: null, date: null, externalIds: {} },
  ]);
  // The watched list is unchanged by them.
  assert.deepEqual(parseSimklUnmatched(movies, {}, anime).map(item => item.title), ['Watched, no id']);
});
