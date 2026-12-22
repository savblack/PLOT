import assert from 'node:assert/strict';
import { urgentEmail } from '../../../../../supabase/functions/_shared/urgentEmail.js';
import { test } from 'node:test';
import { chooseRestart, maybeRestart, notAnswering, projectRef, restartEmail, restartMissing } from '../src/dbRestart.js';
import { classify } from '../src/index.js';

const MIN = 60_000;
const now = Date.parse('2026-12-21T12:00:00Z');
const base = { now, afterMinutes: 15, cooldownMinutes: 120, maxPerDay: 3 };
const down = { state: 'broken', reason: 'database did not answer (HTTP 522)' };
const healthy = { state: 'healthy', reason: 'database answered' };

test('notAnswering: timeouts and 5xx count; a wrong answer does not', () => {
  assert.equal(notAnswering('request failed: The operation was aborted due to timeout'), true);
  assert.equal(notAnswering(classify.rest(522, null).reason), true);
  assert.equal(notAnswering(classify.rest(503, null).reason), true);
  assert.equal(notAnswering(classify.rest(544, null).reason), true);
  assert.equal(notAnswering(classify.rest(401, null).reason), false, 'a changed key is not fixed by a restart');
  assert.equal(notAnswering(classify.rest(404, null).reason), false);
  assert.equal(notAnswering(classify.rest(200, {}).reason), false);
  assert.equal(notAnswering(''), false);
});

test('projectRef reads the ref from SUPABASE_URL and nothing else', () => {
  assert.equal(projectRef({ SUPABASE_URL: 'https://mkegtssedjyqldysvzga.supabase.co' }), 'mkegtssedjyqldysvzga');
  assert.equal(projectRef({ SUPABASE_URL: 'https://mkegtssedjyqldysvzga.supabase.co/' }), 'mkegtssedjyqldysvzga');
  assert.equal(projectRef({ SUPABASE_URL: 'https://example.com' }), null);
  assert.equal(projectRef({}), null);
  assert.deepEqual(restartMissing({}), ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_URL']);
});

test('the first failing run starts the window and waits', () => {
  const d = chooseRestart({ ...base, rest: down, state: null });
  assert.equal(d.action, 'wait');
  assert.equal(d.state.failingSince, now);
});

test('restarts once it has failed for the whole window', () => {
  assert.equal(chooseRestart({ ...base, rest: down, state: { failingSince: now - 10 * MIN } }).action, 'wait');
  const d = chooseRestart({ ...base, rest: down, state: { failingSince: now - 15 * MIN } });
  assert.equal(d.action, 'restart');
  assert.match(d.reason, /15 minutes/);
});

test('one healthy run, or a wrong answer, resets the window', () => {
  const failing = { failingSince: now - 30 * MIN, history: [], last: null };
  for (const rest of [healthy, { state: 'broken', reason: 'database did not answer (HTTP 401)' }, null]) {
    const d = chooseRestart({ ...base, rest, state: failing });
    assert.equal(d.action, 'none');
    assert.equal(d.state.failingSince, null);
  }
});

test('waits two hours between restarts and stops after three a day', () => {
  const failing = { failingSince: now - 60 * MIN };
  const soon = chooseRestart({ ...base, rest: down, state: { ...failing, last: now - 60 * MIN, history: [now - 60 * MIN] } });
  assert.equal(soon.action, 'none');
  assert.match(soon.reason, /60 minutes ago/);
  const capped = { ...failing, last: now - 180 * MIN, history: [now - 180 * MIN, now - 400 * MIN, now - 700 * MIN] };
  assert.match(chooseRestart({ ...base, rest: down, state: capped }).reason, /3 times in 24 hours/);
  const older = { ...capped, history: [now - 180 * MIN, now - 400 * MIN, now - 25 * 60 * MIN] };
  assert.equal(chooseRestart({ ...base, rest: down, state: older }).action, 'restart', 'only the last 24 hours count');
});

const env = { DB_RESTART: 'on', SUPABASE_ACCESS_TOKEN: 't', SUPABASE_URL: 'https://mkegtssedjyqldysvzga.supabase.co' };
const fakeApi = (routes, calls) => async (url, init = {}) => {
  const key = `${init.method || 'GET'} ${url.replace('https://api.supabase.com/v1/projects/mkegtssedjyqldysvzga', '') || '/'}`;
  calls.push(key);
  assert.equal(init.headers.Authorization, 'Bearer t');
  const r = routes[key] ?? { status: 404, json: { message: 'not found' } };
  return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status ?? 200 });
};
const due = { failingSince: now - 20 * MIN };

test('maybeRestart checks the project is healthy, restarts it and records when', async () => {
  const calls = [];
  const http = fakeApi({ 'GET /': { json: { status: 'ACTIVE_HEALTHY' } }, 'POST /restart': {} }, calls);
  const r = await maybeRestart(env, { rest: down, now, state: due, http });
  assert.equal(r.action, 'restart');
  assert.deepEqual(calls, ['GET /', 'POST /restart']);
  assert.deepEqual(r.state, { history: [now], last: now, failingSince: now, failedAt: null });
});

