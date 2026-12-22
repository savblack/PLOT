import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_SETUP_TITLE_TARGET, parseHomeSetup, serialiseHomeSetup, deriveHomeSetup, homeStageBMode,
  countOwnTitles, greetingPart, homeDateLine, episodesOutToday, runtimeLabel, homeUpNextRows,
  savedSeed, railTitles, serviceNames,
} from '../../homeStageB.js';
import { alertsChosen } from '../../useHomeSetupAlerts.js';
import { HOME_STAGE_B } from '../../copy/homeStageB.js';

test('the setup card state survives a round trip and bad values', () => {
  assert.deepEqual(parseHomeSetup(null), { dismissed: false });
  assert.deepEqual(parseHomeSetup('not json'), { dismissed: false });
  assert.deepEqual(parseHomeSetup(serialiseHomeSetup({ dismissed: true })), { dismissed: true });
});

test('setup steps tick from data and the first open one is current', () => {
  const fresh = deriveHomeSetup({});
  assert.equal(fresh.doneCount, 0);
  assert.deepEqual(fresh.steps.map(s => s.current), [true, false, false]);

  const fivePicked = deriveHomeSetup({ titlesCount: HOME_SETUP_TITLE_TARGET });
  assert.equal(fivePicked.doneCount, 1);
  assert.equal(fivePicked.steps.find(s => s.current)?.id, 'services');

  // Four titles is not five, and a later step can be done first.
  const outOfOrder = deriveHomeSetup({ titlesCount: 4, alertsOn: true });
  assert.equal(outOfOrder.steps.find(s => s.current)?.id, 'titles');
  assert.equal(outOfOrder.titlesCount, 4);
  assert.equal(outOfOrder.doneCount, 1);

  const all = deriveHomeSetup({ titlesCount: 12, servicesCount: 2, alertsOn: true });
  assert.equal(all.allDone, true);
  assert.equal(all.titlesCount, HOME_SETUP_TITLE_TARGET);
  assert.equal(all.steps.some(s => s.current), false);
});

test('Home has three faces', () => {
  const open = deriveHomeSetup({ titlesCount: 5 });
  assert.equal(homeStageBMode({ setup: open, state: { dismissed: false }, titlesCount: 5 }), 'new');
  assert.equal(homeStageBMode({ setup: deriveHomeSetup({}), state: { dismissed: false }, titlesCount: 0 }), 'skipped');
  assert.equal(homeStageBMode({ setup: open, state: { dismissed: true }, titlesCount: 5 }), 'returning');
  // Read-only movies and TV: no card about adding titles, whatever is saved.
  assert.equal(homeStageBMode({ setup: open, state: { dismissed: false }, titlesCount: 5, readOnly: true }), 'returning');
  assert.equal(homeStageBMode({ setup: deriveHomeSetup({}), state: { dismissed: false }, titlesCount: 0, readOnly: true }), 'returning');
  const all = deriveHomeSetup({ titlesCount: 5, servicesCount: 1, alertsOn: true });
  assert.equal(homeStageBMode({ setup: all, state: { dismissed: false }, titlesCount: 5 }), 'returning');
});

test('own titles count once across lists', () => {
  const watchlist = [{ tmdb_id: -1, media_type: 'tv' }, { tmdb_id: -2, media_type: 'movie' }];
  const watching = [{ tmdb_id: -1 }];
  const history = [{ tmdb_id: -2, media_type: 'movie' }, { tmdb_id: -2, media_type: 'tv' }];
  assert.equal(countOwnTitles(watchlist, watching, history, null), 3);
});

test('greeting follows the clock', () => {
  assert.equal(greetingPart(new Date(2026, 11, 2, 7)), 'morning');
  assert.equal(greetingPart(new Date(2026, 11, 2, 13)), 'afternoon');
  assert.equal(greetingPart(new Date(2026, 11, 2, 20)), 'evening');
  assert.equal(greetingPart(new Date(2026, 11, 2, 2)), 'evening');
  assert.equal(homeDateLine(new Date(2026, 11, 2, 20)), 'Wednesday, December 2');
  assert.equal(HOME_STAGE_B.greeting.evening('Sam'), 'Good evening, Sam.');
  assert.equal(HOME_STAGE_B.greeting.evening(''), 'Good evening.');
});

