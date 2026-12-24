// Person alerts worked out on the device (personAlerts.js, usePersonAlerts.js).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OUT_DAYS, PEOPLE_PER_RUN, KEEP_ALERT_DAYS, applyPersonAlertsRun, diffPersonCredits, emptyPersonAlertsState,
  isPersonAlertId, markPersonAlertsRead, parsePersonAlertsState, peopleDueToday, personAlertsKey, personCredits,
} from '../../personAlerts.js';
import { _loadPersonAlerts, _resetPersonAlertsStore, markPersonAlertRead, runPersonAlerts } from '../../usePersonAlerts.js';
import { notificationItem } from '../../notificationsStageB.js';
import { HIDDEN_NOTIFICATION_TYPES } from '../../features.js';

const TODAY = '2026-12-23';
const film = (id, release_date, extra = {}) => ({ id, media_type: 'movie', title: `Film ${id}`, release_date, order: 1, poster_path: `/p${id}.jpg`, ...extra });
const show = (id, first_air_date, extra = {}) => ({ id, media_type: 'tv', name: `Show ${id}`, first_air_date, episode_count: 8, ...extra });

test('stages: undated or ahead is upcoming, the last OUT_DAYS days is out, older is old', () => {
  const credits = { cast: [film(1, ''), film(2, '2027-03-01'), film(3, '2026-12-01'), film(4, '2026-01-01')], crew: [] };
  const byId = Object.fromEntries(personCredits(credits, TODAY).map(c => [c.tmdbId, c.stage]));
  assert.deepEqual(byId, { 1: 'u', 2: 'u', 3: 'o', 4: 'x' });
  assert.equal(OUT_DAYS, 30);
});

test('trivia never counts: playing yourself, talk shows, bit parts, producers', () => {
  const credits = {
    cast: [film(1, '2027-01-01', { character: 'Himself' }), show(2, '2027-01-01', { genre_ids: [10767] }), film(3, '2027-01-01', { order: 30 })],
    crew: [film(4, '2027-01-01', { job: 'Producer' }), film(5, '2027-01-01', { job: 'Director' })],
  };
  assert.deepEqual(personCredits(credits, TODAY).map(c => [c.tmdbId, c.role]), [[5, 'director']]);
});

test('a director who also acts is reported once, as the director', () => {
  const credits = { cast: [film(1, '2027-01-01')], crew: [film(1, '2027-01-01', { job: 'Director' })] };
  assert.deepEqual(personCredits(credits, TODAY).map(c => c.role), ['director']);
});

test('the first look only remembers, and never alerts', () => {
  const { seen, fresh } = diffPersonCredits(undefined, { cast: [film(1, '2027-01-01'), film(2, '2026-12-20'), film(3, '2020-01-01')] }, TODAY);
  assert.deepEqual(fresh, []);
  assert.deepEqual(seen, { m1: 'u', m2: 'o' });
});

test('new and announced, new and out, announced then out, and old backfill', () => {
  const seen = { m1: 'u' };
  const credits = { cast: [film(1, '2026-12-22'), film(2, '2027-05-01'), film(3, '2026-12-10'), film(4, '1999-01-01')] };
  const { fresh, seen: next } = diffPersonCredits(seen, credits, TODAY);
  assert.deepEqual(fresh.map(c => [c.tmdbId, c.kind]), [[1, 'out'], [2, 'announced'], [3, 'out']]);
  assert.deepEqual(next, { m1: 'o', m2: 'u', m3: 'o' });
  // Nothing new the next day.
  assert.deepEqual(diffPersonCredits(next, credits, '2026-12-24').fresh, []);
});

test('an upcoming title missing from one response is not news when it comes back', () => {
  const first = diffPersonCredits({}, { cast: [film(1, '2027-05-01')] }, TODAY);
  const gone = diffPersonCredits(first.seen, { cast: [] }, TODAY);
  assert.deepEqual(gone.seen, { m1: 'u' });
  assert.deepEqual(diffPersonCredits(gone.seen, { cast: [film(1, '2027-05-01')] }, TODAY).fresh, []);
});

test('a new series counts; a new season of an old show is not caught', () => {
  const credits = { cast: [show(10, '2027-02-01', { episode_count: 0 }), show(11, '2010-01-01', { episode_count: 50 })] };
  const { fresh } = diffPersonCredits({}, credits, TODAY);
  assert.deepEqual(fresh.map(c => [c.tmdbId, c.mediaType, c.kind]), [[10, 'tv', 'announced']]);
});