test('maybeRestart leaves a project that is already restarting, paused or restoring', async () => {
  for (const status of ['COMING_UP', 'INACTIVE', 'RESTORING', 'UPGRADING']) {
    const calls = [];
    const r = await maybeRestart(env, { rest: down, now, state: due, http: fakeApi({ 'GET /': { json: { status } } }, calls) });
    assert.equal(r.action, 'none');
    assert.match(r.reason, new RegExp(status));
    assert.deepEqual(calls, ['GET /'], 'no restart sent');
  }
});

test('a refused restart keeps the window, and emails once per cooldown', async () => {
  const http = fakeApi({ 'GET /': { json: { status: 'ACTIVE_HEALTHY' } }, 'POST /restart': { status: 403, json: { message: 'Forbidden' } } }, []);
  const first = await maybeRestart(env, { rest: down, now, state: due, http });
  assert.equal(first.action, 'failed');
  assert.equal(first.notify, true);
  assert.match(first.reason, /HTTP 403 \(Forbidden\)/);
  assert.equal(first.state.failingSince, due.failingSince, 'next run tries again without a new wait');
  const again = await maybeRestart(env, { rest: down, now: now + 5 * MIN, state: first.state, http });
  assert.equal(again.action, 'failed');
  assert.equal(again.notify, false, 'no second email five minutes later');
});

test('off unless DB_RESTART is "on" and the token is set', async () => {
  const http = () => { throw new Error('must not call Supabase'); };
  assert.equal((await maybeRestart({ ...env, DB_RESTART: 'off' }, { rest: down, now, state: due, http })).action, 'off');
  const r = await maybeRestart({ ...env, SUPABASE_ACCESS_TOKEN: '' }, { rest: down, now, state: due, http });
  assert.equal(r.action, 'off');
  assert.match(r.reason, /SUPABASE_ACCESS_TOKEN/);
});

test('restartEmail: says what was done, never an em dash', () => {
  const done = urgentEmail(restartEmail({ action: 'restart', reason: 'not answering for 20 minutes' }, { reason: down.reason }));
  assert.match(done.subject, /^Plot urgent: .*restarted/);
  assert.match(done.html, /20 minutes/);
  const failed = urgentEmail(restartEmail({ action: 'failed', reason: 'restart refused: HTTP 403' }, { reason: '<b>x</b>' }));
  assert.match(failed.subject, /^Plot urgent: /);
  assert.match(failed.html, /Restart project/);
  assert.doesNotMatch(failed.html, /<b>x/, 'reasons are escaped');
  for (const e of [done, failed]) assert.doesNotMatch(e.subject + e.html + e.text, /[\u2013\u2014]/);
});

test('worker: production not answering for 15 minutes is restarted once, with an email and no GitHub issue', async () => {
  const { run } = await import('../src/index.js');
  const kv = new Map();
  const STATE = {
    get: async (k, type) => (kv.has(k) ? (type === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
    put: async (k, v) => { kv.set(k, v); },
  };
  const calls = [];
  const saved = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = init.method || 'GET';
    calls.push(`${method} ${url}`);
    if (url.includes('/rest/v1/episode_airings')) return new Response('', { status: 522 });
    if (url.endsWith('/functions/v1/billing-availability')) return Response.json({ checkoutAvailable: true });
    if (url === 'https://api.supabase.com/v1/projects/mkegtssedjyqldysvzga') return Response.json({ status: 'ACTIVE_HEALTHY' });
    if (url === 'https://api.supabase.com/v1/projects/mkegtssedjyqldysvzga/restart' && method === 'POST') return new Response(null, { status: 200 });
    if (url === 'https://api.resend.com/emails') return Response.json({});
    throw new Error(`unexpected fetch ${method} ${url}`);
  };
  try {
    const workerEnv = {
      ...env, STATE, SUPABASE_PUBLISHABLE_KEY: 'pk', WAIT_SECONDS: '0', RESEND_API_KEY: 're',
      ALERT_EMAIL: 'a@example.com', ALERT_FROM: 'b@example.com', GITHUB_TOKEN: 'g', GITHUB_REPO: 'o/r',
    };
    const restarts = () => calls.filter((c) => c.endsWith('/restart')).length;
    const first = await run(workerEnv, 'uptime');
    assert.equal(first.restart.action, 'wait', 'the first failing run only starts the window');
    assert.equal(restarts(), 0);

    // Fifteen minutes later, still not answering.
    const stored = JSON.parse(kv.get('dbrestart-state'));
    kv.set('dbrestart-state', JSON.stringify({ ...stored, failingSince: stored.failingSince - 15 * MIN }));
    const second = await run(workerEnv, 'uptime');
    assert.equal(second.restart.action, 'restart');
    assert.equal(restarts(), 1);
    // GITHUB_TOKEN is set, and the fetch stub throws on any GitHub call.
    assert.equal(calls.filter((c) => new URL(c.split(' ')[1]).hostname === 'api.github.com').length, 0, 'no GitHub issue');
    assert.equal(calls.filter((c) => c === 'POST https://api.resend.com/emails').length, 2, 'the outage email and the restart email');

    const third = await run(workerEnv, 'uptime');
    assert.equal(third.restart.action, 'wait', 'a fresh window after a restart');
    assert.equal(restarts(), 1);
  } finally {
    globalThis.fetch = saved;
  }
});
