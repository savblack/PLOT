import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { run, runAndReport, settings } from '../src/index.js';
import { STEPS } from '../src/steps.js';
import { decodeEmailParam, verifyUnsubscribeToken } from '../../../../../supabase/functions/_shared/emailUnsubscribe.js';

const signup = Date.parse('2027-01-12T09:00:00Z');
const now = signup + 3_600_000;
const baseEnv = {
  LIFECYCLE_SEND_ENABLED: 'true',
  LIFECYCLE_DRY_RUN: 'false',
  LIFECYCLE_GO_LIVE: '2027-01-10T00:00:00Z',
  BREVO_LIST_ID: '4',
  BREVO_API_KEY: 'test-key',
  EMAIL_PREFS_SECRET: 'test-secret',
  EMAIL_PREFS_URL: 'https://example.supabase.co/functions/v1/email-preferences',
  APP_URL: 'https://app.example.com',
};
const welcomeId = STEPS.find((step) => step.key === 'welcome').templateId;

/**
 * A pretend Brevo that remembers what it was told, so a second run sees the
 * first run's records, exactly as the real one would the next day.
 */
function fakeBrevo(contacts, { failSend = () => false, failRecord = () => false, attributes = ['LIFECYCLE_SENT', 'LIFECYCLE_EMAILS'] } = {}) {
  const state = { contacts: contacts.map((c) => ({ attributes: {}, emailBlacklisted: false, ...c })), sends: [], extras: [], records: [], alerts: [], calls: [] };
  state.fetch = async (url, init = {}) => {
    const { pathname, searchParams } = new URL(url);
    const method = init.method ?? 'GET';
    state.calls.push(`${method} ${pathname}`);
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.startsWith('https://api.resend.com/')) {
      state.alerts.push(body);
      return new Response('{}', { status: 200 });
    }
    assert.equal(init.headers['api-key'], 'test-key');
    if (method === 'GET' && pathname === '/v3/contacts/attributes') {
      return Response.json({ attributes: attributes.map((name) => ({ name })) });
    }
    if (method === 'GET' && pathname === '/v3/contacts/lists/4/contacts') {
      const offset = Number(searchParams.get('offset'));
      const limit = Number(searchParams.get('limit'));
      return Response.json({ contacts: state.contacts.slice(offset, offset + limit), count: state.contacts.length });
    }
    if (method === 'POST' && pathname === '/v3/smtp/email') {
      if (failSend(body)) return new Response('{"message":"no"}', { status: 400 });
      state.sends.push({ email: body.to[0].email, templateId: body.templateId, tags: body.tags });
      state.extras.push({ email: body.to[0].email, params: body.params, headers: body.headers });
      return Response.json({ messageId: 'x' }, { status: 201 });
    }
    if (method === 'PUT' && pathname.startsWith('/v3/contacts/')) {
      const email = decodeURIComponent(pathname.slice('/v3/contacts/'.length));
      if (failRecord(email)) return new Response('{}', { status: 500 });
      state.records.push({ email, attributes: body.attributes });
      Object.assign(state.contacts.find((c) => c.email === email).attributes, body.attributes);
      return new Response(null, { status: 204 });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  };
  return state;
}
const person = (i, over = {}) => ({ id: i, email: `reader${i}@example.com`, createdAt: new Date(signup).toISOString(), ...over });
const quiet = () => {};

test('the step table has a real Brevo template for every step', () => {
  for (const step of STEPS) assert.ok(Number.isInteger(step.templateId) && step.templateId > 14, `${step.key} has no template id`);
});

test('the committed settings send nothing', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, /^LIFECYCLE_SEND_ENABLED = "false"$/m);
  assert.match(toml, /^LIFECYCLE_DRY_RUN = "false"$/m);
  assert.equal(settings({}).mode, 'off');
  assert.equal(settings({ LIFECYCLE_SEND_ENABLED: 'yes' }).mode, 'off');
  assert.equal(settings({ LIFECYCLE_SEND_ENABLED: 'true' }).mode, 'send');
  // Dry run wins over the switch.
  assert.equal(settings({ LIFECYCLE_SEND_ENABLED: 'true', LIFECYCLE_DRY_RUN: 'true' }).mode, 'dry-run');
});