test('episodes out today are counted from calendar events', () => {
  const events = [
    { type: 'episode', date: '2026-12-02' },
    { type: 'episode', date: '2026-12-02' },
    { type: 'episode', date: '2026-12-03' },
    { type: 'movie', date: '2026-12-02' },
  ];
  assert.equal(episodesOutToday(events, '2026-12-02'), 2);
  assert.equal(HOME_STAGE_B.episodesTonight(2), 'Two new episodes tonight.');
  assert.equal(HOME_STAGE_B.episodesTonight(1), 'One new episode tonight.');
  assert.equal(HOME_STAGE_B.episodesTonight(12), '12 new episodes tonight.');
});

test('runtime labels', () => {
  assert.equal(runtimeLabel(166), '2h 46m');
  assert.equal(runtimeLabel(120), '2h');
  assert.equal(runtimeLabel(58), '58m');
  assert.equal(runtimeLabel(null), '');
});

test('Up next leads with shows in progress, then saved titles, never twice', () => {
  const continueItems = [{ tmdbId: -10, title: 'Show A', posterPath: null, season: 2, episode: 5, latest: false, progress: 0.4, episodesLeft: 3, minutesLeft: 120 }];
  const watching = [{ tmdb_id: -10 }, { tmdb_id: -11 }];
  const watchlist = [
    { tmdb_id: -10, media_type: 'tv', title: 'Show A' },
    { tmdb_id: -11, media_type: 'tv', title: 'Caught up' },
    { tmdb_id: -12, media_type: 'movie', title: 'Film', runtime: 166 },
    { tmdb_id: -13, media_type: 'tv', title: 'Anime', genre_ids: [16], original_language: 'ja' },
    { tmdb_id: -14, media_type: 'movie', title: 'Over the limit' },
  ];
  const rows = homeUpNextRows({ continueItems, watching, watchlist, kindById: new Map([[-10, 'anime']]) });
  assert.deepEqual(rows.map(r => r.key), ['tv:-10', 'movie:-12', 'tv:-13']);
  assert.equal(rows[0].kind, 'anime');
  assert.equal(rows[0].source, 'watching');
  assert.equal(rows[0].episode, 5);
  assert.equal(rows[1].runtime, 166);
  assert.equal(rows[1].season, null);
  assert.equal(rows[2].kind, 'anime');
  assert.deepEqual([rows[2].season, rows[2].episode], [1, 1]);
  assert.deepEqual(homeUpNextRows({}), []);
});

test('the saved seed prefers a show', () => {
  assert.equal(savedSeed([]), null);
  assert.deepEqual(savedSeed([{ tmdb_id: -1, media_type: 'movie', title: 'Film' }, { tmdb_id: -2, media_type: 'tv', title: 'Show' }]), { id: -2, media_type: 'tv', title: 'Show' });
  assert.equal(savedSeed([{ tmdb_id: -1, media_type: 'movie', title: 'Film' }])?.title, 'Film');
});

test('rails drop owned, repeated and posterless titles', () => {
  const results = [
    { id: -1, name: 'Owned', poster_path: '/a.jpg' },
    { id: -2, name: 'Keep', poster_path: '/b.jpg' },
    { id: -2, name: 'Keep', poster_path: '/b.jpg' },
    { id: -3, name: 'No poster', poster_path: null },
    { id: -4, title: 'Film', media_type: 'movie', poster_path: '/c.jpg' },
  ];
  const out = railTitles(results, { owned: new Set(['tv:-1']), fallbackType: 'tv' });
  assert.deepEqual(out.map(i => `${i.media_type}:${i.id}:${i.title}`), ['tv:-2:Keep', 'movie:-4:Film']);
});

test('service names are capped and unique', () => {
  assert.deepEqual(serviceNames([{ name: 'A' }, { name: 'A' }, { provider_name: 'B' }, 'C', { name: 'D' }]), ['A', 'B', 'C']);
  assert.equal(HOME_STAGE_B.outThisWeek.subServices(['A', 'B', 'C']), 'On A, B and C');
  assert.equal(HOME_STAGE_B.outThisWeek.subServices(['A']), 'On A');
});

test('alerts count as chosen only once the person said yes', () => {
  assert.equal(alertsChosen(null), false);
  assert.equal(alertsChosen({ episode_alerts: true }), true);
  assert.equal(alertsChosen({ episode_alerts: false, push_enabled: true }), true);
  assert.equal(alertsChosen({ episode_alerts: false, push_enabled: false }), false);
});

