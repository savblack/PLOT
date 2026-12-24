import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, decide, maskEmail, parseSent, planRun, signupTime, withSent } from '../src/plan.js';
import { STEPS } from '../src/steps.js';

// Template ids are whatever Brevo handed out; the rules must not depend on them.
const steps = STEPS.map((step, i) => ({ ...step, templateId: 100 + i }));
const goLive = Date.parse('2027-01-10T00:00:00Z');
const signup = Date.parse('2027-01-12T09:00:00Z');
const at = (days, hours = 1) => signup + days * DAY_MS + hours * 3_600_000;

const contact = (over = {}) => ({
  id: 1,
  email: 'reader@example.com',
  emailBlacklisted: false,
  createdAt: new Date(signup).toISOString(),
  attributes: {},
  ...over,
});
const keyFor = (c, now) => decide(c, { now, goLive, steps }).step?.key ?? null;
const reasonFor = (c, now) => decide(c, { now, goLive, steps }).reason ?? null;

test('each step is due on its day', () => {
  assert.equal(keyFor(contact(), at(0)), 'welcome');
  const had = (...keys) => contact({ attributes: { LIFECYCLE_SENT: keys.join(',') } });
  assert.equal(keyFor(had('welcome'), at(2)), 'day2');
  assert.equal(keyFor(had('welcome', 'day2'), at(7)), 'day7');
  // Three whole days left of the 14: the 11th day.
  assert.equal(keyFor(had('welcome', 'day2', 'day7'), at(10)), 'day11');
  // The free plan starts 14 days after signup, to the hour.
  assert.equal(keyFor(had('welcome', 'day2', 'day7', 'day11'), at(13, 23)), null);
  assert.equal(keyFor(had('welcome', 'day2', 'day7', 'day11'), at(14, 0)), 'day15');
  assert.equal(keyFor(had('welcome', 'day2', 'day7', 'day11', 'day15'), at(30)), 'day30');
});

test('the welcome here is the fallback: notify-signup sends it at signup', () => {
  // Sent and recorded at signup: the Worker stays out of it.
  assert.equal(keyFor(contact({ attributes: { LIFECYCLE_SENT: 'welcome' } }), at(0)), null);
  // Not recorded (Brevo was down at signup): the Worker sends it, but not in
  // the first hour, while the signup send may still be on its way.
  assert.equal(keyFor(contact(), at(0, 0.5)), null);
  assert.equal(keyFor(contact(), at(0, 1)), 'welcome');
  assert.equal(keyFor(contact(), at(1)), 'welcome');
});

test('nothing is due on the days in between', () => {
  const all = contact({ attributes: { LIFECYCLE_SENT: 'welcome,day2,day7,day11,day15,day30' } });
  for (let day = 0; day <= 60; day += 1) assert.equal(keyFor(all, at(day)), null);
  const fresh = contact({ attributes: { LIFECYCLE_SENT: 'welcome' } });
  assert.equal(keyFor(fresh, at(1)), null);
  assert.equal(reasonFor(fresh, at(1)), 'nothing-due');
});

test('a missed day is caught up only while the grace lasts', () => {
  const had = contact({ attributes: { LIFECYCLE_SENT: 'welcome' } });
  assert.equal(keyFor(had, at(3)), 'day2');
  assert.equal(keyFor(had, at(4)), 'day2');
  assert.equal(keyFor(had, at(5)), null);
  // Nobody gets a "day 2" email on day 40, or a welcome a month late.
  assert.equal(keyFor(contact(), at(40)), null);
  assert.equal(keyFor(contact(), at(3)), 'day2');
});

test('the two emails about the 14 days ending get one spare day and no more', () => {
  const had = contact({ attributes: { LIFECYCLE_SENT: 'welcome,day2,day7' } });
  assert.equal(keyFor(had, at(11)), 'day11');
  assert.equal(keyFor(had, at(12)), null);
  const later = contact({ attributes: { LIFECYCLE_SENT: 'welcome,day2,day7,day11' } });
  assert.equal(keyFor(later, at(15)), 'day15');
  assert.equal(keyFor(later, at(16)), null);
});

