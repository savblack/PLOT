import assert from 'node:assert/strict';
import test from 'node:test';
import { homeTopCardsAllowed } from '../../homeTopCards.js';
import { importCardsShown } from '../../importJobs.js';

test('the checklist waits only for the first read of import jobs', () => {
  assert.deepEqual(homeTopCardsAllowed({ importsLoading: false }), { checklist: true });
  assert.deepEqual(homeTopCardsAllowed({ importsLoading: true }), { checklist: false });
});

test('Home shows a card for the running import and for finished ones not yet seen off', () => {
  const running = { id: 'a', status: 'running' };
  const done = { id: 'b', status: 'succeeded', seen_at: null };
  const seen = { id: 'c', status: 'succeeded', seen_at: '2026-11-10T00:00:00Z' };
  const queued = { id: 'd', status: 'queued' };
  assert.deepEqual(importCardsShown({ jobs: [running, done, seen, queued], current: running }).map(j => j.id), ['a', 'b']);
  assert.deepEqual(importCardsShown({ jobs: [seen, queued], current: null }), []);
  assert.deepEqual(importCardsShown({ jobs: [], current: null }), []);
});

/* ── One card at the top of Home ── */

const { HOME_TOP_CARD_ORDER, homeTopCard, importCardJob, importCardView, homeCardEvent, reportHomeCardAction } = await import('../../homeTopCards.js');
const { EVENTS } = await import('../../analyticsEvents.js');
const { IMPORT_JOBS } = await import('../../copy/importJobs.js');

const allDue = { import: true, premiumFirstWeek: true, rateTitle: true, hint: true, finishingTouches: true, ratePlot: true };

test('one card at a time: import, first week, rating a title, a tip, finishing touches, then Rate Plot', () => {
  assert.deepEqual([...HOME_TOP_CARD_ORDER], ['import', 'premiumFirstWeek', 'rateTitle', 'hint', 'finishingTouches', 'ratePlot']);
  assert.equal(homeTopCard({ ready: true, due: allDue }).id, 'import');
  assert.equal(homeTopCard({ ready: true, due: { ...allDue, import: false } }).id, 'premiumFirstWeek');
  assert.equal(homeTopCard({ ready: true, due: { ...allDue, import: false, premiumFirstWeek: false } }).id, 'rateTitle');
  assert.equal(homeTopCard({ ready: true, due: { rateTitle: true, ratePlot: true } }).id, 'rateTitle');
  assert.equal(homeTopCard({ ready: true, due: { rateTitle: true, hint: true } }).id, 'rateTitle');
  assert.equal(homeTopCard({ ready: true, due: { hint: true, finishingTouches: true, ratePlot: true } }).id, 'hint');
  assert.equal(homeTopCard({ ready: true, due: { finishingTouches: true, ratePlot: true } }).id, 'finishingTouches');
  assert.equal(homeTopCard({ ready: true, due: { ratePlot: true } }).id, 'ratePlot');
  assert.equal(homeTopCard({ ready: true, due: {} }), null);
});

test('no card until everything has been read, so one never pops in above another', () => {
  assert.equal(homeTopCard({ ready: false, due: allDue }), null);
});

test('only an import and the first week open Home on its page', () => {
  assert.equal(homeTopCard({ ready: true, due: { import: true } }).opensPage, true);
  assert.equal(homeTopCard({ ready: true, due: { premiumFirstWeek: true } }).opensPage, true);
  assert.equal(homeTopCard({ ready: true, due: { rateTitle: true } }).opensPage, false);
  assert.equal(homeTopCard({ ready: true, due: { hint: true } }).opensPage, false);
  assert.equal(homeTopCard({ ready: true, due: { finishingTouches: true } }).opensPage, false);
  assert.equal(homeTopCard({ ready: true, due: { ratePlot: true } }).opensPage, false);
});

test('the import card is about the running job, else the newest finished one not seen off', () => {
  const running = { id: 'a', status: 'running' };
  const done = { id: 'b', status: 'succeeded', seen_at: null };
  const failed = { id: 'c', status: 'failed', seen_at: null };
  const seen = { id: 'd', status: 'succeeded', seen_at: '2026-12-01T00:00:00Z' };
  const cancelled = { id: 'e', status: 'cancelled', seen_at: null };
  assert.equal(importCardJob({ jobs: [running, done], current: running }).id, 'a');
  assert.equal(importCardJob({ jobs: [done, failed], current: null }).id, 'b');
  assert.equal(importCardJob({ jobs: [seen, cancelled], current: null }), null);
  assert.equal(importCardJob({ jobs: [], current: null }), null);
  assert.equal(importCardJob(), null);
});

test('a running import the person hid stays hidden, and its result still shows', () => {
  const running = { id: 'a', status: 'running' };
  assert.equal(importCardJob({ jobs: [running], current: running }, { hiddenRunningId: 'a' }), null);
  const finished = { id: 'a', status: 'succeeded', seen_at: null };
  assert.equal(importCardJob({ jobs: [finished], current: null }, { hiddenRunningId: 'a' }).id, 'a');
});

