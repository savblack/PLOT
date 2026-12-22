import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checksFor, classify, emailContent, restPublishableKey, tmdbProbeUrl, verdictFor } from '../src/index.js';

const noWait = async () => {};
const opts = { attempts: 2, waitMs: 0 };
const check = (name, ...reads) => {
  const q = [...reads];
  return { name, label: name, read: async () => q.shift() ?? reads.at(-1) };
};
const ok = { ok: true, reason: 'fine' };
const bad = { ok: false, reason: 'HTTP 500' };
const refused = { ok: false, blocked: true, reason: 'Cloudflare refused (HTTP 403)' };

test('tmdbProbeUrl: a fresh search every 5 minutes, never repeated within the 15-minute cache', () => {
  const T = Date.parse('2026-11-12T00:00:00Z');
  const url = tmdbProbeUrl('https://proxy.example/', T);
  assert.match(url, /^https:\/\/proxy\.example\/\?path=search\/multi&query=[a-z]+$/);
  // Same five-minute slot (the two reads 30 seconds apart in one run): same URL.
  assert.equal(tmdbProbeUrl('https://proxy.example', T + 30_000), url);
  // Twelve slots in an hour, all different, so no word comes back inside the
  // proxy's 15-minute search cache; the hour after repeats the cycle.
  const slots = Array.from({ length: 12 }, (_, i) => tmdbProbeUrl('https://proxy.example', T + i * 5 * 60_000));
  assert.equal(new Set(slots).size, 12);
  assert.equal(tmdbProbeUrl('https://proxy.example', T + 60 * 60_000), url);
});

test('classify: app shell, search results, functions boolean', () => {
  assert.equal(classify.app(200, '<html><div id="root"></div>').ok, true);
  assert.equal(classify.app(200, '<html>maintenance</html>').ok, false);
  assert.equal(classify.app(502, '').reason, 'HTTP 502');
  assert.equal(classify.tmdb(200, { results: [{ id: 1 }] }).ok, true);
  assert.equal(classify.tmdb(200, { results: [] }).ok, false);
  assert.match(classify.tmdb(403, { error: 'Origin not allowed' }).reason, /Origin not allowed/);
  assert.equal(classify.functions(200, { checkoutAvailable: false }).ok, true);
  assert.equal(classify.functions(200, {}).ok, false);
  assert.equal(classify.functions(401, null).reason, 'HTTP 401');
});

test('checksFor builds only the checks whose URL is set', () => {
  assert.deepEqual(checksFor({}).map((c) => c.name), []);
  assert.deepEqual(
    checksFor({ APP_URL: 'a', TMDB_PROXY_URL: 't', SUPABASE_URL: 's' }).map((c) => c.name),
    ['app', 'tmdb', 'functions'],
  );
});

test('classify.rest: only a 200 JSON array means the database answered', () => {
  assert.equal(classify.rest(200, []).ok, true);
  assert.equal(classify.rest(200, [{ tmdb_id: 1 }]).ok, true);
  for (const status of [521, 522, 525, 503, 504]) {
    const r = classify.rest(status, null);
    assert.equal(r.ok, false);
    assert.match(r.reason, new RegExp(`HTTP ${status}`));
  }
  assert.equal(classify.rest(200, { message: 'x' }).ok, false);
});

test('restPublishableKey: its own key, else the production signed-in key for the same project only', () => {
  const url = 'https://prod.supabase.co';
  assert.equal(restPublishableKey({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: 'own' }), 'own');
  assert.equal(restPublishableKey({ SUPABASE_URL: url, SIGNIN_PROD_SUPABASE_URL: `${url}/`, SIGNIN_PROD_PUBLISHABLE_KEY: 'p' }), 'p');
  assert.equal(restPublishableKey({ SUPABASE_URL: url, SIGNIN_PROD_SUPABASE_URL: 'https://other.supabase.co', SIGNIN_PROD_PUBLISHABLE_KEY: 'p' }), null);
  assert.equal(restPublishableKey({ SUPABASE_URL: url }), null);
});

test('checksFor adds the database check only when a publishable key is available', () => {
  assert.deepEqual(
    checksFor({ SUPABASE_URL: 's', SUPABASE_PUBLISHABLE_KEY: 'k' }).map((c) => c.name),
    ['functions', 'rest'],
  );
});