test('Home copy has no em dashes', () => {
  const walk = (value) => {
    if (typeof value === 'string') assert.ok(!value.includes('—'), value);
    else if (typeof value === 'function') walk(value(2, 5, 3));
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  const { outThisWeek, ...rest } = HOME_STAGE_B;
  walk(rest);
  walk(outThisWeek.subServices(['A', 'B']));
});

test('Out this week is one card per title inside seven days', async () => {
  const { outThisWeek, weekdayShort } = await import('../../homeStageB.js');
  const item = (id, extra = {}) => ({ tmdb_id: id, media_type: 'tv', title: `T${id}`, poster_path: null, ...extra });
  const events = [
    { type: 'episode', date: '2026-12-05', label: 'S1 E2', item: item(-1) },
    { type: 'episode', date: '2026-12-03', label: 'S1 E1', item: item(-1) },
    { type: 'episode', date: '2026-12-09', label: 'S2 E1', item: item(-2) },
    { type: 'release', date: '2026-12-04', label: 'Streaming', item: item(-3, { media_type: 'movie' }) },
    { type: 'episode', date: '2026-12-01', label: 'S9 E9', item: item(-4) },
  ];
  const cards = outThisWeek(events, '2026-12-02');
  assert.deepEqual(cards.map(c => `${c.key}@${c.date}`), ['tv:-1@2026-12-03', 'movie:-3@2026-12-04']);
  assert.equal(cards[0].label, 'S1 E1');
  assert.equal(cards[1].label, '');
  assert.equal(weekdayShort('2026-12-03'), 'Thu');
});

test('For You picks keep their reason and skip owned titles', async () => {
  const { homeForYouPicks } = await import('../../homeStageB.js');
  const picks = homeForYouPicks({
    forYou: [{ id: -1, media_type: 'movie', title: 'A', _because: 'Seed' }, { id: -2, media_type: 'tv', name: 'Owned' }],
    because: { seed: { title: 'Other' }, items: [{ id: -1, media_type: 'movie', title: 'A' }, { id: -3, media_type: 'tv', name: 'C' }] },
    popular: [{ id: -4, media_type: 'movie', title: 'D' }],
    owned: new Set(['tv:-2']),
  });
  assert.deepEqual(picks.map(p => [p.item.title, p.because]), [['A', 'Seed'], ['C', 'Other'], ['D', null]]);
});

test('Up next rows read like the mockup', async () => {
  const { upNextText, upNextDetail, serviceForTitle } = await import('../../homeStageB.js');
  const kinds = { movie: 'Movie', tv: 'TV', anime: 'Anime' };
  const opts = { kinds, copy: HOME_STAGE_B.upNext };
  const services = [{ id: 7, name: 'Service A' }];
  const providers = { 'watch/providers': { results: { US: { flatrate: [{ provider_id: 3 }, { provider_id: 7 }] } } } };
  assert.equal(serviceForTitle(providers, 'US', services), 'Service A');
  assert.equal(serviceForTitle(providers, 'AU', services), null);
  assert.equal(serviceForTitle(providers, 'US', []), null);

  const show = { key: 'tv:-1', tmdbId: -1, mediaType: 'tv', kind: 'tv', title: 'Show', posterPath: null, season: 2, episode: 5, runtime: null, progress: 0.4, source: 'watching' };
  const detail = upNextDetail(show, { details: { ...providers, genres: [{ id: 16 }], original_language: 'ja' }, season: { episodes: [{ episode_number: 5, name: 'The One', runtime: 58 }] } }, { region: 'US', services });
  assert.deepEqual(upNextText(show, detail, { ...opts, isNew: false }), { eyebrow: 'Anime · S2 E5', meta: 'The One · 58 min · Service A' });
  assert.deepEqual(upNextText(show, undefined, { ...opts, isNew: false }), { eyebrow: 'TV · S2 E5', meta: 'Next episode' });

  const film = { key: 'movie:-2', tmdbId: -2, mediaType: 'movie', kind: 'movie', title: 'Film', posterPath: null, season: null, episode: null, runtime: null, progress: 0, source: 'saved' };
  const filmDetail = upNextDetail(film, { details: { ...providers, runtime: 166 } }, { region: 'US', services });
  assert.deepEqual(upNextText(film, filmDetail, { ...opts, isNew: true }), { eyebrow: 'Movie · 2h 46m', meta: 'Ready when you are · Service A' });
  assert.deepEqual(upNextText(film, undefined, { ...opts, isNew: false }), { eyebrow: 'Movie', meta: 'On your watchlist' });
});
