import assert from 'node:assert/strict';
import test from 'node:test';
import { watchBillingStatus } from '../../billingStatusPoll.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('nine parts of the screen showing billing make one request, then one a minute, and stop with the last', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let reads = 0;
  const read = async () => ({ plan: 'premium', read: ++reads });
  const heard = Array.from({ length: 9 }, () => []);
  const stops = heard.map((answers) => watchBillingStatus('user-a', (answer) => answers.push(answer), read));
  await settle();
  assert.equal(reads, 1);
  for (const answers of heard) assert.deepEqual(answers, [{ data: { plan: 'premium', read: 1 }, failed: false }]);

  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(reads, 2);
  assert.equal(heard[8].length, 2);

  // Eight go away: the one left is still told.
  stops.slice(0, 8).forEach((stop) => stop());
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(reads, 3);
  assert.equal(heard[0].length, 2);
  assert.equal(heard[8].length, 3);

  // The last goes: nothing is asked again.
  stops[8]();
  t.mock.timers.tick(180_000);
  await settle();
  assert.equal(reads, 3);
});

test('a part that appears later asks once more, and each person has their own read', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const reads = [];
  const read = (who) => async () => { reads.push(who); return who; };
  const first = [];
  const stopA = watchBillingStatus('user-b', (answer) => first.push(answer.data), read('b'));
  await settle();
  const later = [];
  const stopLater = watchBillingStatus('user-b', (answer) => later.push(answer.data), read('b'));
  const other = [];
  const stopC = watchBillingStatus('user-c', (answer) => other.push(answer.data), read('c'));
  await settle();
  assert.deepEqual(reads, ['b', 'b', 'c']);
  assert.deepEqual([first, later, other], [['b', 'b'], ['b'], ['c']]);
  stopA(); stopLater(); stopC();
});

test('a failed read is told as failed with no data, and the next minute asks again', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let fail = true;
  const heard = [];
  const stop = watchBillingStatus('user-d', (answer) => heard.push(answer), async () => {
    if (fail) throw new Error('down');
    return { plan: 'free' };
  });
  await settle();
  fail = false;
  t.mock.timers.tick(60_000);
  await settle();
  assert.deepEqual(heard, [{ data: null, failed: true }, { data: { plan: 'free' }, failed: false }]);
  stop();
});

test('a read that never answers is given up on: the next minute asks again, and its late answer is ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  /** @type {Array<(value: unknown) => void>} */
  const answers = [];
  const heard = [];
  const stop = watchBillingStatus('user-e', (answer) => heard.push(answer.data), () => new Promise((resolve) => answers.push(resolve)));
  await settle();
  assert.equal(answers.length, 1);
  t.mock.timers.tick(60_000);
  await settle();
  // The first is still hanging, so a second was started.
  assert.equal(answers.length, 2);
  answers[1]('new');
  await settle();
  answers[0]('old');
  await settle();
  assert.deepEqual(heard, ['new']);
  stop();
});
