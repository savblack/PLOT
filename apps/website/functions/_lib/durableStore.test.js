import { test } from 'node:test';
import assert from 'node:assert/strict';
import { durableFrom, pullThrough, readDurable, readDurableValue, refreshDurable, writeDurable } from './durableStore.js';
import { readThrough, tierKey, durableKey } from './sharedCache.js';
import { sitemapPage, sitemapDurableKey, SITEMAP_CACHE_VERSION } from './sitemap.js';
import { marketingFeedPage } from './whats-on.js';
import { ADULT_RULES_VERSION } from './titleRenderer.generated.js';

const SITEMAP_CC = 'public, s-maxage=86400, stale-while-revalidate=604800';
const FEED_CC = 'public, s-maxage=3600, stale-while-revalidate=86400';
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const XML = '<?xml version="1.0"?><urlset><url><loc>https://theplot.tv/movie/x-1</loc></url></urlset>';

/** An in-memory stand-in for an R2 bucket binding. */
function fakeBucket() {
  const objects = new Map();
  return {
    objects,
    puts: 0,
    async get(key) {
      const o = objects.get(key);
      return o ? { customMetadata: o.customMetadata, text: async () => o.body } : null;
    },
    async put(key, body, options) { this.puts++; objects.set(key, { body, customMetadata: options.customMetadata }); },
  };
}

/** Move every stored copy `ms` into the past. */
function age(bucket, ms) {
  for (const o of bucket.objects.values()) o.customMetadata.storedAt = String(Number(o.customMetadata.storedAt) - ms);
}

// No Cache API (a cold data centre every time), a counted fetch, and a bucket.
async function cold(run, upstream) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  delete globalThis.caches;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(new URL(url)); return upstream(calls.length); };
  const bucket = fakeBucket();
  const pending = [];
  try {
    await run({ bucket, calls, env: { SITE_CACHE: bucket }, waitUntil: (p) => pending.push(p), settle: () => Promise.all(pending) });
  } finally {
    globalThis.fetch = realFetch;
    if (realCaches !== undefined) globalThis.caches = realCaches;
  }
}

test('durableFrom: the binding when it looks like a bucket, else null', () => {
  assert.equal(durableFrom(undefined), null);
  assert.equal(durableFrom({}), null);
  assert.equal(durableFrom({ SITE_CACHE: {} }), null);
  const bucket = fakeBucket();
  assert.equal(durableFrom({ SITE_CACHE: bucket }), bucket);
});

test('writeDurable keeps only shareable answers, with the headers a page needs', async () => {
  const bucket = fakeBucket();
  await writeDurable(bucket, 'no', new Response('x', { status: 200, headers: { 'cache-control': 'no-store' } }));
  await writeDurable(bucket, 'err', new Response('x', { status: 503, headers: { 'cache-control': SITEMAP_CC } }));
  assert.equal(bucket.puts, 0);
  await writeDurable(bucket, 'ok', new Response('page', { status: 200, headers: { 'cache-control': SITEMAP_CC, 'x-robots-tag': 'noindex, follow', 'content-type': 'text/html', 'set-cookie': 'a=b' } }));
  const stored = await readDurable(bucket, 'ok');
  assert.equal(stored.body, 'page');
  assert.equal(stored.headers.get('x-robots-tag'), 'noindex, follow');
  assert.equal(stored.headers.get('set-cookie'), null, 'nothing beyond the page headers is kept');
});

test('readDurable and writeDurable never throw on an R2 fault', async () => {
  const broken = { async get() { throw new Error('r2 down'); }, async put() { throw new Error('r2 down'); } };
  assert.equal(await readDurable(broken, 'k'), null);
  await writeDurable(broken, 'k', new Response('x', { status: 200, headers: { 'cache-control': SITEMAP_CC } }));
});

test('pullThrough: a fresh copy is served without rendering, for only the time it has left', async () => {
  const bucket = fakeBucket();
  await writeDurable(bucket, 'k', new Response('old', { status: 200, headers: { 'cache-control': SITEMAP_CC } }));
  age(bucket, 20 * HOUR);
  let renders = 0;
  const res = await pullThrough({ bucket, key: 'k', kind: 't', render: async () => { renders++; return new Response('new'); }, maxStaleSeconds: 7 * 86400 });
  assert.equal(renders, 0);
  assert.equal(await res.text(), 'old');
  assert.equal(res.headers.get('x-plot-durable'), 'hit');
  const left = Number(res.headers.get('cache-control').match(/s-maxage=(\d+)/)[1]);
  assert.ok(left > 3.9 * 3600 && left <= 4 * 3600, `about 4 hours left, got ${left}`);
});