test('people due today: nobody twice a day, never-looked first, capped and spread', () => {
  const follows = Array.from({ length: 45 }, (_, i) => ({ tmdb_person_id: i + 1 }));
  const state = emptyPersonAlertsState();
  const first = peopleDueToday(follows, state, TODAY);
  assert.equal(first.length, PEOPLE_PER_RUN);
  const after = applyPersonAlertsRun(state, { today: TODAY, nowIso: `${TODAY}T09:00:00Z`, followIds: follows.map(f => f.tmdb_person_id), results: first.map(id => ({ person: { id, name: `P${id}` }, credits: { cast: [] } })) });
  assert.deepEqual(peopleDueToday(follows, after, TODAY), []);
  const second = peopleDueToday(follows, after, '2026-12-24');
  assert.equal(second.length, PEOPLE_PER_RUN);
  assert.equal(second.some(id => first.includes(id)), false);
});

test('a run makes rows shaped like notifications, drops unfollowed people and old alerts', () => {
  const nowIso = `${TODAY}T09:00:00Z`;
  let state = applyPersonAlertsRun(emptyPersonAlertsState(), { today: '2026-12-22', nowIso: '2026-12-22T09:00:00Z', followIds: [7, 8], results: [{ person: { id: 7, name: 'Ana' }, credits: { cast: [] } }, { person: { id: 8, name: 'Bo' }, credits: { cast: [] } }] });
  state = applyPersonAlertsRun(state, { today: TODAY, nowIso, followIds: [7, 8], results: [{ person: { id: 7, name: 'Ana' }, credits: { cast: [film(5, '2027-01-10')] } }] });
  assert.equal(state.alerts.length, 1);
  const row = state.alerts[0];
  assert.equal(isPersonAlertId(row.id), true);
  assert.deepEqual({ ...row, id: undefined }, {
    id: undefined, type: 'person_work', created_at: nowIso, read_at: null, tmdb_id: 5, media_type: 'movie',
    media_title: 'Film 5', media_poster_path: '/p5.jpg', air_date: '2027-01-10', person_tmdb_id: 7,
    person_name: 'Ana', person_role: 'cast', release_kind: 'announced',
  });
  const unfollowed = applyPersonAlertsRun(state, { today: '2026-12-24', nowIso: '2026-12-24T09:00:00Z', followIds: [8], results: [] });
  assert.deepEqual(unfollowed.alerts, []);
  assert.deepEqual(Object.keys(unfollowed.people), ['8']);
  const later = new Date(Date.parse(nowIso) + (KEEP_ALERT_DAYS + 1) * 86400000).toISOString();
  assert.deepEqual(applyPersonAlertsRun(state, { today: later.slice(0, 10), nowIso: later, followIds: [7, 8], results: [] }).alerts, []);
});

test('mark read: one row or all; stored text that cannot be read starts again', () => {
  const state = { ...emptyPersonAlertsState(), alerts: [{ id: 'pa:1', type: 'person_work', read_at: null }, { id: 'pa:2', type: 'person_work', read_at: null }] };
  const one = markPersonAlertsRead(state, 'now', 'pa:1');
  assert.deepEqual(one.alerts.map(a => a.read_at), ['now', null]);
  assert.deepEqual(markPersonAlertsRead(one, 'later').alerts.map(a => a.read_at), ['now', 'later']);
  assert.deepEqual(parsePersonAlertsState('{nope'), emptyPersonAlertsState());
  assert.deepEqual(parsePersonAlertsState(null), emptyPersonAlertsState());
  assert.equal(personAlertsKey('u1'), 'plot:person-alerts:v1:u1');
});

test('the row reads as a title alert that opens the title', () => {
  const base = { id: 'pa:7:m5:out', type: 'person_work', created_at: `${TODAY}T09:00:00Z`, tmdb_id: 5, media_type: 'movie', media_title: 'Dune', media_poster_path: '/d.jpg', person_name: 'Zendaya' };
  assert.deepEqual(notificationItem({ ...base, person_role: 'cast', release_kind: 'out' }), {
    id: base.id, kind: 'title', headline: 'Dune with Zendaya is out now', detail: 'New film · Zendaya',
    posterPath: '/d.jpg', avatarUrl: null, name: '', createdAt: base.created_at, target: { type: 'title', tmdbId: 5, mediaType: 'movie' },
  });
  const announced = notificationItem({ ...base, person_role: 'director', release_kind: 'announced' });
  assert.equal(announced.headline, 'Dune, directed by Zendaya, is on the way');
  assert.equal(announced.detail, 'Just announced · Zendaya');
  const series = notificationItem({ ...base, media_type: 'tv', person_role: 'creator', release_kind: 'out' });
  assert.equal(series.headline, 'Dune, created by Zendaya, is out now');
  assert.equal(series.detail, 'New series · Zendaya');
  assert.equal(HIDDEN_NOTIFICATION_TYPES.includes('person_work'), false);
});