test('a step already recorded is never sent again', () => {
  for (const step of steps) {
    const had = contact({ attributes: { LIFECYCLE_SENT: steps.map((s) => s.key).join(',') } });
    assert.equal(keyFor(had, at(step.afterDays)), null);
  }
  // A rerun the same day, after the record was written.
  assert.equal(keyFor(contact({ attributes: { LIFECYCLE_SENT: 'welcome' } }), at(0, 5)), null);
});

test('one email per person per run, earliest first', () => {
  // Welcome was missed and day 2 is due too: the welcome goes, day 2 waits.
  assert.equal(keyFor(contact(), at(2)), 'welcome');
  assert.equal(keyFor(contact({ attributes: { LIFECYCLE_SENT: 'welcome' } }), at(3)), 'day2');
});

test('a Premium member skips the steps that sell Premium or explain the free choice', () => {
  const premium = (sent) => contact({ attributes: { IS_PREMIUM: true, LIFECYCLE_SENT: sent } });
  assert.equal(keyFor(premium('welcome,day2,day7'), at(10)), null);
  assert.equal(reasonFor(premium('welcome,day2,day7'), at(10)), 'premium');
  assert.equal(keyFor(premium('welcome,day2,day7'), at(14)), null);
  // The rest still reach them.
  assert.equal(keyFor(premium(''), at(0)), 'welcome');
  assert.equal(keyFor(premium('welcome'), at(2)), 'day2');
  assert.equal(keyFor(premium('welcome,day2'), at(7)), 'day7');
  assert.equal(keyFor(premium('welcome,day2,day7'), at(30)), 'day30');
  // Only a real true counts.
  const notPremium = contact({ attributes: { IS_PREMIUM: false, LIFECYCLE_SENT: 'welcome,day2,day7' } });
  assert.equal(keyFor(notPremium, at(10)), 'day11');
});

test('an unsubscribed contact gets nothing', () => {
  const gone = contact({ emailBlacklisted: true });
  for (let day = 0; day <= 35; day += 1) assert.equal(keyFor(gone, at(day)), null);
  assert.equal(reasonFor(gone, at(0)), 'unsubscribed');
});

test('an account from before go-live gets nothing, ever', () => {
  const old = contact({ createdAt: new Date(goLive - 1).toISOString() });
  const oldSignup = goLive - 1;
  for (let day = 0; day <= 35; day += 1) {
    assert.equal(decide(old, { now: oldSignup + day * DAY_MS + 1000, goLive, steps }).step, null);
  }
  assert.equal(decide(old, { now: oldSignup + 1000, goLive, steps }).reason, 'before-go-live');
  // Created at the go-live moment is in.
  const first = contact({ createdAt: new Date(goLive).toISOString() });
  assert.equal(decide(first, { now: goLive + 2 * 3_600_000, goLive, steps }).step?.key, 'welcome');
});

test('no go-live date means nobody is eligible', () => {
  assert.equal(decide(contact(), { now: at(0), goLive: NaN, steps }).reason, 'before-go-live');
});

test('an old account whose Brevo contact was created late stays behind go-live', () => {
  const imported = contact({ attributes: { SIGNUP_DATE: '2026-06-01' } });
  assert.equal(signupTime(imported), Date.parse('2026-06-01'));
  assert.equal(reasonFor(imported, at(0)), 'before-go-live');
  // The usual case: SIGNUP_DATE is the same day and has no time, so createdAt wins.
  const usual = contact({ attributes: { SIGNUP_DATE: '2027-01-12' } });
  assert.equal(signupTime(usual), signup);
});

test('a contact with no usable date or address is skipped', () => {
  assert.equal(reasonFor(contact({ createdAt: 'nonsense' }), at(0)), 'no-signup-date');
  assert.equal(reasonFor(contact({ email: '' }), at(0)), 'no-email');
  // A clock that disagrees with Brevo's must not send early.
  assert.equal(keyFor(contact(), signup - 1000), null);
});