test('pullThrough: a throwing render with no copy throws as before', async () => {
  await assert.rejects(pullThrough({ bucket: fakeBucket(), key: 'k', kind: 't', render: async () => { throw new Error('down'); }, maxStaleSeconds: 60 }), /down/);
});

test('titles sitemap: the R2 key carries the sitemap and adult-rules versions', () => {
  assert.equal(sitemapDurableKey('/sitemap-titles.xml'), `sitemap/sitemap-titles.xml/v${SITEMAP_CACHE_VERSION}/a${ADULT_RULES_VERSION}`);
});

test('sitemap: R2 miss asks Supabase once and stores it; the next cold data centre reads R2', async () => {
  await cold(async ({ bucket, calls, env, waitUntil, settle }) => {
    const first = await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/title-page?sitemap=1', waitUntil, env);
    await settle();
    assert.equal(await first.text(), XML);
    assert.equal(calls.length, 1);
    assert.equal(bucket.puts, 1);
    const second = await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/title-page?sitemap=1', waitUntil, env);
    assert.equal(await second.text(), XML);
    assert.equal(second.headers.get('content-type'), 'application/xml; charset=utf-8');
    assert.equal(calls.length, 1, 'Supabase was not asked again');
  }, () => new Response(XML, { status: 200, headers: { 'cache-control': SITEMAP_CC } }));
});

test('sitemap: Supabase down serves the R2 copy up to a week old, then the empty urlset as before', async () => {
  let down = false;
  await cold(async ({ bucket, env, waitUntil, settle }) => {
    await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/s', waitUntil, env);
    await settle();
    age(bucket, 3 * DAY);
    down = true;
    const stale = await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/s', waitUntil, env);
    assert.equal(await stale.text(), XML);
    assert.equal(stale.headers.get('x-plot-durable'), 'stale-error');
    assert.equal(stale.headers.get('cache-control'), 'public, max-age=60');
    age(bucket, 5 * DAY);
    const gone = await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/s', waitUntil, env);
    assert.match(await gone.text(), /<urlset[^>]*><\/urlset>/);
    assert.equal(gone.headers.get('cache-control'), 'no-store');
  }, () => (down ? Promise.reject(new Error('522')) : new Response(XML, { status: 200, headers: { 'cache-control': SITEMAP_CC } })));
});

test('sitemap: without the binding nothing touches R2', async () => {
  await cold(async ({ bucket, calls, waitUntil, settle }) => {
    await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/s', waitUntil, {});
    await settle();
    await sitemapPage(new Request('https://theplot.tv/sitemap-titles.xml'), 'https://fn.test/s', waitUntil, undefined);
    assert.equal(calls.length, 2);
    assert.equal(bucket.puts, 0);
  }, () => new Response(XML, { status: 200, headers: { 'cache-control': SITEMAP_CC } }));
});

const FEED = () => new Response('<!doctype html>feed', { status: 200, headers: { 'cache-control': FEED_CC } });

test('What\'s On: stored in R2 per page; a search never is', async () => {
  await cold(async ({ bucket, calls, env, waitUntil, settle }) => {
    await marketingFeedPage(new Request('https://theplot.tv/whats-on?page=2&utm_source=x'), null, waitUntil, env);
    await settle();
    assert.deepEqual([...bucket.objects.keys()], ['whats-on/whats-on?page=2&type=&v=3']);
    await marketingFeedPage(new Request('https://theplot.tv/whats-on?page=2'), null, waitUntil, env);
    assert.equal(calls.length, 1, 'the second cold read came from R2');
    const search = await marketingFeedPage(new Request('https://theplot.tv/whats-on?q=dune'), null, waitUntil, env);
    await settle();
    assert.equal(search.headers.get('cache-control'), 'no-store');
    assert.equal(bucket.objects.size, 1, 'the search was not stored');
  }, () => FEED());
});

test('What\'s On: a 503 or an unreachable function serves the R2 copy with the page headers', async () => {
  let mode = 'up';
  await cold(async ({ bucket, env, waitUntil, settle }) => {
    await marketingFeedPage(new Request('https://theplot.tv/whats-on/some-article'), 'some-article', waitUntil, env);
    await settle();
    age(bucket, 2 * DAY);
    mode = '503';
    const a = await marketingFeedPage(new Request('https://theplot.tv/whats-on/some-article'), 'some-article', waitUntil, env);
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('x-plot-durable'), 'stale-error');
    assert.equal(a.headers.get('x-frame-options'), 'DENY');
    mode = 'throw';
    const b = await marketingFeedPage(new Request('https://theplot.tv/whats-on/some-article'), 'some-article', waitUntil, env);
    assert.equal(await b.text(), '<!doctype html>feed');
  }, () => (mode === 'up' ? FEED() : mode === '503'
    ? new Response('down', { status: 503, headers: { 'cache-control': 'no-store' } })
    : Promise.reject(new Error('unreachable'))));
});