test('runPersonAlerts: seeds on the first day, alerts on the next, once a day, and saves', async () => {
  _resetPersonAlertsStore();
  const saved = new Map();
  const storage = { read: (k) => saved.get(k) ?? null, write: (k, v) => { saved.set(k, v); } };
  await _loadPersonAlerts('u1', storage);
  let credits = { cast: [film(1, '2026-06-01')], crew: [] };
  let creditCalls = 0;
  let followCalls = 0;
  const args = {
    userId: 'u1',
    fetchFollows: async () => { followCalls++; return [{ tmdb_person_id: 7, name: 'Ana' }]; },
    fetchCredits: async () => { creditCalls++; return credits; },
  };
  await runPersonAlerts({ ...args, today: '2026-12-22', now: () => new Date('2026-12-22T08:00:00Z') });
  assert.equal(JSON.parse(saved.get('plot:person-alerts:v1:u1')).alerts.length, 0);
  // Same day again: no read, no TMDB call.
  await runPersonAlerts({ ...args, today: '2026-12-22' });
  assert.equal(followCalls, 1);
  assert.equal(creditCalls, 1);
  credits = { cast: [film(1, '2026-06-01'), film(2, '2027-04-01')], crew: [] };
  await runPersonAlerts({ ...args, today: TODAY, now: () => new Date(`${TODAY}T08:00:00Z`) });
  const stored = JSON.parse(saved.get('plot:person-alerts:v1:u1'));
  assert.deepEqual(stored.alerts.map(a => [a.tmdb_id, a.release_kind, a.person_name]), [[2, 'announced', 'Ana']]);
  await markPersonAlertRead('u1', stored.alerts[0].id);
  assert.ok(JSON.parse(saved.get('plot:person-alerts:v1:u1')).alerts[0].read_at);
  _resetPersonAlertsStore();
});

test('runPersonAlerts: a failed TMDB look keeps that person first in line', async () => {
  _resetPersonAlertsStore();
  const storage = { read: () => null, write: () => {} };
  await _loadPersonAlerts('u2', storage);
  await runPersonAlerts({ userId: 'u2', today: TODAY, fetchFollows: async () => [{ tmdb_person_id: 1, name: 'A' }], fetchCredits: async () => null });
  // Not looked at, so tomorrow it is due again and the first look still only seeds.
  let state;
  const store2 = { read: () => null, write: (_k, v) => { state = JSON.parse(v); } };
  _resetPersonAlertsStore();
  await _loadPersonAlerts('u2', store2);
  await runPersonAlerts({ userId: 'u2', today: TODAY, fetchFollows: async () => [{ tmdb_person_id: 1, name: 'A' }], fetchCredits: async () => null });
  assert.equal(state.people['1'], undefined);
  _resetPersonAlertsStore();
});

test('a director with only directing credits gets alerts that say directed by', async () => {
  _resetPersonAlertsStore();
  const saved = new Map();
  const storage = { read: (k) => saved.get(k) ?? null, write: (k, v) => { saved.set(k, v); } };
  await _loadPersonAlerts('u3', storage);
  // No acting at all: a producer credit never counts, a directed film does.
  let credits = { cast: [], crew: [film(20, '2025-05-01', { job: 'Director' })] };
  const args = {
    userId: 'u3',
    fetchFollows: async () => [{ tmdb_person_id: 9, name: 'Céline Sciamma', known_for: 'Directing' }],
    fetchCredits: async () => credits,
  };
  await runPersonAlerts({ ...args, today: '2026-12-22', now: () => new Date('2026-12-22T08:00:00Z') });
  credits = { cast: [], crew: [film(20, '2025-05-01', { job: 'Director' }), film(21, '2027-09-01', { job: 'Director' }), film(22, '2027-10-01', { job: 'Producer' })] };
  await runPersonAlerts({ ...args, today: TODAY, now: () => new Date(`${TODAY}T08:00:00Z`) });
  const { alerts } = JSON.parse(saved.get('plot:person-alerts:v1:u3'));
  assert.deepEqual(alerts.map(a => [a.tmdb_id, a.person_role, a.release_kind]), [[21, 'director', 'announced']]);
  assert.equal(notificationItem(alerts[0]).headline, 'Film 21, directed by Céline Sciamma, is on the way');
  _resetPersonAlertsStore();
});