test('running: real progress from the job, and none at all before there is a count', () => {
  const view = importCardView({ source: 'letterboxd', kind: 'file', status: 'running', phase: 'match', progress_done: 120, progress_total: 480 });
  assert.equal(view.state, 'running');
  assert.equal(view.title, 'Your Letterboxd import is running');
  assert.equal(view.line, 'Matching 120 of 480 titles');
  assert.deepEqual(view.progress, { done: 120, total: 480, fraction: 0.25 });
  assert.equal(view.action, null);

  const reading = importCardView({ source: 'netflix', kind: 'file', status: 'running', phase: 'parse', progress_done: 0, progress_total: 0 });
  assert.equal(reading.progress, null);
  assert.equal(reading.line, IMPORT_JOBS.card.parsing);

  // A count past the total is held at the total, never over 100%.
  assert.equal(importCardView({ source: 'trakt', status: 'running', phase: 'match', progress_done: 9, progress_total: 4 }).progress.fraction, 1);
});

test('running: says what is queued behind it', () => {
  const view = importCardView({ source: 'letterboxd', status: 'running', phase: 'match', progress_done: 1, progress_total: 2 }, [{ source: 'tmdb' }]);
  assert.equal(view.line, 'Matching 1 of 2 titles · then TMDB');
});

test('done: the counts and a way to the Library', () => {
  const view = importCardView({ source: 'trakt', status: 'succeeded', imported: 312, duplicates: 4, failed: 0, review_count: 0 });
  assert.equal(view.state, 'done');
  assert.equal(view.title, 'Your Trakt import is done');
  assert.equal(view.line, '312 titles added, 4 duplicates skipped.');
  assert.equal(view.action, 'library');
  assert.equal(view.progress, null);
});

test('done with titles left to match: says so and offers to finish', () => {
  const view = importCardView({ source: 'netflix', status: 'partial', imported: 40, duplicates: 0, failed: 0, review_count: 3 });
  assert.equal(view.state, 'review');
  assert.equal(view.title, 'Your Netflix import is almost done');
  assert.match(view.line, /3 titles need a match from you\./);
  assert.equal(view.action, 'review');
});

test('failed: the reason, what to do, and a way to try again', () => {
  const view = importCardView({ source: 'tmdb', status: 'failed', last_error: IMPORT_JOBS.errors.unreadable });
  assert.equal(view.state, 'failed');
  assert.equal(view.title, 'Your TMDB import didn’t finish');
  assert.equal(view.line, IMPORT_JOBS.errors.unreadable);
  assert.equal(view.note, IMPORT_JOBS.topCard.failedNext);
  assert.equal(view.action, 'retry');
  // No reason on the row: the stock one, never an empty line.
  assert.equal(importCardView({ source: 'tmdb', status: 'failed', last_error: null }).line, IMPORT_JOBS.errors.gaveUp);
});

test('the old cards keep their events; the import card and Rate Plot share one', () => {
  assert.deepEqual(homeCardEvent({ card: 'finishingTouches', action: 'opened', step: 'import' }), { event: EVENTS.FINISHING_TOUCH_OPENED, props: { step: 'import' } });
  assert.deepEqual(homeCardEvent({ card: 'finishingTouches', action: 'dismissed' }), { event: EVENTS.FINISHING_TOUCHES_HIDDEN, props: {} });
  assert.deepEqual(homeCardEvent({ card: 'premiumFirstWeek', action: 'opened', step: 'theme' }), { event: EVENTS.PREMIUM_FIRST_WEEK_OPENED, props: { step: 'theme' } });
  assert.deepEqual(homeCardEvent({ card: 'premiumFirstWeek', action: 'dismissed' }), { event: EVENTS.PREMIUM_FIRST_WEEK_HIDDEN, props: {} });
  assert.deepEqual(homeCardEvent({ card: 'import', action: 'opened', state: 'done' }), { event: EVENTS.HOME_CARD_ACTION, props: { card: 'import', action: 'opened', state: 'done' } });
  assert.deepEqual(homeCardEvent({ card: 'ratePlot', action: 'dismissed' }), { event: EVENTS.HOME_CARD_ACTION, props: { card: 'rate_plot', action: 'dismissed' } });
  assert.deepEqual(homeCardEvent({ card: 'rateTitle', action: 'dismissed' }), { event: EVENTS.HOME_CARD_ACTION, props: { card: 'rate_title', action: 'dismissed' } });
  const sent = [];
  reportHomeCardAction((event, props) => sent.push([event, props]), { card: 'ratePlot', action: 'opened' });
  assert.deepEqual(sent, [['home_card_action', { card: 'rate_plot', action: 'opened' }]]);
});