test('What\'s On: unreachable with no R2 copy is the 502 fallback as before', async () => {
  await cold(async ({ env, waitUntil }) => {
    const res = await marketingFeedPage(new Request('https://theplot.tv/whats-on'), null, waitUntil, env);
    assert.equal(res.status, 502);
  }, () => Promise.reject(new Error('unreachable')));
});

// Title content tier in R2 (sharedCache.readThrough's `durable` layer).

const CKEY = tierKey('content', 'movie:603:18,28', 13);
const contentRead = (bucket, load, cache) => readThrough({
  cache, key: CKEY, tier: 'content', durable: bucket,
  fresh: (v) => (v?.partial ? 3600 : 7 * 86400), stale: (v) => (v?.partial ? 3600 : 2 * 86400), load,
});

function ageValues(bucket, ms) {
  for (const o of bucket.objects.values()) {
    const entry = JSON.parse(o.body);
    entry.storedAt -= ms;
    o.body = JSON.stringify(entry);
  }
}
// The fake bucket's put keeps options.customMetadata; values carry no metadata.
const valueBucket = () => {
  const b = fakeBucket();
  b.put = async function (key, body) { this.puts++; this.objects.set(key, { body, customMetadata: {} }); };
  return b;
};

test('content tier: a load is written to R2; the next cold data centre reads R2 without loading', async () => {
  const bucket = valueBucket();
  let loads = 0;
  const first = await contentRead(bucket, async () => { loads++; return { articles: [{ slug: 'a' }], similar: [] }; });
  assert.equal(first.state, 'miss');
  const stored = await readDurableValue(bucket, durableKey(CKEY));
  assert.equal(stored.fresh, 7 * 86400);
  const second = await contentRead(bucket, async () => { loads++; return {}; });
  assert.equal(second.state, 'durable');
  assert.deepEqual(second.value.articles, [{ slug: 'a' }]);
  assert.equal(loads, 1);
});

test('content tier: a partial answer keeps its one-hour windows in R2 too', async () => {
  const bucket = valueBucket();
  await contentRead(bucket, async () => ({ articles: [], similar: [], partial: true }));
  const stored = await readDurableValue(bucket, durableKey(CKEY));
  assert.equal(stored.fresh, 3600);
  ageValues(bucket, 2 * HOUR);
  let loads = 0;
  await contentRead(bucket, async () => { loads++; return { articles: [], similar: [] }; });
  assert.equal(loads, 1, 'past its hour, it is read again');
});

test('content tier: a failed load stores nothing, and falls back to R2 only inside its windows', async () => {
  const empty = valueBucket();
  assert.equal(await contentRead(empty, async () => { throw new Error('db down'); }), null);
  assert.equal(empty.puts, 0, 'a failure is never stored');

  const bucket = valueBucket();
  await contentRead(bucket, async () => ({ articles: [{ slug: 'kept' }], similar: [] }));
  ageValues(bucket, 8 * DAY);
  const stale = await contentRead(bucket, async () => { throw new Error('db down'); });
  assert.equal(stale.state, 'stale');
  assert.equal(stale.value.articles[0].slug, 'kept');
  ageValues(bucket, 2 * DAY);
  assert.equal(await contentRead(bucket, async () => { throw new Error('db down'); }), null);
});

test('content tier: without a bucket readThrough is unchanged', async () => {
  const hit = await contentRead(null, async () => ({ articles: [], similar: [] }));
  assert.equal(hit.state, 'miss');
});

test('refreshDurable writes a missing or week-old copy, and skips on a HEAD fault or a bucket without head', async () => {
  const page = () => new Response('<p>page</p>', { status: 200, headers: { 'cache-control': SITEMAP_CC } });
  const bucket = fakeBucket();
  bucket.head = async (key) => { const o = bucket.objects.get(key); return o ? { customMetadata: o.customMetadata } : null; };
  const response = page();
  await refreshDurable(bucket, 'k', response, 7 * 24 * 3600);
  // The caller's body is still readable.
  assert.equal(await response.text(), '<p>page</p>');
  assert.equal(bucket.puts, 1);
  await refreshDurable(bucket, 'k', page(), 7 * 24 * 3600);
  assert.equal(bucket.puts, 1);
  age(bucket, 8 * DAY);
  await refreshDurable(bucket, 'k', page(), 7 * 24 * 3600);
  assert.equal(bucket.puts, 2);
  bucket.head = async () => { throw new Error('r2 down'); };
  await refreshDurable(bucket, 'other', page(), 7 * 24 * 3600);
  assert.equal(bucket.puts, 2);
  const headless = fakeBucket();
  await refreshDurable(headless, 'k', page(), 7 * 24 * 3600);
  assert.equal(headless.puts, 0);
});
