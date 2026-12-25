import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pickResultMeta,
  pickerProviderIds,
  regionFlatrate,
  defaultPickerOptions,
  discoverParams,
  matchesOptions,
  drawFromPool,
  loadWatchlistPool,
  loadDiscoverPage,
  resolveKeywordGenres,
  loadWatchedIds,
  pickerGenres,
  pickerTimeOfDay,
  pickerSentence,
  pickerFiltersSummary,
  pickerAnswers,
  _resetPickerCache,
  savedRequestKey,
  serialiseSavedRequest,
  parseSavedRequest,
  serialiseSession,
  parseSession,
  PICKER_SESSION_TTL_MS,
  parseSavedSearches,
  serialiseSavedSearches,
  addSavedSearch,
  savedSearchLabel,
  SAVED_SEARCH_LIMIT,
  SAVED_REQUEST_TTL_MS,
  canResumePicker,
  visiblePickerState,
} from '../../tonightPicker.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';
import { pickReason, joinWithAnd, pickWhereToWatch, loadPickProviders, providerBaseName, hiddenKidsGenreIds } from '../../tonightPicker.js';
import {
  pickerMoodGroups, matchesAllMoods, moodGroupsMatched, rankPartialMatches, pickerEra, pickerService, PICKER_DECADES,
} from '../../tonightPicker.js';
import { MOOD_GENRES } from '../../moodGenres.js';

// Ids here are opaque fixture values fed to a fake client, never real TMDB lookups.
const NETFLIX = 8;
const STAN = 21;
const DRAMA = 18;
const COMEDY = 35;

const details = (runtime, providers, extra = {}, region = 'AU') => ({
  runtime,
  genres: [{ id: DRAMA }],
  release_date: '2015-06-01',
  vote_average: 7.2,
  original_language: 'en',
  'watch/providers': { results: { [region]: { flatrate: providers.map(id => ({ provider_id: id, provider_name: `p${id}`, logo_path: null })) } } },
  ...extra,
});

const opts = (over = {}) => ({ ...defaultPickerOptions({ hasServices: true }), ...over });

test('pickerProviderIds keeps numeric ids and drops name-only entries', () => {
  assert.deepEqual(pickerProviderIds([{ id: 8, name: 'Netflix' }, { name: 'Stan' }, { id: '21' }, { id: 8 }]), [8, 21]);
  assert.deepEqual(pickerProviderIds(null), []);
});

test('regionFlatrate reads only the viewer region', () => {
  const d = details(100, [NETFLIX], {}, 'US');
  assert.deepEqual(regionFlatrate(d, 'AU'), []);
  assert.equal(regionFlatrate(d, 'US')[0].id, NETFLIX);
});

test('discoverParams maps every option onto TMDB discover keys', () => {
  const p = discoverParams(opts({ maxRuntime: 90, genreIds: [DRAMA, COMEDY], era: '2010s', minScore: 7, language: 'ko' }), { providerIds: [NETFLIX, STAN], region: 'AU' });
  assert.equal(p['with_runtime.lte'], 90);
  assert.equal(p.with_genres, `${DRAMA}|${COMEDY}`);
  assert.equal(p['primary_release_date.gte'], '2010-01-01');
  assert.equal(p['primary_release_date.lte'], '2019-12-31');
  assert.equal(p['vote_average.gte'], 7);
  assert.ok(p['vote_count.gte'] > 20, 'a score floor asks for more votes');
  assert.equal(p.with_original_language, 'ko');
  assert.equal(p.with_watch_providers, `${NETFLIX}|${STAN}`);
  assert.equal(p.watch_region, 'AU');
});

