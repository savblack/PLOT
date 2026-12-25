import test from 'node:test';
import assert from 'node:assert/strict';
import { alertPhrase, alertBadge, ALERT_NOTIFICATIONS, notificationPhrase } from '../../copy/notifications.js';
import { isAlertNotification, notificationKind, groupNotifications } from '../../notificationGroups.js';
import { alertWriteError } from '../../usePremiumAlerts.js';
import { upgradeSheetContent } from '../../upgradeSheet.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';

// tmdb_id 0 is deliberately not a real TMDB id (AGENTS.md: never guess one).
const release = (extra = {}) => ({ id: 'a', type: 'person_release', created_at: '2026-09-28T08:00:00Z', tmdb_id: 0, media_type: 'movie', media_title: 'Harbour Lights', person_name: 'Ada Quill', person_role: 'cast', release_kind: 'theatrical', ...extra });
const season = (extra = {}) => ({ id: 'b', type: 'season_ready', created_at: '2026-09-28T08:00:00Z', tmdb_id: 0, media_type: 'tv', media_title: 'The Night Desk', season_number: 2, provider_name: 'Service One', ...extra });

test('alert rows read "<title><tail>" as on the round 2 Notifications board', () => {
  const line = (n) => `${n.media_title}${alertPhrase(n)}`;
  assert.equal(line(release()), 'Harbour Lights with Ada Quill is in cinemas today');
  assert.equal(line(release({ person_role: 'director' })), 'Harbour Lights, directed by Ada Quill, is in cinemas today');
  assert.equal(line(release({ release_kind: 'digital' })), 'Harbour Lights with Ada Quill is out to watch at home today');
  assert.equal(line(release({ media_type: 'tv', media_title: 'East Pier', release_kind: 'premiere', provider_name: 'Service One' })), 'East Pier with Ada Quill is on Service One today');
  assert.equal(line(release({ media_type: 'tv', media_title: 'East Pier', release_kind: 'premiere', person_role: 'creator' })), 'East Pier, created by Ada Quill, premieres today');
  assert.equal(line(release({ media_type: 'tv', media_title: 'Slow Lane', release_kind: 'season', season_number: 6, provider_name: 'Service Two', episode_count: 1 })),
    'Slow Lane season 6 with Ada Quill starts today on Service Two. New episodes weekly.');
  assert.equal(line(release({ media_type: 'tv', media_title: 'Slow Lane', release_kind: 'season', season_number: 4, provider_name: 'Service Two', episode_count: 8 })),
    'Slow Lane season 4 with Ada Quill starts today on Service Two. All 8 episodes are out.');
  assert.equal(line(season()), 'The Night Desk season 2 is ready: every episode is on Service One');
  assert.equal(alertPhrase(season({ provider_name: null })), null);
  assert.equal(alertPhrase({ type: 'new_follower' }), null);
});

test('alert badges name the kind of release and the person', () => {
  assert.equal(alertBadge(release()), 'New film · Ada Quill');
  assert.equal(alertBadge(release({ release_kind: 'premiere' })), 'New series · Ada Quill');
  assert.equal(alertBadge(release({ release_kind: 'season' })), 'New season · Ada Quill');
  assert.equal(alertBadge(season()), 'Whole season ready');
});

test('no alert copy uses an em dash', () => {
  const blob = JSON.stringify(ALERT_NOTIFICATIONS) + alertPhrase(release()) + alertPhrase(season());
  assert.doesNotMatch(blob, /—/);
});

test('alert rows are title rows, kept in the day groups, and never social', () => {
  assert.equal(isAlertNotification(release()), true);
  assert.equal(isAlertNotification(season()), true);
  assert.equal(isAlertNotification({ ...season(), tmdb_id: null }), false);
  assert.equal(isAlertNotification({ id: 'c', type: 'new_follower', created_at: '2026-09-28T08:00:00Z' }), false);
  // Episode notifications are a separate Free feature, not a Premium alert.
  assert.equal(isAlertNotification({ ...season(), type: 'new_episode' }), false);
  assert.equal(notificationKind('person_release'), 'activity');
  const { rollup, groups } = groupNotifications([release(), season()], Date.parse('2026-09-28T10:00:00Z'));
  assert.equal(rollup, null);
  assert.deepEqual(groups.map(g => g.items.map(n => n.id)), [['a', 'b']]);
  // The social phrasing never applies to an alert row.
  assert.equal(notificationPhrase('person_release'), 'interacted with you');
});

