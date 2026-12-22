import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONFLICT_TARGET, MARKER, PROD_SESSION_KEY, pickTitle, productionReadWrite, signedInReadWrite } from '../src/signin.js';
import { emailContent, run, signinChecksFor, signinProdChecksFor, watchFor } from '../src/index.js';

const UID = 'user-1';
const env = {
  SIGNIN_SUPABASE_URL: 'https://staging.example/',
  SIGNIN_PUBLISHABLE_KEY: 'pk',
  SIGNIN_EMAIL: 'watch@example.invalid',
  SIGNIN_PASSWORD: 'pw',
};
// Ids taken from this fake trending response, not real TMDB ids.
const TRENDING = {
  results: [
    { id: 11, media_type: 'person', name: 'Someone' },
    { id: 22, media_type: 'tv', name: 'A Show' },
    { id: 33, media_type: 'movie', title: 'A Film', poster_path: '/p.jpg' },
  ],
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A fake Supabase. Each route answers healthily unless `faults` overrides it,
 * and every request is recorded so tests can assert what was sent.
 */
function fakeSupabase({ faults = {}, history = [] } = {}) {
  const calls = [];
  const http = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method || 'GET'} ${u.pathname}`;
    calls.push({ key, url: u, init, body: init.body ? JSON.parse(init.body) : undefined });
    if (faults[key]) return faults[key](u, init);
    switch (key) {
      case 'POST /auth/v1/token':
        return u.searchParams.get('grant_type') === 'refresh_token'
          ? json(200, { access_token: 'jwt', refresh_token: `next-${calls.length}`, user: { id: UID, email: 'watch@example.invalid' } })
          : json(200, { access_token: 'jwt', user: { id: UID, email: 'watch@example.invalid' } });
      case 'POST /auth/v1/logout': return new Response(null, { status: 204 });
      case 'GET /rest/v1/profiles': return json(200, [{ id: UID }]);
      case 'GET /rest/v1/history': return json(200, history);
      case 'POST /rest/v1/history': return json(201, [{ id: 99, ...JSON.parse(init.body) }]);
      case 'DELETE /rest/v1/history': return json(200, [{ id: 99 }]);
      default: throw new Error(`unexpected ${key}`);
    }
  };
  return { http, calls };
}

const runOnce = (sb, trending = async () => TRENDING) => signedInReadWrite(env, { http: sb.http, trending, now: () => new Date('2026-11-11T00:00:00Z') });

test('conflict target matches the one the app writes with', () => {
  const core = readFileSync(new URL('../../../../../packages/core/userMedia.js', import.meta.url), 'utf8');
  assert.match(core, new RegExp(`HISTORY_CONFLICT_TARGET = '${CONFLICT_TARGET}'`));
});

test('healthy path: sign in, read, write a marked row, delete it, sign out', async () => {
  const sb = fakeSupabase();
  const r = await runOnce(sb);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(sb.calls.map((c) => c.key), [
    'POST /auth/v1/token',
    'GET /rest/v1/profiles',
    'GET /rest/v1/history',
    'POST /rest/v1/history',
    'DELETE /rest/v1/history',
    'POST /auth/v1/logout',
  ]);
  const write = sb.calls[3];
  assert.equal(write.url.searchParams.get('on_conflict'), CONFLICT_TARGET);
  assert.match(write.init.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(write.init.headers.Authorization, 'Bearer jwt');
  assert.deepEqual(write.body, {
    user_id: UID, tmdb_id: 33, media_type: 'movie', title: 'A Film', poster_path: '/p.jpg',
    watched_at: '2026-11-11T00:00:00.000Z', note: MARKER,
  });
  assert.equal(sb.calls[4].url.searchParams.get('id'), 'eq.99');
  assert.equal(sb.calls[0].body.email, 'watch@example.invalid');
});

test('a July-style write failure is reported as broken, with the Postgres code', async () => {
  const sb = fakeSupabase({
    faults: {
      'POST /rest/v1/history': () => json(400, { code: '42P10', message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification' }),
    },
  });
  const r = await runOnce(sb);
  assert.equal(r.ok, false);
  assert.ok(!r.blocked);
  assert.match(r.reason, /^write failed: HTTP 400 \(42P10: there is no unique/);
  assert.equal(sb.calls.at(-1).key, 'POST /auth/v1/logout', 'still signs out');
});

test('each step names itself when it fails', async () => {
  const cases = [
    [{ 'POST /auth/v1/token': () => json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) }, /^sign-in failed: HTTP 400 \(invalid_credentials/],
    [{ 'GET /rest/v1/profiles': () => json(200, []) }, /own profile row not returned/],
    [{ 'GET /rest/v1/history': () => json(500, { code: 'XX000', message: 'boom' }) }, /^read \(history\) failed: HTTP 500/],
    [{ 'POST /rest/v1/history': () => json(201, []) }, /no row came back/],
    [{ 'DELETE /rest/v1/history': () => json(200, []) }, /the row was not removed/],
    [{ 'DELETE /rest/v1/history': () => json(403, { code: '42501', message: 'permission denied' }) }, /^delete failed: HTTP 403 \(42501/],
  ];
  for (const [faults, pattern] of cases) {
    const r = await runOnce(fakeSupabase({ faults }));
    assert.equal(r.ok, false);
    assert.match(r.reason, pattern);
  }
});

test('leftover marker rows from an interrupted run are deleted first, real rows are left alone', async () => {
  const sb = fakeSupabase({
    history: [
      { id: 5, tmdb_id: 33, media_type: 'movie', note: MARKER },
      { id: 6, tmdb_id: 22, media_type: 'tv', note: null },
    ],
  });
  const r = await runOnce(sb);
  assert.equal(r.ok, true, r.reason);
  const deletes = sb.calls.filter((c) => c.key === 'DELETE /rest/v1/history');
  assert.equal(deletes[0].url.searchParams.get('id'), 'in.(5)');
  // 33 was only a leftover, so it is free again; 22 belongs to a real row.
  assert.equal(sb.calls.find((c) => c.key === 'POST /rest/v1/history').body.tmdb_id, 33);
});

test('no trending title means the watcher could not look, not that Plot is down', async () => {
  const empty = await runOnce(fakeSupabase(), async () => ({ results: [] }));
  assert.equal(empty.blocked, true);
  const down = await runOnce(fakeSupabase(), async () => { throw new Error('TMDB proxy HTTP 502'); });
  assert.equal(down.blocked, true);
  assert.match(down.reason, /TMDB proxy HTTP 502/);
});

test('pickTitle prefers a movie, skips people and titles already logged', () => {
  assert.equal(pickTitle(TRENDING, new Set()).tmdb_id, 33);
  assert.equal(pickTitle(TRENDING, new Set(['movie:33'])).tmdb_id, 22);
  assert.equal(pickTitle(TRENDING, new Set(['movie:33', 'tv:22'])), null);
  assert.equal(pickTitle(null, new Set()), null);
});

test('signinChecksFor: off without a URL, "not configured" without secrets', async () => {
  assert.deepEqual(signinChecksFor({}), []);
  const [half] = signinChecksFor({ SIGNIN_SUPABASE_URL: 'https://x' });
  const r = await half.read();
  assert.equal(r.blocked, true);
  assert.match(r.reason, /SIGNIN_PUBLISHABLE_KEY, SIGNIN_EMAIL, SIGNIN_PASSWORD unset/);
});

test('the hourly cron runs the signed-in watch, and wrangler.toml agrees', () => {
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const cron = toml.match(/^SIGNIN_CRON = "([^"]+)"/m)[1];
  const crons = JSON.parse(toml.match(/^crons = (\[.*\])$/m)[1]);
  // Paused since the 15 Dec 2026 outage: the hourly trigger is left out on
  // purpose, and the file must then carry the exact line that restores it.
  const restore = toml.match(/^#\s+crons = (\[.*\])$/m);
  const paused = /^# PAUSED since/m.test(toml) && restore && JSON.parse(restore[1]).includes(cron);
  assert.ok(crons.includes(cron) || paused, 'SIGNIN_CRON is one of the triggers, or its pause says how to restore it');
  assert.equal(watchFor(cron, { SIGNIN_CRON: cron }), 'signin');
  assert.equal(watchFor('*/5 * * * *', { SIGNIN_CRON: cron }), 'uptime');
  assert.equal(watchFor(cron, {}), 'uptime');
});

/** Memory KV and a fetch that records Resend calls, for end-to-end runs. */
function harness() {
  const store = new Map();
  const STATE = {
    get: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null),
    put: async (k, v) => { store.set(k, v); },
  };
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.resend.com/')) {
      sent.push(JSON.parse(init.body));
      return json(200, { id: 'email' });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return { store, STATE, sent, restore: () => { globalThis.fetch = realFetch; } };
}

test('a broken write on Staging is recorded and never emailed', async () => {
  const h = harness();
  try {
    const base = { ...env, STATE: h.STATE, RESEND_API_KEY: 'k', ALERT_EMAIL: 'a@example.invalid', ALERT_FROM: 'Plot <x@example.invalid>', ATTEMPTS: '2', WAIT_SECONDS: '0' };
    const broken = fakeSupabase({ faults: { 'POST /rest/v1/history': () => json(400, { code: '42P10', message: 'no matching constraint' }) } });
    const deps = (sb) => ({ http: sb.http, trending: async () => TRENDING, wait: async () => {} });

    const first = await run(base, 'signin', deps(broken));
    assert.equal(first.verdict.state, 'broken');
    assert.equal(first.email, 'down');
    assert.equal(first.stored, true);
    assert.deepEqual(h.sent, [], 'Staging has no users, so it is not urgent');
    assert.ok(h.store.has('signin-state'), 'own state key');
    assert.ok(!h.store.has('state'), 'uptime state untouched');

    const second = await run(base, 'signin', deps(broken));
    assert.equal(second.email, null, 'no repeat within the reminder window');

    const healed = await run(base, 'signin', deps(fakeSupabase()));
    assert.equal(healed.email, 'recovered');
    assert.deepEqual(h.sent, []);
  } finally {
    h.restore();
  }
});

test('Staging signed-in alerts produce no email; the test email is an urgent one', () => {
  for (const kind of ['down', 'reminder', 'recovered', 'blind']) {
    assert.equal(emailContent({ kind, reason: 'r', since: 0, checks: ['signin'] }, { now: 36e5, watch: 'signin' }), null, kind);
  }
  assert.match(emailContent({ kind: 'test' }, { now: 0, watch: 'signin' }).subject, /^Plot Update: .*test/);
});

test('trimSlashes drops only trailing slashes', async () => {
  const { trimSlashes } = await import('../src/signin.js');
  assert.equal(trimSlashes('https://x.co///'), 'https://x.co');
  assert.equal(trimSlashes('https://x.co/a'), 'https://x.co/a');
  assert.equal(trimSlashes(''), '');
  assert.equal(trimSlashes('/'.repeat(100000)), '');
});


// ---- production: a stored session renewed each run (no captcha) ----

const memoryKv = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    m,
    get: async (k, type) => (m.has(k) ? (type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v) => { m.set(k, v); },
  };
};
const prodEnv = (kv) => ({
  SIGNIN_PROD_SUPABASE_URL: 'https://prod.example/',
  SIGNIN_PROD_PUBLISHABLE_KEY: 'prod-pk',
  SIGNIN_PROD_EMAIL: 'watch@example.invalid',
  STATE: kv,
});
const runProd = (sb, kv) => productionReadWrite(prodEnv(kv), { http: sb.http, trending: async () => TRENDING });

test('production: renews the stored session, saves the new token first, and does not sign out', async () => {
  const kv = memoryKv({ [PROD_SESSION_KEY]: 'seed' });
  const sb = fakeSupabase();
  const r = await runProd(sb, kv);
  assert.equal(r.ok, true, r.reason);
  assert.equal(sb.calls[0].url.searchParams.get('grant_type'), 'refresh_token');
  assert.deepEqual(sb.calls[0].body, { refresh_token: 'seed' });
  assert.equal(kv.m.get(PROD_SESSION_KEY), 'next-1', 'rotated token stored');
  assert.ok(!sb.calls.some((c) => c.key === 'POST /auth/v1/logout'), 'signing out would revoke the stored token');
  assert.equal(sb.calls.find((c) => c.key === 'POST /rest/v1/history').init.headers.apikey, 'prod-pk');
});

test('production: no stored session, or a spent one, means the watcher lost its key (blocked)', async () => {
  const none = await runProd(fakeSupabase(), memoryKv());
  assert.equal(none.blocked, true);
  assert.match(none.reason, /signin-watch-seed/);
  const spent = await runProd(
    fakeSupabase({ faults: { 'POST /auth/v1/token': () => json(400, { error_code: 'refresh_token_already_used', msg: 'Invalid Refresh Token: Already Used' }) } }),
    memoryKv({ [PROD_SESSION_KEY]: 'old' }),
  );
  assert.equal(spent.blocked, true);
  assert.match(spent.reason, /refresh_token_already_used/);
});

test('production: auth itself failing is an outage (broken), and the old token is kept', async () => {
  const kv = memoryKv({ [PROD_SESSION_KEY]: 'keep-me' });
  const r = await runProd(fakeSupabase({ faults: { 'POST /auth/v1/token': () => json(503, { msg: 'upstream timeout' }) } }), kv);
  assert.equal(r.ok, false);
  assert.ok(!r.blocked);
  assert.match(r.reason, /^session refresh failed: HTTP 503/);
  assert.equal(kv.m.get(PROD_SESSION_KEY), 'keep-me');
});

test('never writes as anyone but the watcher account', async () => {
  const someoneElse = () => json(200, { access_token: 'jwt', refresh_token: 'r2', user: { id: 'real-person', email: 'person@example.com' } });
  const sb = fakeSupabase({ faults: { 'POST /auth/v1/token': someoneElse } });
  const r = await runProd(sb, memoryKv({ [PROD_SESSION_KEY]: 'seed' }));
  assert.equal(r.blocked, true);
  assert.match(r.reason, /unexpected account/);
  assert.ok(!sb.calls.some((c) => c.key.includes('/rest/v1/')), 'no read or write was made');
  const staging = fakeSupabase({ faults: { 'POST /auth/v1/token': someoneElse } });
  assert.equal((await runOnce(staging)).blocked, true);
  assert.ok(!staging.calls.some((c) => c.key.includes('/rest/v1/')));
});

test('signinProdChecksFor: off without a URL, "not configured" without the key', async () => {
  assert.deepEqual(signinProdChecksFor({}), []);
  const [half] = signinProdChecksFor({ SIGNIN_PROD_SUPABASE_URL: 'https://x' });
  assert.match((await half.read()).reason, /SIGNIN_PROD_PUBLISHABLE_KEY, SIGNIN_PROD_EMAIL unset/);
});

test('Staging and production keep separate state and say which one failed', async () => {
  const h = harness();
  try {
    const kv = memoryKv({ [PROD_SESSION_KEY]: 'seed' });
    const base = {
      ...env, ...prodEnv(kv), RESEND_API_KEY: 'k', ALERT_EMAIL: 'a@example.invalid', ALERT_FROM: 'Plot <x@example.invalid>', ATTEMPTS: '1', WAIT_SECONDS: '0',
    };
    // Production's write breaks; Staging's does not.
    const http = async (url, init) => {
      if (String(url).startsWith('https://prod.example/rest/v1/history?on_conflict')) return json(400, { code: '42P10', message: 'no matching constraint' });
      return fakeSupabase().http(url, init);
    };
    const r = await run(base, 'signin', { http, trending: async () => TRENDING, wait: async () => {} });
    assert.equal(r.verdict.state, 'healthy', 'Staging');
    assert.equal(r.production.verdict.state, 'broken');
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].subject, 'Plot Update: signing in or saving is failing for people using Plot');
    assert.match(h.sent[0].html, /People using Plot are likely hitting/);
    assert.match(h.sent[0].html, /42P10/);
    assert.ok(kv.m.has('signin-prod-state'));
  } finally {
    h.restore();
  }
});

test('production signed-in emails: urgent when it starts and clears, escaped, no em dash; nothing in between', () => {
  const opts = { now: 36e5, watch: 'signin' };
  for (const kind of ['down', 'recovered']) {
    const { subject, html, text } = emailContent({ kind, reason: '<b>x</b>', since: 0, checks: ['signin-prod'] }, opts);
    assert.ok(subject.startsWith('Plot Update: '), kind);
    assert.ok(!/[\u2013\u2014]/.test(subject + html + text), `${kind} contains a dash`);
    assert.doesNotMatch(html, /<b>x/);
  }
  for (const kind of ['reminder', 'blind']) {
    assert.equal(emailContent({ kind, reason: 'r', since: 0, checks: ['signin-prod'] }, opts), null, kind);
  }
});
