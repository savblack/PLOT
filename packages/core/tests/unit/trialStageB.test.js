import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRIAL_DAYS, TRIAL_NOTICE_DISMISSED, trialChoiceOptions, trialChoiceProblem, trialDaysLeft, trialNoticeCanDismiss,
  trialNoticeDismissKey, trialNoticeStage,
} from '../../trialStageB.js';
import { TYPE_GROUPS } from '../../freeType.js';
import { TRIAL_STAGE_B } from '../../copy/trialStageB.js';
import { FREE_PLAN } from '../../copy/freePlan.js';

const DAY = 86_400_000;
const START = Date.parse('2026-12-01T09:00:00Z');
const ENDS = new Date(START + TRIAL_DAYS * DAY).toISOString();
// The plan on day `n` of the 14, a little after it starts.
const onDay = (n) => START + (n - 1) * DAY + 60_000;
const plan = (over = {}) => ({ freeType: null, trialStarted: true, trialEndsAt: ENDS, trialEnded: false, canChange: false, canChangeAt: null, premium: false, ...over });

test('whole days left: 0 on the last day, null once it is over or unknown', () => {
  assert.equal(trialDaysLeft(ENDS, onDay(1)), 13);
  assert.equal(trialDaysLeft(ENDS, onDay(10)), 4);
  assert.equal(trialDaysLeft(ENDS, onDay(13)), 1);
  assert.equal(trialDaysLeft(ENDS, onDay(14)), 0);
  assert.equal(trialDaysLeft(ENDS, onDay(15)), null);
  assert.equal(trialDaysLeft(ENDS, Date.parse(ENDS)), null);
  assert.equal(trialDaysLeft(null, onDay(1)), null);
  assert.equal(trialDaysLeft('not a date', onDay(1)), null);
  assert.equal(trialDaysLeft(ENDS, NaN), null);
});

test('the note on Home: day 1, quiet until day 10, then the countdown', () => {
  const stage = (n, over) => trialNoticeStage(plan(over), { now: onDay(n) });
  assert.equal(stage(1), 'start');
  for (const day of [2, 5, 9]) assert.equal(stage(day), null, `day ${day}`);
  for (const day of [10, 11, 12]) assert.equal(stage(day), 'days', `day ${day}`);
  assert.equal(stage(13), 'tomorrow');
  assert.equal(stage(14), 'today');
  assert.equal(stage(15), null);
});

test('no note for a member, someone who has picked, an ended trial or no trial', () => {
  const now = onDay(13);
  assert.equal(trialNoticeStage(plan(), { now, isPremium: true }), null);
  assert.equal(trialNoticeStage(plan({ premium: true }), { now }), null);
  assert.equal(trialNoticeStage(plan({ freeType: 'screen' }), { now }), null);
  assert.equal(trialNoticeStage(plan({ trialEnded: true }), { now }), null);
  assert.equal(trialNoticeStage(plan({ trialEndsAt: null }), { now }), null);
  assert.equal(trialNoticeStage(null, { now }), null);
});

test('reminders can be put away one at a time; the first-day note cannot', () => {
  assert.equal(trialNoticeCanDismiss('start'), false);
  for (const stage of ['days', 'tomorrow', 'today']) assert.equal(trialNoticeCanDismiss(stage), true);
  assert.notEqual(trialNoticeDismissKey('u1', 'days'), trialNoticeDismissKey('u1', 'tomorrow'));
  assert.notEqual(trialNoticeDismissKey('u1', 'days'), trialNoticeDismissKey('u2', 'days'));
  assert.equal(typeof TRIAL_NOTICE_DISMISSED, 'string');
});

test('the question offers what the rule allows, minus the one kept when changing', () => {
  assert.deepEqual(trialChoiceOptions(), [...TYPE_GROUPS]);
  assert.deepEqual(trialChoiceOptions('books'), TYPE_GROUPS.filter(type => type !== 'books'));
  // Every row has a name to show.
  for (const type of trialChoiceOptions()) assert.ok(FREE_PLAN.names[type]);
});

test('what a refused choice says', () => {
  assert.equal(trialChoiceProblem({ ok: true, freeType: 'screen', alreadyChosen: false }), null);
  assert.equal(trialChoiceProblem({ ok: false, freeType: null, alreadyChosen: false }), 'failed');
  assert.equal(trialChoiceProblem({ ok: false, freeType: null, alreadyChosen: true }), 'failed');
  assert.equal(trialChoiceProblem({ ok: false, freeType: 'books', alreadyChosen: true }), 'taken');
  assert.equal(trialChoiceProblem({ ok: false, freeType: 'books', alreadyChosen: true }, { change: true }), 'tooSoon');
});

test('copy: every stage has words, in the prices Premium is sold at', () => {
  const N = TRIAL_STAGE_B.notice;
  assert.ok(N.start.title && N.start.body && N.tomorrow.title && N.today.title);
  assert.equal(N.days.title(4), '4 days of Premium left');
  assert.match(N.days.body(3), /In 3 days/);
  // Premium is $3 monthly or $24 yearly.
  for (const line of [TRIAL_STAGE_B.choice.footnote, TRIAL_STAGE_B.premium.during.note]) {
    assert.match(line, /\$24 a year/);
    assert.match(line, /\$3 a month/);
  }
  assert.equal(TRIAL_STAGE_B.choice.keeps(FREE_PLAN.names.screen), 'Stay free keeps Movies and TV.');
  assert.match(N.start.body, /movies and TV, books, games, or anime and manga/);
  assert.match(N.tomorrow.body, /movies and TV, books, games, or anime and manga/);
  // No em dashes in anything a person reads.
  assert.doesNotMatch(JSON.stringify(TRIAL_STAGE_B, (_key, value) => (typeof value === 'function' ? value('x') : value)), /—/);
});