test('an RLS refusal on an opt-in insert means Premium is required', () => {
  assert.equal(alertWriteError(null), null);
  assert.equal(alertWriteError({ code: '42501', message: 'new row violates row-level security policy for table "person_alerts"' }), 'premium_required');
  assert.equal(alertWriteError({ message: 'new row violates row-level security policy' }), 'premium_required');
  assert.equal(alertWriteError({ code: '08006', message: 'connection failure' }), 'connection failure');
  assert.equal(alertWriteError({}), 'alert_failed');
});

test('whole-season alerts are cut (no sheet); following actors and directors is sold again (24 Dec 2026)', () => {
  assert.ok(upgradeSheetContent('alerts'));
  assert.equal(upgradeSheetContent('seasonAlerts'), null);
  assert.equal(PLANS_PAGE.premiumFeatures.some(f => f.id === 'seasonReady'), false);
  assert.equal(PLANS_PAGE.premiumFeatures.some(f => f.id === 'followPeople'), true);
  const rows = PLANS_PAGE.comparison.groups.flatMap(g => g.rows);
  assert.equal(rows.some(r => /season/i.test(r.label)), false);
  assert.deepEqual(rows.filter(r => /actor|director/i.test(r.label)).map(r => [r.label, r.free, r.premium]), [['Follow actors and directors', false, true]]);
  assert.ok(PLANS_PAGE.premiumCard.some(r => r.label === 'Follow actors and directors'));
  assert.equal(PLANS_PAGE.freeFeatures.find(f => f.id === 'episodeAlerts').planned, undefined);
  assert.equal(PLANS_PAGE.freeFeatures.find(f => f.id === 'releaseAlerts'), undefined);
  const faq = PLANS_PAGE.faqs.find(item => item.q === 'Are these alerts available now?').a;
  assert.doesNotMatch(faq, /season|theme/i);
  assert.match(faq, /Following actors and directors is part of Premium/);
  assert.match(faq, /New episode notifications are free and arrive in the app/);
  assert.doesNotMatch(PLANS_PAGE.freeFeatures.find(f => f.id === 'statistics').description, /planned/);
  for (const text of [...PLANS_PAGE.premiumCard.map(r => `${r.label} ${r.note ?? ''}`), JSON.stringify(PLANS_PAGE.faqs)]) assert.doesNotMatch(text, /\u2014/);
});

test('streaming alerts on the watchlist are a live Free feature; push and email are not listed until they are built', () => {
  const rows = PLANS_PAGE.comparison.groups.flatMap(g => g.rows);
  const inApp = rows.find(r => r.label === 'Streaming alerts for your watchlist');
  assert.deepEqual([inApp.free, inApp.premium, inApp.tag], [true, true, 'In the app']);
  // Neither is built: a tick with no qualifier would read as available.
  assert.equal(rows.some(r => /push|email/i.test(r.label)), false);
  assert.equal(PLANS_PAGE.premiumFeatures.some(f => f.id === 'emailAlerts'), false);
  assert.equal(PLANS_PAGE.premiumFeatures.some(f => f.id === 'pushAlerts'), false);
  assert.equal(PLANS_PAGE.upgradeSheet.reasons.pushAlerts, undefined);
  // Live, so it is on Free's feature list (mobile Settings prints every label) and says "in the app".
  const free = PLANS_PAGE.freeFeatures.find(f => f.id === 'streamingAlerts');
  assert.ok(free);
  assert.notEqual(free.planned, true);
  assert.match(free.description, /in the app/);
  assert.doesNotMatch(free.label + free.description, /\b(push|email)\b/i);
  const faq = PLANS_PAGE.faqs.find(item => item.q === 'Are these alerts available now?').a;
  assert.match(faq, /Streaming alerts for films on your watchlist are free and arrive in the app/);
  // The old Premium-only framing is gone.
  assert.equal(PLANS_PAGE.premiumFeatures.find(f => f.id === 'streamingAlerts'), undefined);
  assert.equal(rows.some(r => r.label === 'Streaming alerts for films you pick'), false);
});