/** Run the real rest check against a stubbed fetch. */
async function restRead(respond) {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url, init }); return respond(); };
  try {
    const c = checksFor({ SUPABASE_URL: 'https://prod.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk' }).find((x) => x.name === 'rest');
    return { result: await c.read(), seen };
  } finally {
    globalThis.fetch = original;
  }
}

test('rest check: reads one public row with the publishable key, a 522 is broken, a timeout is broken', async () => {
  const up = await restRead(() => new Response('[]', { status: 200 }));
  assert.equal(up.result.ok, true);
  assert.equal(up.seen[0].url, 'https://prod.supabase.co/rest/v1/episode_airings?select=tmdb_id&limit=1');
  assert.equal(up.seen[0].init.headers.apikey, 'pk');
  const down = await restRead(() => new Response('error code: 522', { status: 522 }));
  assert.equal(down.result.ok, false);
  assert.match(down.result.reason, /HTTP 522/);
  const hung = await restRead(() => { throw new DOMException('The operation timed out.', 'TimeoutError'); });
  assert.equal(hung.result.ok, false);
  assert.match(hung.result.reason, /request failed/);
});

test('verdict: database 522 twice is an outage, 522 then 200 is not', async () => {
  const down = { ok: false, reason: 'database did not answer (HTTP 522)' };
  const up = { ok: true, reason: 'database answered' };
  assert.equal((await verdictFor([check('rest', down, down)], opts, noWait)).state, 'broken');
  assert.equal((await verdictFor([check('rest', down, up)], opts, noWait)).state, 'healthy');
});

test('the down email says the database is out when the rest check failed', () => {
  const now = Date.now();
  const all = ['app', 'tmdb', 'functions', 'rest'];
  const db = emailContent({ kind: 'down', reason: 'database (REST): HTTP 522', checks: all, failed: ['rest'], since: now }, { now });
  assert.equal(db.subject, 'Plot Update: the database is down');
  assert.match(db.html, /live database has stopped answering/);
  assert.match(db.html, /restarts the database by itself/);
  assert.match(db.html, /HTTP 522/);
  const other = emailContent({ kind: 'down', reason: 'x', checks: all, failed: ['app'], since: now }, { now });
  assert.equal(other.subject, 'Plot Update: the web app is down');
  assert.doesNotMatch(other.html, /database/);
  const both = emailContent({ kind: 'down', reason: 'x', checks: all, failed: ['app', 'functions'], since: now }, { now });
  assert.equal(both.subject, 'Plot Update: several parts of Plot are down');
  assert.match(both.html, /starting a Premium payment/);
});

test('verdict: all healthy is healthy', async () => {
  const v = await verdictFor([check('app', ok), check('tmdb', ok)], opts, noWait);
  assert.equal(v.state, 'healthy');
});

test('verdict: a single failed read that then succeeds is not an outage', async () => {
  const v = await verdictFor([check('app', bad, ok)], opts, noWait);
  assert.equal(v.state, 'healthy');
});

test('verdict: any check broken on every read makes the whole verdict broken, naming it', async () => {
  const v = await verdictFor([check('app', ok), check('tmdb', bad, bad)], opts, noWait);
  assert.equal(v.state, 'broken');
  assert.match(v.reason, /^tmdb: HTTP 500$/);
});

test('verdict: refusals alone are blocked, but a real failure elsewhere still wins', async () => {
  assert.equal((await verdictFor([check('app', refused)], opts, noWait)).state, 'blocked');
  assert.equal((await verdictFor([check('app', refused), check('tmdb', bad)], opts, noWait)).state, 'broken');
});

test('down, recovered and test are urgent emails; reminders and a blind watcher send nothing', () => {
  for (const kind of ['down', 'recovered', 'test']) {
    const { subject, html, text } = emailContent({ kind, reason: 'r', since: 0 }, { now: 36e5 });
    assert.ok(subject.startsWith('Plot Update: '), kind);
    assert.ok(!/[\u2013\u2014]/.test(subject + html + text), `${kind} contains a dash`);
    assert.match(html, /What happened:.*Are people using Plot affected:.*What was done automatically:.*What you need to do:/s, kind);
  }
  for (const kind of ['reminder', 'blind']) assert.equal(emailContent({ kind, reason: 'r', since: 0 }, { now: 36e5 }), null, kind);
  assert.match(emailContent({ kind: 'down', reason: '<b>x</b>' }, { now: 0 }).html, /&lt;b&gt;x/);
  assert.equal(emailContent({ kind: 'recovered', reason: 'r', since: 0 }, { now: 36e5 }).subject, 'Plot Update: Plot is working again');
});