test('a step with no template is not sent', () => {
  const blank = steps.map((step) => ({ ...step, templateId: 0 }));
  assert.equal(decide(contact(), { now: at(0), goLive, steps: blank }).reason, 'no-template');
});

test('the cap holds, and what it left behind is counted', () => {
  const people = Array.from({ length: 30 }, (_, i) => contact({ id: i, email: `reader${i}@example.com` }));
  const plan = planRun(people, { now: at(0), goLive, steps, maxSends: 20 });
  assert.equal(plan.sends.length, 20);
  assert.equal(plan.deferred, 10);
  const under = planRun(people.slice(0, 5), { now: at(0), goLive, steps, maxSends: 20 });
  assert.equal(under.sends.length, 5);
  assert.equal(under.deferred, 0);
});

test('when the cap bites, the emails about to expire go first', () => {
  // Thirty welcomes (two more days to send them) listed ahead of one person
  // whose "three days left" email is on its last day.
  const fresh = Array.from({ length: 30 }, (_, i) => contact({ id: i, email: `new${i}@example.com`, createdAt: new Date(at(11) - 3_600_000).toISOString() }));
  const lastChance = contact({ id: 99, email: 'last@example.com', attributes: { LIFECYCLE_SENT: 'welcome,day2,day7' } });
  const plan = planRun([...fresh, lastChance], { now: at(11), goLive, steps, maxSends: 20 });
  assert.equal(plan.sends[0].contact.id, 99);
  assert.equal(plan.sends[0].step.key, 'day11');
  assert.equal(plan.sends.length, 20);
  assert.equal(plan.deferred, 11);
});

test('a run counts why people were skipped and never plans one address twice', () => {
  const plan = planRun([
    contact({ id: 1 }),
    contact({ id: 2, email: 'READER@example.com' }),
    contact({ id: 3, email: 'gone@example.com', emailBlacklisted: true }),
    contact({ id: 4, email: 'old@example.com', createdAt: '2026-11-01T00:00:00Z' }),
  ], { now: at(0), goLive, steps, maxSends: 20 });
  assert.deepEqual(plan.sends.map((s) => [s.contact.id, s.step.key]), [[1, 'welcome']]);
  assert.deepEqual(plan.skipped, { unsubscribed: 1, 'before-go-live': 1 });
});

test('the sent record keeps what was there', () => {
  assert.equal(withSent(undefined, 'welcome'), 'welcome');
  assert.equal(withSent('welcome', 'day2'), 'welcome,day2');
  assert.equal(withSent('welcome, day2', 'day2'), 'welcome,day2');
  assert.deepEqual([...parseSent(' welcome ,, day7 ')], ['welcome', 'day7']);
  assert.deepEqual([...parseSent(null)], []);
});

test('logs show a masked address', () => {
  assert.equal(maskEmail('savannah@outlook.com'), 's***@o***.com');
});

test('with a marketing list set, only the welcome goes to people who did not opt in', () => {
  const opts = (now, consentListId) => ({ now, goLive, steps, consentListId });
  const had = (keys, listIds) => contact({ listIds, attributes: { LIFECYCLE_SENT: keys.join(',') } });
  // The welcome is about the account, so it goes to everyone.
  assert.equal(decide(contact({ listIds: [4] }), opts(at(0), 7)).step?.key, 'welcome');
  // Day 2 needs the marketing list.
  assert.equal(decide(had(['welcome'], [4]), opts(at(2), 7)).reason, 'no-marketing-consent');
  assert.equal(decide(had(['welcome'], [4, 7]), opts(at(2), 7)).step?.key, 'day2');
  // No list id (0) fails closed: nobody gets a marketing step.
  assert.equal(decide(had(['welcome'], [4, 7]), opts(at(2), 0)).reason, 'no-marketing-consent');
  // No listIds on the contact at all is treated as not opted in.
  assert.equal(decide(had(['welcome']), opts(at(2), 7)).reason, 'no-marketing-consent');
});

test('every step but the welcome is a marketing step', () => {
  assert.deepEqual(STEPS.filter((step) => !step.marketing).map((step) => step.key), ['welcome']);
});