test('switched off, a run makes no request at all and needs no key', async () => {
  const brevo = fakeBrevo([person(1)]);
  const summary = await runAndReport({ LIFECYCLE_SEND_ENABLED: 'false' }, { now, fetchImpl: brevo.fetch });
  assert.equal(summary.mode, 'off');
  assert.equal(summary.ok, true);
  assert.deepEqual(brevo.calls, []);
});

test('a run sends the day\'s email, then records it on the contact', async () => {
  const brevo = fakeBrevo([person(1), person(2, { attributes: { LIFECYCLE_SENT: 'welcome' } }), person(3, { emailBlacklisted: true })]);
  const summary = await run(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.deepEqual(brevo.sends, [{ email: 'reader1@example.com', templateId: welcomeId, tags: ['lifecycle_welcome'] }]);
  assert.deepEqual(brevo.records, [{ email: 'reader1@example.com', attributes: { LIFECYCLE_SENT: 'welcome' } }]);
  assert.equal(summary.sent, 1);
  assert.equal(summary.ok, true);
  assert.deepEqual(summary.skipped, { 'nothing-due': 1, unsubscribed: 1 });
  // The record is written after the send, never before.
  assert.ok(brevo.calls.indexOf('POST /v3/smtp/email') < brevo.calls.findIndex((call) => call.startsWith('PUT ')));
});

test('running twice, or the next day after a missed day, never sends the same email again', async () => {
  const brevo = fakeBrevo([person(1), person(2)]);
  await run(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  await run(baseEnv, { now: now + 60_000, fetchImpl: brevo.fetch, log: quiet });
  await run(baseEnv, { now: now + 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(brevo.sends.length, 2);
  assert.deepEqual(brevo.sends.map((s) => s.email).sort(), ['reader1@example.com', 'reader2@example.com']);
});

test('a record keeps the steps that were already there', async () => {
  const brevo = fakeBrevo([person(1, { attributes: { LIFECYCLE_SENT: 'welcome' } })]);
  await run(baseEnv, { now: now + 2 * 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  assert.deepEqual(brevo.records[0].attributes, { LIFECYCLE_SENT: 'welcome,day2' });
});

test('a dry run logs who would get what and sends nothing', async () => {
  const brevo = fakeBrevo([person(1), person(2)]);
  const lines = [];
  const summary = await run({ ...baseEnv, LIFECYCLE_DRY_RUN: 'true' }, { now, fetchImpl: brevo.fetch, log: (line) => lines.push(line) });
  assert.equal(summary.mode, 'dry-run');
  assert.equal(summary.sent, 0);
  assert.equal(summary.due, 2);
  assert.deepEqual(brevo.sends, []);
  assert.deepEqual(brevo.records, []);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /contact 1 \(r\*\*\*@e\*\*\*\.com\) would get "welcome"/);
  // No full address in the log.
  assert.ok(!lines.join('\n').includes('reader1@example.com'));
});

test('accounts from before go-live get nothing when the switch goes on', async () => {
  const old = Array.from({ length: 5 }, (_, i) => person(i, { createdAt: '2026-12-01T00:00:00Z' }));
  const brevo = fakeBrevo(old);
  for (const day of [0, 2, 7, 10, 14, 30]) {
    await run(baseEnv, { now: Date.parse('2027-01-10T16:00:00Z') + day * 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  }
  assert.deepEqual(brevo.sends, []);
});

test('the cap holds, the log says so, and tomorrow picks up the rest', async () => {
  const brevo = fakeBrevo(Array.from({ length: 8 }, (_, i) => person(i)));
  const lines = [];
  const env = { ...baseEnv, MAX_SENDS_PER_RUN: '5', REQUEST_BUDGET: '900' };
  const first = await run(env, { now, fetchImpl: brevo.fetch, log: (line) => lines.push(line) });
  assert.equal(first.sent, 5);
  assert.equal(first.deferred, 3);
  assert.equal(first.capHit, true);
  assert.match(lines.join('\n'), /the cap was hit\. 3 due email/);
  const second = await run(env, { now: now + 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(second.sent, 3);
  assert.equal(second.capHit, false);
  assert.equal(new Set(brevo.sends.map((s) => s.email)).size, 8);
});

test('a run stops sending before it runs out of requests', async () => {
  const brevo = fakeBrevo(Array.from({ length: 30 }, (_, i) => person(i)));
  const summary = await run({ ...baseEnv, MAX_SENDS_PER_RUN: '100' }, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.ok(brevo.calls.length <= 45, `made ${brevo.calls.length} requests`);
  assert.equal(summary.capHit, true);
  assert.equal(summary.sent + summary.deferred, 30);
  // Everything that was sent was also recorded.
  assert.equal(brevo.records.length, brevo.sends.length);
});

test('without the LIFECYCLE_SENT attribute nothing is sent, because nothing could be recorded', async () => {
  const brevo = fakeBrevo([person(1)], { attributes: ['FIRSTNAME'] });
  const summary = await runAndReport(baseEnv, { now, fetchImpl: brevo.fetch });
  assert.equal(summary.ok, false);
  assert.deepEqual(brevo.sends, []);
  assert.deepEqual(brevo.alerts, [], 'a failed run emails nobody');
});

test('a failed send is not recorded, is tried again next run, and emails nobody', async () => {
  let fail = true;
  const brevo = fakeBrevo([person(1), person(2)], { failSend: (body) => fail && body.to[0].email === 'reader1@example.com' });
  const summary = await runAndReport(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(summary.ok, false);
  assert.equal(summary.sent, 1);
  assert.deepEqual(brevo.records.map((r) => r.email), ['reader2@example.com']);
  assert.deepEqual(brevo.alerts, []);
  // The logged problem names the contact by id, never by address.
  assert.ok(!JSON.stringify(summary.errors).includes('reader1@example.com'));
  fail = false;
  await run(baseEnv, { now: now + 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  assert.deepEqual(brevo.sends.map((s) => s.email), ['reader2@example.com', 'reader1@example.com']);
});

test('Brevo refusing everything stops the run after three tries', async () => {
  const brevo = fakeBrevo(Array.from({ length: 10 }, (_, i) => person(i)), { failSend: () => true });
  const summary = await run(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(summary.sent, 0);
  assert.equal(brevo.calls.filter((call) => call === 'POST /v3/smtp/email').length, 3);
});

test('if a send cannot be recorded the run stops rather than risk more', async () => {
  const brevo = fakeBrevo([person(1), person(2), person(3)], { failRecord: (email) => email === 'reader1@example.com' });
  const summary = await runAndReport(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(summary.ok, false);
  assert.deepEqual(brevo.sends.map((s) => s.email), ['reader1@example.com']);
  // Tried twice before giving up.
  assert.equal(brevo.calls.filter((call) => call.startsWith('PUT ')).length, 2);
  assert.match(summary.errors[0], /could not be recorded/);
  assert.deepEqual(brevo.alerts, []);
});

test('a run that cannot start is reported as failed and emails nobody; a clean run is ok', async () => {
  const missingKey = fakeBrevo([]);
  const failed = await runAndReport({ ...baseEnv, BREVO_API_KEY: '' }, { now, fetchImpl: missingKey.fetch });
  assert.equal(failed.ok, false);
  assert.deepEqual(missingKey.alerts, []);

  const badDate = fakeBrevo([]);
  assert.equal((await runAndReport({ ...baseEnv, LIFECYCLE_GO_LIVE: 'soon' }, { now, fetchImpl: badDate.fetch })).ok, false);
  assert.deepEqual(badDate.alerts, []);

  const fine = fakeBrevo([person(1)]);
  const ok = await runAndReport(baseEnv, { now, fetchImpl: fine.fetch, log: quiet });
  assert.equal(ok.ok, true);
  assert.deepEqual(fine.alerts, []);
});

test('a long list is read page by page', async () => {
  const brevo = fakeBrevo(Array.from({ length: 1200 }, (_, i) => person(i, { createdAt: '2026-01-01T00:00:00Z' })));
  const summary = await run({ ...baseEnv, LIFECYCLE_DRY_RUN: 'true' }, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(summary.contacts, 1200);
  assert.equal(brevo.calls.filter((call) => call.includes('/lists/4/contacts')).length, 3);
});

test('the manual check needs the token, never sends, and reports what a run would do', async () => {
  const brevo = fakeBrevo([person(1)]);
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  globalThis.fetch = brevo.fetch;
  Date.now = () => now;
  try {
    const env = { ...baseEnv, LIFECYCLE_TOKEN: 'tok' };
    const url = 'https://lifecycle-mail.example.workers.dev/';
    assert.equal((await worker.fetch(new Request(url), env)).status, 404);
    assert.equal((await worker.fetch(new Request(url, { headers: { 'x-lifecycle-token': 'tok' } }), { ...env, LIFECYCLE_TOKEN: '' })).status, 404);
    const res = await worker.fetch(new Request(url, { headers: { 'x-lifecycle-token': 'tok' } }), env);
    const body = await res.json();
    assert.equal(body.configuredMode, 'send');
    assert.equal(body.mode, 'dry-run');
    assert.equal(body.wouldSend.length, 1);
    assert.deepEqual(brevo.sends, []);
    assert.deepEqual(brevo.records, []);
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
});

test('someone who said no to tips gets the welcome and nothing after it', async () => {
  const brevo = fakeBrevo([person(1, { attributes: { LIFECYCLE_EMAILS: false } }), person(2)]);
  for (const day of [0, 2, 7, 10, 14, 30]) {
    await run(baseEnv, { now: now + day * 86_400_000, fetchImpl: brevo.fetch, log: quiet });
  }
  const keys = (email) => brevo.sends.filter((s) => s.email === email).map((s) => s.tags[0]);
  assert.deepEqual(keys('reader1@example.com'), ['lifecycle_welcome']);
  assert.deepEqual(keys('reader2@example.com'), ['lifecycle_welcome', 'lifecycle_day2', 'lifecycle_day7', 'lifecycle_day11', 'lifecycle_day15', 'lifecycle_day30']);
});

test('every email carries a signed Unsubscribe link and a one-click List-Unsubscribe header', async () => {
  const brevo = fakeBrevo([person(1), person(2, { email: 'Mixed.Case@Example.com' })]);
  await run(baseEnv, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(brevo.extras.length, 2);
  for (const { email, params, headers } of brevo.extras) {
    const page = new URL(params.UNSUBSCRIBE_URL);
    assert.equal(page.origin + page.pathname, 'https://app.example.com/email/unsubscribe');
    assert.equal(decodeEmailParam(page.searchParams.get('e')), email.toLowerCase());
    assert.equal(await verifyUnsubscribeToken('test-secret', email, page.searchParams.get('t')), true);
    assert.equal(headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    const oneClick = new URL(headers['List-Unsubscribe'].replace(/^<|>$/g, ''));
    assert.equal(oneClick.origin + oneClick.pathname, 'https://example.supabase.co/functions/v1/email-preferences');
    assert.equal(oneClick.search, page.search);
  }
});

test('without the secret or the link settings a send run sends nothing; a dry run still reports', async () => {
  for (const missing of ['EMAIL_PREFS_SECRET', 'EMAIL_PREFS_URL', 'APP_URL']) {
    const brevo = fakeBrevo([person(1)]);
    const summary = await runAndReport({ ...baseEnv, [missing]: '' }, { now, fetchImpl: brevo.fetch, log: quiet });
    assert.equal(summary.ok, false, missing);
    assert.deepEqual(brevo.sends, [], missing);
  }
  const brevo = fakeBrevo([person(1)]);
  const dry = await run({ ...baseEnv, EMAIL_PREFS_SECRET: '', LIFECYCLE_DRY_RUN: 'true' }, { now, fetchImpl: brevo.fetch, log: quiet });
  assert.equal(dry.due, 1);
});

test('without the LIFECYCLE_EMAILS attribute nothing is sent, because an opt-out could not be kept', async () => {
  const brevo = fakeBrevo([person(1)], { attributes: ['LIFECYCLE_SENT'] });
  const summary = await runAndReport(baseEnv, { now, fetchImpl: brevo.fetch });
  assert.equal(summary.ok, false);
  assert.match(summary.errors[0], /LIFECYCLE_EMAILS/);
  assert.deepEqual(brevo.sends, []);
});