test('discoverParams leaves providers off when not limited to services', () => {
  const p = discoverParams(opts({ onlyServices: false, maxRuntime: null }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(p.with_watch_providers, undefined);
  assert.equal(p['with_runtime.lte'], undefined);
});

test('matchesOptions checks runtime, genre, era, score, language and services', () => {
  const c = { runtime: 95, genre_ids: [DRAMA], release_date: '2015-06-01', vote_average: 7.2, original_language: 'en', providers: [{ id: NETFLIX }] };
  const ids = [NETFLIX];
  assert.equal(matchesOptions(c, opts(), ids), true);
  assert.equal(matchesOptions(c, opts({ maxRuntime: 90 }), ids), false);
  assert.equal(matchesOptions(c, opts({ genreIds: [COMEDY] }), ids), false);
  assert.equal(matchesOptions(c, opts({ genreIds: [COMEDY, DRAMA] }), ids), true, 'any of the genres');
  assert.equal(matchesOptions(c, opts({ era: '1990s' }), ids), false);
  assert.equal(matchesOptions(c, opts({ minScore: 8 }), ids), false);
  assert.equal(matchesOptions(c, opts({ language: 'fr' }), ids), false);
  assert.equal(matchesOptions(c, opts(), [STAN]), false);
  assert.equal(matchesOptions(c, opts({ onlyServices: false }), [STAN]), true);
  assert.equal(matchesOptions({ ...c, runtime: 20 }, opts(), ids), false, 'shorts are not a movie for tonight');
  assert.equal(matchesOptions({ ...c, runtime: null }, opts(), ids), false);
});

test('drawFromPool prefers titles not shown yet', () => {
  const pool = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const picked = drawFromPool(pool, 2, { seen: new Set([1, 2]) });
  assert.deepEqual(picked.map(c => c.id).sort(), [3, 4]);
  assert.equal(drawFromPool(pool, 3, { seen: new Set([1, 2, 3]) }).length, 3, 'tops up from seen titles');
  assert.deepEqual(drawFromPool([], 3), []);
});

test('loadWatchlistPool filters live and stops once the target is met', async () => {
  _resetPickerCache();
  let calls = 0;
  const client = {
    async getMovieDetails(id) {
      calls += 1;
      if (id === 102) return details(170, [NETFLIX]);
      if (id === 103) return details(90, [STAN]);
      return details(95, [NETFLIX]);
    },
  };
  const watchlistItems = [
    { tmdb_id: 101, media_type: 'movie', title: 'Fits' },
    { tmdb_id: 102, media_type: 'movie', title: 'Too long' },
    { tmdb_id: 103, media_type: 'movie', title: 'Wrong service' },
    { tmdb_id: 104, media_type: 'tv', title: 'A show' },
    ...Array.from({ length: 30 }, (_, i) => ({ tmdb_id: 500 + i, media_type: 'movie', title: `t${i}` })),
  ];
  const { pool } = await loadWatchlistPool({ watchlistItems, options: opts({ maxRuntime: 120 }), providerIds: [NETFLIX], region: 'AU', client, gapMs: 0, target: 4 });
  assert.ok(pool.length >= 4);
  assert.ok(!pool.some(c => c.id === 102 || c.id === 103));
  assert.ok(pool.every(c => c.onWatchlist));
  assert.ok(calls <= 9, `walked ${calls} of 33`);

  calls = 0;
  await loadWatchlistPool({ watchlistItems, options: opts({ maxRuntime: 150 }), providerIds: [NETFLIX], region: 'AU', client, gapMs: 0, target: 4 });
  assert.equal(calls, 0, 'second walk is served from the session cache');
});

test('loadDiscoverPage drops watched and posterless titles and tags saved ones', async () => {
  const seen = [];
  const client = {
    async discoverMovies(params) {
      seen.push(params);
      return { total_pages: 7, results: [
        { id: 201, title: 'New', poster_path: '/b.jpg' },
        { id: 202, title: 'Watched', poster_path: '/c.jpg' },
        { id: 203, title: 'No poster' },
        { id: 204, title: 'Saved', poster_path: '/d.jpg' },
      ] };
    },
  };
  const { pool, totalPages } = await loadDiscoverPage({
    options: opts(), providerIds: [NETFLIX], region: 'AU', page: 2,
    excludeIds: new Set([202]), savedIds: new Set([204]), client,
  });
  assert.deepEqual(pool.map(c => c.id), [201, 204]);
  assert.equal(pool[1].onWatchlist, true);
  assert.equal(totalPages, 7);
  assert.equal(seen[0].page, 2);
});

test('loadDiscoverPage reports a failed request instead of treating it as an empty page', async () => {
  const client = { async discoverMovies() { return null; } };
  await assert.rejects(
    loadDiscoverPage({ options: opts(), providerIds: [NETFLIX], region: 'AU', client }),
    /Could not load titles/,
  );
});

test('loadWatchedIds reads every history page beyond the database row cap', async () => {
  const history = Array.from({ length: 1005 }, (_, i) => ({
    user_id: 'viewer-a',
    tmdb_id: i + 1,
    media_type: i % 2 ? 'tv' : 'movie',
  }));
  history.push({ user_id: 'viewer-b', tmdb_id: 9999, media_type: 'movie' });
  const client = createInMemorySupabase({ tables: { history } });

  const ids = await loadWatchedIds('viewer-a', client);

  assert.equal(ids.movie.size + ids.tv.size, 1005);
  assert.equal(ids.movie.has(1005), true);
  assert.equal(ids.movie.has(9999), false);
});

test('saved watchlist requests wait for the watchlist before resuming', () => {
  assert.equal(canResumePicker({ enabled: true, mode: 'five', onlyWatchlist: true, watchlistReady: false }), false);
  assert.equal(canResumePicker({ enabled: true, mode: 'five', onlyWatchlist: true, watchlistReady: true }), true);
  assert.equal(canResumePicker({ enabled: true, mode: 'five', onlyWatchlist: false, watchlistReady: false }), true);
});

test('result-bearing state is hidden as soon as Premium access ends', () => {
  const result = { title: 'Private pick' };
  const hidden = visiblePickerState({
    enabled: false, phase: 'results', resultsOwner: 'viewer-a', userId: 'viewer-a', results: [result], canSpinAgain: true,
  });
  assert.deepEqual(hidden, { phase: 'setup', results: [], canSpinAgain: false });

  const spinning = visiblePickerState({
    enabled: false, phase: 'spinning', resultsOwner: 'viewer-a', userId: 'viewer-a', results: [], canSpinAgain: false,
  });
  assert.equal(spinning.phase, 'setup');
});

const FAMILY = 10751;
const KIDS_TV = 10762;
const NEWS = 10763;

test('discoverParams leaves out kids and family genres when hidden', () => {
  const p = discoverParams(opts({ hideKids: true }), { providerIds: [NETFLIX], region: 'AU' });
  assert.ok(String(p.without_genres).split(',').includes(String(FAMILY)));
  const q = discoverParams(opts({ hideKids: false }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(q.without_genres, undefined);
});

test('discoverParams builds TV filters: type, first air date, episode length', () => {
  const p = discoverParams(opts({ mediaType: 'tv', tvFormat: 'miniseries', maxEpisodeRuntime: 45, era: '2010s' }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(p.with_type, '2');
  assert.equal(p['with_runtime.lte'], 45);
  assert.equal(p['first_air_date.gte'], '2010-01-01');
  assert.equal(p['primary_release_date.gte'], undefined);
  const without = String(p.without_genres).split(',');
  assert.ok(without.includes(String(NEWS)), 'news is never tonight');
  assert.ok(without.includes(String(KIDS_TV)));
  assert.equal(discoverParams(opts({ mediaType: 'tv' }), { providerIds: [], region: 'AU' }).with_type, '0|2|4');
});

test('pickerGenres uses the type catalog and drops kids genres when hidden', () => {
  const catalog = { movie: [{ id: DRAMA, name: 'Drama' }, { id: FAMILY, name: 'Family' }], tv: [{ id: KIDS_TV, name: 'Kids' }, { id: NEWS, name: 'News' }, { id: DRAMA, name: 'Drama' }] };
  assert.deepEqual(pickerGenres(catalog, opts({ hideKids: true })).map(g => g.id), [DRAMA]);
  assert.equal(pickerGenres(catalog, opts({ hideKids: true }))[0].mood, 'Moving');
  assert.deepEqual(pickerGenres(catalog, opts({ hideKids: false })).map(g => g.id).sort(), [DRAMA, FAMILY].sort());
  assert.deepEqual(pickerGenres(catalog, opts({ mediaType: 'tv', hideKids: true })).map(g => g.id), [DRAMA]);
});

test('matchesOptions filters TV by format and episode length', () => {
  const show = { runtime: 50, seasons: 1, miniseries: false, genre_ids: [DRAMA], release_date: '2018-01-01', vote_average: 8, providers: [{ id: NETFLIX }] };
  const tv = (over) => opts({ mediaType: 'tv', ...over });
  assert.equal(matchesOptions(show, tv({ tvFormat: 'oneSeason' }), [NETFLIX]), true);
  assert.equal(matchesOptions(show, tv({ tvFormat: 'multiSeason' }), [NETFLIX]), false);
  assert.equal(matchesOptions(show, tv({ tvFormat: 'miniseries' }), [NETFLIX]), false);
  assert.equal(matchesOptions({ ...show, miniseries: true }, tv({ tvFormat: 'miniseries' }), [NETFLIX]), true);
  assert.equal(matchesOptions(show, tv({ maxEpisodeRuntime: 30 }), [NETFLIX]), false);
  assert.equal(matchesOptions({ ...show, genre_ids: [KIDS_TV] }, tv({}), [NETFLIX]), false, 'kids hidden by default');
});

test('loadDiscoverPage checks season count for season formats only', async () => {
  _resetPickerCache();
  let detailCalls = 0;
  const client = {
    async discoverTV() {
      return { total_pages: 1, results: [
        { id: 301, name: 'One', poster_path: '/a.jpg' },
        { id: 302, name: 'Many', poster_path: '/b.jpg' },
      ] };
    },
    async getTVDetails(id) {
      detailCalls += 1;
      return { number_of_seasons: id === 301 ? 1 : 4, episode_run_time: [42], genres: [{ id: DRAMA }], first_air_date: '2019-01-01', type: 'Scripted' };
    },
  };
  const one = await loadDiscoverPage({ options: opts({ mediaType: 'tv', tvFormat: 'oneSeason' }), providerIds: [NETFLIX], region: 'AU', client, gapMs: 0 });
  assert.deepEqual(one.pool.map(c => c.id), [301]);
  assert.equal(one.pool[0].seasons, 1);
  assert.equal(one.pool[0].runtime, 42);

  detailCalls = 0;
  const any = await loadDiscoverPage({ options: opts({ mediaType: 'tv', tvFormat: 'any' }), providerIds: [NETFLIX], region: 'AU', client, gapMs: 0 });
  assert.equal(any.pool.length, 2);
  assert.equal(detailCalls, 0, 'no details calls when TMDB can filter it');
});

test('pickerTimeOfDay: 3:30pm to midnight is night', () => {
  const at = (h, m) => new Date(2026, 8, 24, h, m);
  assert.equal(pickerTimeOfDay(at(15, 29)), 'day');
  assert.equal(pickerTimeOfDay(at(15, 30)), 'night');
  assert.equal(pickerTimeOfDay(at(23, 59)), 'night');
  assert.equal(pickerTimeOfDay(at(0, 0)), 'day');
  assert.equal(pickerTimeOfDay(at(9, 0)), 'day');
});

test('pickerSentence fills in answers and greys out the rest', () => {
  const genres = [{ id: COMEDY, name: 'Comedy', mood: 'Funny' }, { id: 53, name: 'Thriller', mood: 'Tense' }];
  const blank = pickerSentence(opts(), { genres, hasServices: true });
  assert.equal(blank.map(p => p.text).join(' '), 'Find me a movie any length, any kind, on my services.');
  assert.deepEqual(blank.filter(p => p.kind === 'placeholder').map(p => p.text), ['any length,', 'any kind,']);

  const full = pickerSentence(opts({ maxRuntime: 120, genreIds: [COMEDY, 53], era: '2010s', minScore: 7 }), { genres, hasServices: true });
  assert.equal(full.map(p => p.text).join(' '), 'Find me a movie under 2 hours, that’s funny or tense, from the 2010s, rated 7+, on my services.');
  assert.ok(full.every(p => p.kind !== 'placeholder'));

  const tv = pickerSentence(opts({ mediaType: 'tv', tvFormat: 'miniseries', maxEpisodeRuntime: 45, onlyServices: false }), { genres, hasServices: true });
  assert.equal(tv.map(p => p.text).join(' '), 'Find me a mini-series with episodes under 45 min, any kind.');
});

test('pickerFiltersSummary and pickerAnswers summarise the options', () => {
  assert.equal(pickerFiltersSummary(opts(), { hasServices: true }), 'My services · No kids or family');
  assert.equal(pickerFiltersSummary(opts({ onlyServices: false, hideKids: false }), { hasServices: true }), 'None');
  const a = pickerAnswers(opts({ maxRuntime: 90, genreIds: [COMEDY], minScore: 8 }), { genres: [{ id: COMEDY, name: 'Comedy' }] });
  assert.deepEqual(a, { type: 'A movie', length: 'Under 90 min', kind: 'Comedy', quality: '8+' });
});

test('a saved request round-trips and keys by viewer', () => {
  const options = { ...defaultPickerOptions({ hasServices: true }), mediaType: 'tv', genreIds: [1, 2], minScore: 7, language: 'ko' };
  const now = 1_000_000;
  const back = parseSavedRequest(serialiseSavedRequest({ options, step: 3, mode: 'surprise' }, now), now + 1000);
  assert.deepEqual(back, { options, step: 3, mode: 'surprise' });
  assert.notEqual(savedRequestKey('a'), savedRequestKey('b'));
  assert.equal(savedRequestKey(null), savedRequestKey(undefined));
});

test('a saved request that is stale, malformed or odd is dropped or cleaned', () => {
  const now = 5_000_000;
  const good = serialiseSavedRequest({ options: defaultPickerOptions(), step: 1, mode: 'five' }, now);
  assert.equal(parseSavedRequest(good, now + SAVED_REQUEST_TTL_MS + 1), null);
  assert.equal(parseSavedRequest('not json', now), null);
  assert.equal(parseSavedRequest(null, now), null);
  assert.equal(parseSavedRequest(JSON.stringify({ v: 2, savedAt: now }), now), null);
  const odd = JSON.stringify({
    v: 1, savedAt: now, step: 99, mode: 'lots',
    options: { mediaType: 'radio', genreIds: [1, 'x', 2.5], maxRuntime: '120', hideKids: 'yes', extra: true },
  });
  const cleaned = parseSavedRequest(odd, now);
  assert.equal(cleaned.options.mediaType, 'movie');
  assert.deepEqual(cleaned.options.genreIds, [1]);
  assert.equal(cleaned.options.maxRuntime, null);
  assert.equal(cleaned.options.hideKids, true);
  assert.equal('extra' in cleaned.options, false);
  assert.equal(cleaned.step, 3);
  assert.equal(cleaned.mode, 'five');
});


// Opaque fixture picks (negative ids, never real TMDB titles).
const pick = (n, extra = {}) => ({ id: -n, media_type: 'movie', title: `Fixture ${n}`, poster_path: null, backdrop_path: null, release_date: '2019-01-01', genre_ids: [], runtime: 100, seasons: null, miniseries: false, vote_average: 7, providers: [], onWatchlist: false, ...extra });

test('the page session round-trips results and expires', () => {
  const now = 10_000_000;
  const options = { ...defaultPickerOptions(), maxRuntime: 120 };
  const value = serialiseSession({ options, step: 3, phase: 'results', mode: 'five', results: [pick(1), pick(2)], canSpinAgain: true }, now);
  const back = parseSession(value, now + 1000);
  assert.equal(back.phase, 'results');
  assert.deepEqual(back.results.map(r => r.id), [-1, -2]);
  assert.equal(back.canSpinAgain, true);
  assert.equal(back.options.maxRuntime, 120);
  assert.equal(parseSession(value, now + PICKER_SESSION_TTL_MS + 1), null);
});

test('a session never comes back mid-spin or with the pop-up open', () => {
  const now = 1;
  for (const phase of ['spinning', 'locked', 'error']) {
    const back = parseSession(serialiseSession({ options: defaultPickerOptions(), step: 2, phase, mode: 'five', results: [pick(1)], canSpinAgain: true }, now), now);
    assert.equal(back.phase, 'setup');
    assert.deepEqual(back.results, []);
  }
  const bad = JSON.stringify({ v: 1, savedAt: now, phase: 'results', results: [{ id: 'x' }, pick(3)] });
  assert.deepEqual(parseSession(bad, now).results.map(r => r.id), [-3]);
});

test('saved searches add newest first, replace duplicates and cap', () => {
  let list = [];
  for (let i = 1; i <= SAVED_SEARCH_LIMIT + 2; i++) {
    list = addSavedSearch(list, { label: `L${i}`, options: defaultPickerOptions(), mode: 'five', results: [pick(i)] }, i);
  }
  assert.equal(list.length, SAVED_SEARCH_LIMIT);
  assert.equal(list[0].label, `L${SAVED_SEARCH_LIMIT + 2}`);
  list = addSavedSearch(list, { label: 'again', options: defaultPickerOptions(), mode: 'five', results: [pick(5)] }, 99);
  assert.equal(list.filter(i => i.results[0].id === -5).length, 1);
  assert.equal(list[0].label, 'again');
  assert.deepEqual(parseSavedSearches(serialiseSavedSearches(list)).map(i => i.id), list.map(i => i.id));
  assert.deepEqual(parseSavedSearches('nope'), []);
});

test('saved search labels drop "Find me" and start with a capital', () => {
  assert.equal(savedSearchLabel([{ text: 'Find me' }, { text: 'a movie' }, { text: 'under 2 hours.' }]), 'A movie under 2 hours.');
});

// Keyword-backed TV genres. Keyword ids are opaque fixture values from a fake client.
test('shows get Horror, Romance and Thriller from the movie catalog as keyword genres', () => {
  const catalog = { movie: [{ id: 27, name: 'Horror' }, { id: 10749, name: 'Romance' }, { id: 53, name: 'Thriller' }], tv: [{ id: 18, name: 'Drama' }] };
  const tv = pickerGenres(catalog, opts({ mediaType: 'tv', hideKids: true }));
  assert.deepEqual(tv.map(g => g.name).sort(), ['Drama', 'Horror', 'Romance', 'Thriller']);
  const horror = tv.find(g => g.name === 'Horror');
  assert.equal(horror.id, -27);
  assert.equal(horror.mood, 'Scary');
  assert.equal(pickerGenres(catalog, opts({ mediaType: 'movie' })).some(g => g.id < 0), false);
});

test('keyword genres resolve by exact name and are shared for the session', async () => {
  _resetPickerCache();
  let calls = 0;
  const client = { async searchKeyword(q) { calls++; return { results: [{ id: 9001, name: q }, { id: 9002, name: `${q} movie` }] }; } };
  const map = await resolveKeywordGenres([-27, 18], client);
  assert.deepEqual(Object.keys(map), ['-27']);
  assert.ok(map[-27].includes(9001));
  assert.equal(map[-27].includes(9002), false);
  const before = calls;
  await resolveKeywordGenres([-27], client);
  assert.equal(calls, before, 'second lookup served from cache');
});

test('keyword genres go in with_keywords and are queried apart from real genres', async () => {
  const options = { ...opts({ mediaType: 'tv', genreIds: [18, -27] }), keywordGenres: { [-27]: [9001, 9003] } };
  const seen = [];
  const client = {
    async discoverTV(params) {
      seen.push(params);
      return params.with_keywords
        ? { total_pages: 3, results: [{ id: 1, name: 'Scary', poster_path: '/a.jpg', genre_ids: [9648] }] }
        : { total_pages: 5, results: [{ id: 2, name: 'Moving', poster_path: '/b.jpg', genre_ids: [18] }] };
    },
  };
  const { pool, totalPages } = await loadDiscoverPage({ options, providerIds: [], region: 'AU', client });
  assert.equal(seen.length, 2);
  assert.equal(seen.find(p => p.with_keywords).with_keywords, '9001|9003');
  assert.equal(seen.find(p => p.with_keywords).with_genres, undefined);
  assert.equal(seen.find(p => !p.with_keywords).with_genres, '18');
  assert.deepEqual(pool.map(c => c.id).sort(), [1, 2]);
  assert.deepEqual(pool.find(c => c.id === 1).kw_genres, [-27]);
  assert.equal(totalPages, 5);
});

test('a keyword genre with no keyword found matches nothing, not everything', async () => {
  let fetched = 0;
  const client = { async discoverTV() { fetched++; return { results: [{ id: 3, name: 'Any', poster_path: '/c.jpg' }] }; } };
  const options = { ...opts({ mediaType: 'tv', genreIds: [-10749] }), keywordGenres: { [-10749]: [] } };
  const { pool } = await loadDiscoverPage({ options, providerIds: [], region: 'AU', client });
  assert.equal(fetched, 0);
  assert.deepEqual(pool, []);
});

test('watchlist shows match a keyword genre through their keywords', () => {
  const options = { ...opts({ mediaType: 'tv', genreIds: [-53], onlyServices: false }), keywordGenres: { [-53]: [9010] } };
  const base = { id: 5, media_type: 'tv', title: 'T', genre_ids: [80], runtime: 45, seasons: 2, miniseries: false, vote_average: 7, release_date: '2020-01-01', providers: [] };
  assert.equal(matchesOptions({ ...base, keyword_ids: [9010] }, options, []), true);
  assert.equal(matchesOptions({ ...base, keyword_ids: [1] }, options, []), false);
});

test('result meta: movie shows year, runtime and score; a show its format', async () => {
  const { TONIGHT_PICKER: P } = await import('../../copy/tonightPicker.js');
  assert.equal(
    pickResultMeta({ media_type: 'movie', release_date: '2024-10-25', runtime: 120, vote_average: 7.4 }),
    ['2024', P.minutes(120), P.score10(7.4)].join(' · '),
  );
  assert.equal(
    pickResultMeta({ media_type: 'tv', release_date: '2021-01-01', miniseries: true, runtime: 50 }),
    ['2021', P.miniseries, P.episodeMinutes(50)].join(' · '),
  );
  assert.equal(pickResultMeta({ media_type: 'tv', seasons: 3 }), P.seasons(3));
  assert.equal(pickResultMeta({ media_type: 'movie' }), '');
});

// ── The top pick's reason and where to watch (Nov 19) ──

const REASON_GENRES = [
  { id: 12, name: 'Adventure', mood: 'Adventurous' },
  { id: 35, name: 'Comedy', mood: 'Funny' },
  { id: 53, name: 'Thriller', mood: 'Tense' },
];
const baseOptions = { mediaType: 'movie', genreIds: [], maxRuntime: null, maxEpisodeRuntime: null, era: 'any', minScore: null };

test('pickReason names only the asked-for moods the pick actually has, then length and era', () => {
  const item = { id: 1, genre_ids: [12, 18] };
  const options = { ...baseOptions, genreIds: [12, 35], maxRuntime: 120, era: '2010s' };
  assert.equal(pickReason(item, options, { genres: REASON_GENRES }), 'You asked for adventurous, under 2 hours, from the 2010s.');
});

test('pickReason adds the watchlist line, and says nothing when nothing was asked', () => {
  assert.equal(pickReason({ id: 1, genre_ids: [], onWatchlist: true }, baseOptions), 'It’s on your watchlist.');
  assert.equal(pickReason({ id: 1, genre_ids: [12] }, baseOptions, { genres: REASON_GENRES }), null);
});

test('pickReason uses the episode length for a show and counts keyword genres', () => {
  const item = { id: 2, genre_ids: [], kw_genres: [53] };
  const options = { ...baseOptions, mediaType: 'tv', genreIds: [53, 35], maxEpisodeRuntime: 30, maxRuntime: 90 };
  assert.equal(pickReason(item, options, { genres: REASON_GENRES }), 'You asked for tense, with episodes under 30 min.');
});

test('joinWithAnd reads like a sentence', () => {
  assert.equal(joinWithAnd([]), '');
  assert.equal(joinWithAnd(['Max']), 'Max');
  assert.equal(joinWithAnd(['Max', 'Hulu']), 'Max and Hulu');
  assert.equal(joinWithAnd(['Max', 'Hulu', 'Netflix']), 'Max, Hulu and Netflix');
});

test('pickWhereToWatch: loading, none, and at most three services', () => {
  assert.equal(pickWhereToWatch(null), null);
  assert.equal(pickWhereToWatch([]), 'Not on a streaming service in your region');
  const four = ['Max', 'Hulu', 'Netflix', 'Peacock'].map((name, id) => ({ id, name }));
  assert.equal(pickWhereToWatch(four), 'Streaming on Max, Hulu and Netflix');
});

test('pickWhereToWatch names a service once, not once per ad tier', () => {
  const tiers = ['Netflix', 'Netflix Standard with Ads', 'Hulu'].map((name, id) => ({ id, name }));
  assert.equal(pickWhereToWatch(tiers), 'Streaming on Netflix and Hulu');
  assert.equal(providerBaseName('Amazon Prime Video with Ads'), 'Amazon Prime Video');
  assert.equal(providerBaseName('Pluto TV'), 'Pluto TV');
});

test('Hide kids and family also leaves out animation, unless Animation was picked', () => {
  const ANIMATION = 16;
  assert.ok(hiddenKidsGenreIds(opts({ hideKids: true })).has(ANIMATION));
  assert.equal(hiddenKidsGenreIds(opts({ hideKids: true, genreIds: [ANIMATION] })).has(ANIMATION), false);
  assert.equal(hiddenKidsGenreIds(opts({ hideKids: false })).size, 0);
  const p = discoverParams(opts({ hideKids: true }), { providerIds: [NETFLIX], region: 'US' });
  assert.ok(String(p.without_genres).split(',').includes(String(ANIMATION)));
  // Howl's Moving Castle: tagged Animation, Fantasy, Adventure; no Family tag.
  const howl = { runtime: 119, genre_ids: [ANIMATION, 14, 12], release_date: '2004-11-19', vote_average: 8.4, original_language: 'ja', providers: [{ id: NETFLIX }] };
  assert.equal(matchesOptions(howl, opts({ hideKids: true }), [NETFLIX]), false);
  assert.equal(matchesOptions(howl, opts({ hideKids: false }), [NETFLIX]), true);
});

test('loadPickProviders lists the region\'s streaming services, the viewer\'s own first', async () => {
  const client = {
    getMovieDetails: async () => ({
      'watch/providers': { results: { US: { flatrate: [
        { provider_id: 8, provider_name: 'Netflix', logo_path: null },
        { provider_id: 1899, provider_name: 'Max', logo_path: null },
      ] } } },
    }),
  };
  const providers = await loadPickProviders({ id: 990001, media_type: 'movie' }, { region: 'US', providerIds: [1899], client });
  assert.deepEqual(providers.map(p => p.name), ['Max', 'Netflix']);
  assert.equal(await loadPickProviders({ id: 990002, media_type: 'movie' }, { region: '', client }), null);
});

// ── A typed subject ("movies about zoos", pickerFromText.js) ────────────────
// Keyword ids here are stand-ins handed to the functions, not TMDB's.

test('discoverParams asks TMDB for a subject: any id of one, every one of two', async () => {
  const { pickerSubjects } = await import('../../tonightPicker.js');
  const one = discoverParams(opts({ subjects: [{ name: 'zoos', ids: [11, 12] }] }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(one.with_keywords, '11|12');
  const two = discoverParams(opts({ subjects: [{ name: 'zoos', ids: [11, 12] }, { name: 'robots', ids: [21] }] }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(two.with_keywords, '11,21');
  assert.equal(discoverParams(opts({}), { providerIds: [NETFLIX], region: 'AU' }).with_keywords, undefined);
  // Malformed subjects from storage are dropped, not sent.
  assert.deepEqual(pickerSubjects([{ name: 'zoos', ids: [] }, { name: '', ids: [1] }, { name: 'x', ids: ['1'] }, null]), []);
});

test('a subject is in the sentence, the reason and the draw count, never in the payload as words', async () => {
  const { pickerSentence, pickerDrawPayload } = await import('../../tonightPicker.js');
  const options = opts({ maxRuntime: 120, subjects: [{ name: 'zoos', ids: [11] }] });
  assert.ok(pickerSentence(options).some(p => p.kind === 'filled' && p.text.startsWith('about zoos')));
  assert.equal(pickReason({ id: 1, genre_ids: [] }, options), 'You asked for under 2 hours, about zoos.');
  assert.equal(pickReason({ id: 1, genre_ids: [] }, { ...options, maxRuntime: null }), 'You asked for something about zoos.');
  const payload = pickerDrawPayload(options, { mode: 'five', resultCount: 5, reroll: false, hasServices: true });
  assert.equal(payload.subject_count, 1);
  assert.ok(!JSON.stringify(payload).includes('zoos'));
});

test('a subject survives being stored, and a watchlist title must carry it', async () => {
  const { serialiseSavedRequest, parseSavedRequest, matchesOptions } = await import('../../tonightPicker.js');
  const options = opts({ subjects: [{ name: 'zoos', ids: [11] }] });
  const back = parseSavedRequest(serialiseSavedRequest({ options, step: 0, mode: 'five' }));
  assert.deepEqual(back.options.subjects, [{ name: 'zoos', ids: [11] }]);
  assert.equal('subjects' in parseSavedRequest(serialiseSavedRequest({ options: opts({}), step: 0, mode: 'five' })).options, false);

  const plain = opts({ onlyServices: false, maxRuntime: null, genreIds: [], subjects: [{ name: 'zoos', ids: [11] }] });
  const title = { id: 1, media_type: 'movie', runtime: 100, genre_ids: [], release_date: '2020-01-01', vote_average: 7, providers: [] };
  assert.equal(matchesOptions({ ...title, keyword_ids: [11, 5] }, plain, []), true);
  assert.equal(matchesOptions({ ...title, keyword_ids: [5] }, plain, []), false);
  assert.equal(matchesOptions({ ...title, keyword_ids: [] }, plain, []), false);
  // A discover result lists no keywords: TMDB already matched it.
  assert.equal(matchesOptions(title, plain, []), true);
});

// ── "Like a title" (pickerFromText.js). Ids are stand-ins, not TMDB's. ──────

const LIKE = { id: 500, mediaType: 'tv', title: 'Succession', year: '2018' };
const rec = (id, over = {}) => ({ id, name: `Show ${id}`, poster_path: '/p.jpg', first_air_date: '2019-01-01', genre_ids: [18], vote_average: 8, original_language: 'en', ...over });

test('resolvePickerLike reads keywords, genres and recommendations once, and forgets a failure', async () => {
  const { resolvePickerLike, _resetPickerCache } = await import('../../tonightPicker.js');
  _resetPickerCache();
  let calls = 0;
  const client = { getTVDetails: async () => { calls += 1; return { keywords: { results: [{ id: 7 }, { id: 8 }] }, genres: [{ id: 18 }], recommendations: { results: [rec(1)] } }; } };
  const found = await resolvePickerLike(LIKE, client);
  assert.deepEqual([found.keywordIds, found.genreIds, found.recs.length, found.title], [[7, 8], [18], 1, 'Succession']);
  await resolvePickerLike(LIKE, client);
  assert.equal(calls, 1);
  _resetPickerCache();
  await assert.rejects(resolvePickerLike(LIKE, { getTVDetails: async () => null }));
  assert.equal((await resolvePickerLike(LIKE, client)).keywordIds.length, 2);
  _resetPickerCache();
});

test('loadLikePool keeps the recommendations that fit, without the title itself or watched ones', async () => {
  const { loadLikePool } = await import('../../tonightPicker.js');
  const like = { ...LIKE, keywordIds: [7], genreIds: [18], recs: [
    rec(1), rec(2, { vote_average: 5 }), rec(3, { first_air_date: '1995-01-01' }), rec(4), rec(500), rec(5, { poster_path: null }), rec(6, { original_language: 'ko' }),
  ] };
  const options = opts({ mediaType: 'tv', onlyServices: false, minScore: 7, era: '2010s', language: 'en', like });
  const noDetails = { getTVDetails: async () => { throw new Error('no details needed'); } };
  const { pool } = await loadLikePool({ options, providerIds: [], region: 'AU', excludeIds: new Set([4]), client: noDetails });
  assert.deepEqual(pool.map(c => c.id), [1]);
  // The other kind of title has no recommendations to offer.
  assert.deepEqual((await loadLikePool({ options: { ...options, mediaType: 'movie' }, providerIds: [], region: 'AU', client: noDetails })).pool, []);
});

test('loadLikePool reads details only when the request needs them', async () => {
  const { loadLikePool, _resetPickerCache } = await import('../../tonightPicker.js');
  _resetPickerCache();
  const like = { ...LIKE, keywordIds: [7], genreIds: [18], recs: [rec(1), rec(2)] };
  const runtimes = { 1: 25, 2: 55 };
  const client = { getTVDetails: async (id) => ({ episode_run_time: [runtimes[id]], genres: [{ id: 18 }], first_air_date: '2019-01-01', number_of_seasons: 2 }) };
  const options = opts({ mediaType: 'tv', onlyServices: false, maxEpisodeRuntime: 30, like });
  const { pool } = await loadLikePool({ options, providerIds: [], region: 'AU', client, gapMs: 0 });
  assert.deepEqual(pool.map(c => [c.id, c.runtime]), [[1, 25]]);
  _resetPickerCache();
});

test('discoverParams widens a "like" search by its keywords, and its genres for the same kind', async () => {
  const { likeCanWiden } = await import('../../tonightPicker.js');
  const like = { ...LIKE, keywordIds: [1, 2, 3, 4, 5, 6, 7, 8, 9], genreIds: [18, 35, 80] };
  const tv = discoverParams(opts({ mediaType: 'tv', like }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(tv.with_keywords, '1|2|3|4|5|6|7|8');
  assert.equal(tv.with_genres, '18,35');
  // The other kind: keywords only. A chosen mood keeps its own genres. A subject keeps with_keywords.
  assert.equal(discoverParams(opts({ like }), { providerIds: [NETFLIX], region: 'AU' }).with_genres, undefined);
  assert.equal(discoverParams(opts({ mediaType: 'tv', genreIds: [DRAMA], like }), { providerIds: [NETFLIX], region: 'AU' }).with_genres, String(DRAMA));
  assert.equal(discoverParams(opts({ mediaType: 'tv', like, subjects: [{ name: 'zoos', ids: [11] }] }), { providerIds: [NETFLIX], region: 'AU' }).with_keywords, '11');
  // Before its details are read, and with no keywords, there is nothing to widen with.
  assert.equal(discoverParams(opts({ mediaType: 'tv', like: LIKE }), { providerIds: [NETFLIX], region: 'AU' }).with_keywords, undefined);
  assert.equal(likeCanWiden(opts({ like: LIKE })), false);
  assert.equal(likeCanWiden(opts({ like })), true);
});

test('"like" is stored as four fields, worded in the reason, and counted without the title', async () => {
  const { serialiseSavedRequest, parseSavedRequest, pickerDrawPayload, pickerSentence } = await import('../../tonightPicker.js');
  const options = opts({ maxRuntime: null, like: { ...LIKE, keywordIds: [7], recs: [rec(1)] } });
  assert.deepEqual(parseSavedRequest(serialiseSavedRequest({ options, step: 0, mode: 'five' })).options.like, LIKE);
  assert.equal('like' in parseSavedRequest(serialiseSavedRequest({ options: opts({ like: { id: 'x' } }), step: 0, mode: 'five' })).options, false);
  assert.equal(pickReason({ id: 1, genre_ids: [] }, options), 'You asked for something like Succession.');
  assert.equal(pickReason({ id: 1, genre_ids: [] }, { ...options, maxRuntime: 120, subjects: [{ name: 'zoos', ids: [11] }] }), 'You asked for under 2 hours, about zoos, like Succession.');
  assert.ok(pickerSentence(options).some(p => p.text.startsWith('like Succession')));
  const payload = pickerDrawPayload(options, { mode: 'five', resultCount: 5, reroll: false, hasServices: true });
  assert.equal(payload.has_like, true);
  assert.ok(!JSON.stringify(payload).includes('Succession'));
});

// ── A keyword-backed mood beside a subject or "like" (shows: scary, romantic, gripping) ──

test('a subject beside a keyword mood asks once per mood keyword, subject AND that keyword', async () => {
  const { loadDiscoverPage } = await import('../../tonightPicker.js');
  const HORROR = -27;
  const asked = [];
  const client = { discoverTV: async (params) => { asked.push(params.with_keywords); return { results: [{ id: asked.length, name: `Show ${asked.length}`, poster_path: '/p.jpg', genre_ids: [18] }], total_pages: 1 }; } };
  const options = opts({ mediaType: 'tv', onlyServices: false, genreIds: [HORROR], keywordGenres: { [HORROR]: [31, 32, 33, 34, 35] }, subjects: [{ name: 'zoos', ids: [11, 12] }] });
  const { pool } = await loadDiscoverPage({ options, providerIds: [], region: 'AU', client, gapMs: 0 });
  assert.deepEqual(asked, ['11,31', '11,32', '11,33', '11,34']);
  assert.equal(pool.length, 4);
  assert.ok(pool.every(c => c.kw_genres.includes(HORROR)), 'each pick has the mood, so the reason can name it');

  // TMDB has no keyword for the mood: nothing matches, and nothing is asked.
  asked.length = 0;
  const empty = await loadDiscoverPage({ options: { ...options, keywordGenres: {} }, providerIds: [], region: 'AU', client, gapMs: 0 });
  assert.deepEqual([asked.length, empty.pool.length], [0, 0]);

  // A real genre beside it is still "either": its own query, with the subject alone.
  asked.length = 0;
  await loadDiscoverPage({ options: { ...options, genreIds: [DRAMA, HORROR], keywordGenres: { [HORROR]: [31] } }, providerIds: [], region: 'AU', client, gapMs: 0 });
  assert.deepEqual(asked.sort(), ['11,31', '11|12']);
});

test('"like" beside a keyword mood keeps the mood and the title\'s genres', () => {
  const HORROR = -27;
  const like = { ...LIKE, keywordIds: [1, 2, 3], genreIds: [18, 35] };
  const p = discoverParams(opts({ mediaType: 'tv', genreIds: [HORROR], keywordGenres: { [HORROR]: [31, 32] }, like }), { providerIds: [NETFLIX], region: 'AU' });
  assert.equal(p.with_keywords, '31|32');
  assert.equal(p.with_genres, '18,35');
});

// ── Every mood, decades and a named service (26 Dec 2026) ───────────────────

// Genre ids from MOOD_GENRES (TMDB's fixed genre catalog), never typed here.
const FUNNY = MOOD_GENRES.funny.movie;
const ANIMATED = MOOD_GENRES.animated.movie;
const GRIPPING = MOOD_GENRES.gripping.movie;

test('pickerMoodGroups groups a request\'s genres by mood', () => {
  assert.deepEqual(pickerMoodGroups({ mediaType: 'movie', genreIds: [...FUNNY, ...GRIPPING] }), [FUNNY, GRIPPING]);
  assert.deepEqual(pickerMoodGroups({ mediaType: 'movie', genreIds: [37, ...FUNNY] }), [[37], FUNNY]);
  assert.equal(matchesAllMoods(opts({ genreIds: [...FUNNY, ...ANIMATED], allMoods: true })), true);
  assert.equal(matchesAllMoods(opts({ genreIds: [...FUNNY, ...ANIMATED] })), false);
  // One mood with several genres is still one mood: any of them will do.
  assert.equal(matchesAllMoods(opts({ genreIds: GRIPPING, allMoods: true })), false);
});

test('matchesOptions with every mood needs one genre of each', () => {
  const options = opts({ genreIds: [...FUNNY, ...GRIPPING], allMoods: true, onlyServices: false });
  const base = { id: 9, media_type: 'movie', title: 'T', runtime: 100, vote_average: 7, release_date: '2015-01-01', providers: [] };
  assert.equal(matchesOptions({ ...base, genre_ids: [...FUNNY, GRIPPING[1]] }, options, []), true);
  assert.equal(matchesOptions({ ...base, genre_ids: FUNNY }, options, []), false);
  assert.equal(matchesOptions({ ...base, genre_ids: FUNNY }, { ...options, allMoods: false }, []), true);
});

test('discoverParams requires every genre (comma) when every mood is asked for', () => {
  assert.equal(discoverParams(opts({ genreIds: [...FUNNY, ...ANIMATED], allMoods: true }), { providerIds: [], region: 'AU' }).with_genres, [...FUNNY, ...ANIMATED].join(','));
  assert.equal(discoverParams(opts({ genreIds: [...FUNNY, ...ANIMATED] }), { providerIds: [], region: 'AU' }).with_genres, [...FUNNY, ...ANIMATED].join('|'));
});

test('loadDiscoverPage asks once per pairing of the moods\' genres and merges them', async () => {
  const seen = [];
  const client = {
    async discoverMovies(params) {
      seen.push(params.with_genres);
      const ids = params.with_genres.split(',').map(Number);
      return { total_pages: 2, results: [{ id: ids.reduce((a, b) => a * 1000 + b, 0), title: 'x', poster_path: '/p.jpg', genre_ids: ids }] };
    },
  };
  const options = opts({ genreIds: [...FUNNY, ...GRIPPING], allMoods: true, onlyServices: false });
  const { pool } = await loadDiscoverPage({ options, providerIds: [], region: 'AU', client });
  assert.deepEqual(seen.sort(), GRIPPING.map(g => `${FUNNY[0]},${g}`).sort());
  assert.equal(pool.length, GRIPPING.length);
});

test('every mood across two keyword-backed show genres requires one keyword of each', () => {
  const options = { ...opts({ mediaType: 'tv', genreIds: [-27, -10749], allMoods: true }), keywordGenres: { [-27]: [9001, 9002], [-10749]: [9005] } };
  const params = discoverParams(options, { providerIds: [], region: 'AU' });
  assert.equal(params.with_keywords, '9001,9005');
  assert.equal(params.with_genres, undefined);
});

test('rankPartialMatches puts the titles with the most moods first, new ones before shown ones', () => {
  const options = opts({ genreIds: [...FUNNY, ...ANIMATED, ...GRIPPING], allMoods: true });
  const t = (id, genre_ids) => ({ id, genre_ids });
  const pool = [t(1, FUNNY), t(2, [...FUNNY, ...ANIMATED]), t(3, [99]), t(4, [GRIPPING[0], ...ANIMATED]), t(5, ANIMATED)];
  assert.equal(moodGroupsMatched(pool[1], options), 2);
  assert.deepEqual(rankPartialMatches(pool, options).map(c => c.id), [2, 4, 1, 5]);
  assert.deepEqual(rankPartialMatches(pool, options, { seen: new Set([2]) }).map(c => c.id), [4, 1, 5, 2]);
});

test('a typed decade is that decade only, and is never a chip', () => {
  assert.deepEqual(discoverParams(opts({ era: '1980s' }), { providerIds: [], region: 'AU' })['primary_release_date.gte'], '1980-01-01');
  assert.deepEqual(discoverParams(opts({ era: '1980s' }), { providerIds: [], region: 'AU' })['primary_release_date.lte'], '1989-12-31');
  assert.equal(pickerEra('1920s').gte(), '1920-01-01');
  assert.equal(pickerEra('nonsense').id, 'any');
  assert.ok(PICKER_DECADES.every(id => pickerEra(id).id === id));
  const sentence = pickerSentence(opts({ era: '1980s' })).map(p => p.text).join(' ');
  assert.match(sentence, /from the 1980s/);
});

test('every mood, a decade and a service survive being stored, and read in the sentence', () => {
  const options = opts({ genreIds: [...FUNNY, ...ANIMATED], allMoods: true, era: '1970s', service: { name: 'Netflix', ids: [NETFLIX] } });
  const back = parseSavedRequest(serialiseSavedRequest({ options, step: 3, mode: 'five' }));
  assert.equal(back.options.allMoods, true);
  assert.equal(back.options.era, '1970s');
  assert.deepEqual(back.options.service, { name: 'Netflix', ids: [NETFLIX] });
  assert.equal(pickerService({ name: 'X', ids: ['8'] }), null);
  const genres = [{ id: FUNNY[0], name: 'Comedy', mood: 'Funny' }, { id: ANIMATED[0], name: 'Animation', mood: 'Animated' }];
  const text = pickerSentence(options, { genres, hasServices: true }).map(p => p.text).join(' ');
  assert.match(text, /funny and animated/);
  assert.match(text, /on Netflix\./);
  assert.doesNotMatch(text, /my services/);
});

test('loadLikePool keeps only recommendations with every mood when every mood is asked for', async () => {
  const { loadLikePool } = await import('../../tonightPicker.js');
  const FUNNY_TV = MOOD_GENRES.funny.tv;
  const ANIMATED_TV = MOOD_GENRES.animated.tv;
  const like = { ...LIKE, keywordIds: [7], genreIds: [18], recs: [
    rec(1, { genre_ids: [...FUNNY_TV, ...ANIMATED_TV] }), rec(2, { genre_ids: FUNNY_TV }), rec(3, { genre_ids: ANIMATED_TV }),
  ] };
  const options = opts({ mediaType: 'tv', onlyServices: false, like, genreIds: [...FUNNY_TV, ...ANIMATED_TV], allMoods: true });
  const noDetails = { getTVDetails: async () => { throw new Error('no details needed'); } };
  const { pool } = await loadLikePool({ options, providerIds: [], region: 'AU', client: noDetails });
  assert.deepEqual(pool.map(c => c.id), [1]);
  const any = await loadLikePool({ options: { ...options, allMoods: false }, providerIds: [], region: 'AU', client: noDetails });
  assert.deepEqual(any.pool.map(c => c.id), [1, 2, 3]);
});
