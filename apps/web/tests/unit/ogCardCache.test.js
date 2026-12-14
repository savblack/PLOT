import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onRequest, CARD_VERSION } from '../../../../functions/og.js';

test('a failed render is not cached and the next request recovers', async t => {
  const store = new Map();
  const keys = [];
  t.mock.method(globalThis, 'fetch', async url => {
    if (!String(url).includes('/functions/v1/og-card')) return new Response('static card');
    attempts += 1;
    return attempts === 1
      ? new Response('temporary failure', { status: 503, headers: { 'cache-control': 'no-store' } })
      : new Response('recovered card', { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, s-maxage=604800' } });
  });
  const oldCaches = globalThis.caches;
  globalThis.caches = { default: {
    async match(key) { keys.push(key.url); return store.get(key.url)?.clone(); },
    async put(key, response) { store.set(key.url, response); },
  } };
  t.after(() => { if (oldCaches === undefined) delete globalThis.caches; else globalThis.caches = oldCaches; });
  let attempts = 0;
  const pending = [];
  const request = new Request('https://app.theplot.tv/og?u=example&utm_source=ignored');
  const context = { request, waitUntil: p => pending.push(p) };
  const failed = await onRequest(context);
  await Promise.all(pending);
  assert.equal(failed.headers.get('x-plot-card'), 'fallback');
  assert.equal(failed.headers.get('cache-control'), 'no-store');
  assert.equal(store.size, 0);
  const recovered = await onRequest(context);
  await Promise.all(pending);
  assert.equal(await recovered.text(), 'recovered card');
  assert.equal(store.size, 1);
  const cached = await onRequest(context);
  assert.equal(cached.headers.get('x-plot-cache'), 'hit');
  assert.equal(attempts, 2);
  assert.equal(new URL(keys[0]).searchParams.get('v'), String(CARD_VERSION));
  assert.equal(new URL(keys[0]).searchParams.has('utm_source'), false);
});

// ── One spelling per card ───────────────────────────────────────────────────
// The query is the cache key and what reaches og-card. Variants that draw the
// same card must not each cost a render.

const { cardQuery } = await import('../../../../functions/og.js');
const query = (search) => cardQuery(new URL(`https://app.theplot.tv/og${search}`))?.toString() ?? null;

test('a title card has one key: integer id, movie or tv', () => {
  // The id is a made-up number: nothing here is looked up.
  for (const search of ['?type=movie&id=12', '?id=12', '?id=0012&type=film', '?type=MOVIE&id=12&utm_source=x', '?id=%2012%20&type=']) {
    assert.equal(query(search), 'type=movie&id=12', search);
  }
  for (const search of ['?type=tv&id=12', '?type=show&id=12', '?type=Series&id=012']) {
    assert.equal(query(search), 'type=tv&id=12', search);
  }
});

test('an id that is not a positive integer is not sent to the function at all', async t => {
  let upstream = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).includes('/functions/v1/og-card')) upstream += 1;
    return new Response('static card');
  });
  for (const search of ['?id=0', '?id=-4', '?id=1.5', '?id=1e3', '?id=abc', '?id=12x', '?id=9999999999999', '?list=not-a-uuid', '?post=1', '?u=has%20space', '?u=', '']) {
    assert.equal(query(search), null, search);
    const res = await onRequest({ request: new Request(`https://app.theplot.tv/og${search}`) });
    assert.equal(res.headers.get('x-plot-card'), 'fallback', search);
    assert.equal(res.headers.get('cache-control'), 'no-store', search);
  }
  assert.equal(upstream, 0);
});

test('one target per card, in the function\'s own order, spelled one way', () => {
  const uuid = '00000000-0000-4000-8000-000000000001';
  assert.equal(query(`?list=${uuid.toUpperCase()}&u=someone&id=12`), `list=${uuid}`);
  assert.equal(query(`?post=${uuid}&u=someone`), `post=${uuid}`);
  assert.equal(query('?u=@Example'), 'u=example');
  assert.equal(query('?u=example&type=tv'), 'u=example');
});

test('the caller secret is sent only when the project has one, and the static card comes from the routed host', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    seen.push({ url: String(url), headers: init?.headers || {} });
    return String(url).includes('/functions/v1/og-card')
      ? new Response('down', { status: 503 })
      : new Response('static card');
  });
  const request = new Request('https://app.theplot.tv/og?u=example', { headers: { host: 'evil.example' } });
  await onRequest({ request, env: { PLOT_PAGES_SHARED_SECRET: 'abc' } });
  await onRequest({ request, env: {} });
  await onRequest({ request });
  const toFunction = seen.filter(call => call.url.includes('/functions/v1/og-card'));
  assert.deepEqual(toFunction.map(call => call.headers['x-plot-pages-secret']), ['abc', undefined, undefined]);
  const others = seen.filter(call => !call.url.includes('/functions/v1/og-card'));
  assert.ok(others.length > 0);
  for (const call of others) {
    assert.equal(call.url, 'https://app.theplot.tv/og-image.png');
    assert.equal('x-plot-pages-secret' in call.headers, false);
  }
});
