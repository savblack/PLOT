import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titlePage, isCrawler, _resetAllowlistForTest } from './title.js';
import { _resetGuardsForTest } from './loadGuard.js';
import { renderTitlePage } from './titleRenderer.generated.js';
import { HIDDEN_PROVIDER_IDS } from '../../../../packages/core/availability.js';

// TMDB returned this ID and title through Plot's Worker on 2026-10-13.
const tmdbTitle = { id: 969681, title: 'Spider-Man: Brand New Day', release_date: '2026-07-29',
  'watch/providers': { results: { AU: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] } } } };
// Plot's Worker returned this ID and title on 2026-10-13.
const sitemapTitle = { id: 1204680, title: 'Coyote vs. Acme' };

const videoFixture = {
  id: 1421903,
  title: 'Werwulf',
  release_date: '2027-01-01',
  overview: 'A story in the dark.',
  'watch/providers': { results: {
    US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] },
    AU: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] },
  } },
};

test('an official YouTube trailer renders a lite player and VideoObject', async () => {
  const data = {
    ...videoFixture,
    videos: { results: [
      { site: 'YouTube', type: 'Trailer', official: false, key: 'aaaaaaaaaaa' },
      { site: 'YouTube', type: 'Trailer', official: true, key: 'bbbbbbbbbbb', published_at: '2026-11-17T00:00:00Z' },
    ] },
  };
  const response = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /class="trailer-play"[^>]*data-video-key="bbbbbbbbbbb"/);
  assert.match(html, /youtube-nocookie\.com\/embed\/bbbbbbbbbbb/);
  assert.doesNotMatch(html, /<iframe[^>]+youtube-nocookie/);
  assert.match(html, /"@type":"VideoObject"/);
  assert.match(html, /data-cta="title_save_sticky"/);
  assert.match(html, /data-cta="title_save_lead"/);
  assert.match(html, /data-cta="title_save"/);
  assert.match(html, /Save to your Plot/);
  assert.match(html, /Save to your watchlist\./);
});

test('a title without an official trailer has no player or VideoObject', async () => {
  const data = { ...videoFixture, videos: { results: [{ site: 'YouTube', type: 'Trailer', official: false, key: 'aaaaaaaaaaa' }] } };
  const html = await renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '').text();
  assert.doesNotMatch(html, /trailer-play|VideoObject|youtube-nocookie/);
});

function jsonLdFrom(html) {
  const match = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  assert.ok(match, 'expected a JSON-LD script block');
  return JSON.parse(match[1]);
}

test('TMDB scores stay in the facts and out of review structured data', async () => {
  const data = { ...videoFixture, vote_average: 8.437, vote_count: 40811 };
  const html = await renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '').text();
  assert.match(html, /<span class="k">TMDB rating<\/span><span class="v">8\.4 \/ 10<\/span>/);
  const jsonLd = jsonLdFrom(html);
  assert.equal(jsonLd['@type'], 'Movie');
  assert.equal(jsonLd.name, 'Werwulf');
  assert.equal(jsonLd.url, 'https://theplot.tv/movie/werwulf-1421903');
  assert.equal(jsonLd.aggregateRating, undefined);
  assert.equal(jsonLd.review, undefined);
  assert.doesNotMatch(html, /aggregateRating|AggregateRating|ratingValue|ratingCount/);
});

test('a TV page also omits TMDB review structured data', async () => {
  const data = {
    id: 90228,
    name: 'Dune: Prophecy',
    first_air_date: '2024-11-17',
    overview: 'A story in the dark.',
    vote_average: 7.2,
    vote_count: 690,
    'watch/providers': { results: {
      US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] },
      AU: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] },
    } },
  };
  const html = await renderTitlePage(data, 'tv', 90228, 'dune-prophecy-90228', 'US', '').text();
  assert.match(html, /<span class="k">TMDB rating<\/span><span class="v">7\.2 \/ 10<\/span>/);
  const jsonLd = jsonLdFrom(html);
  assert.equal(jsonLd['@type'], 'TVSeries');
  assert.equal(jsonLd.name, 'Dune: Prophecy');
  assert.equal(jsonLd.aggregateRating, undefined);
  assert.equal(jsonLd.review, undefined);
  assert.doesNotMatch(html, /aggregateRating|AggregateRating|ratingValue|ratingCount/);
});


// ── Keep-list indexability ───────────────────────────────────────────────
// AU streaming no longer drives indexability: only the keep-list allowlist
// does. These tests replace the old AU-streaming suite.

test('a non-member renders noindex,follow and X-Robots-Tag', async () => {
  const response = renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', false);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex,follow');
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
});

test('a keep-list member renders indexable (no noindex)', async () => {
  const response = renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), null);
  assert.doesNotMatch(html, /<meta name="robots" content="noindex/);
});

test('kept pages render Plot articles, kept similar titles, and sourced US release dates', async () => {
  const data = { ...videoFixture, genres: [{ id: 18, name: 'Drama' }],
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [
      { type: 3, release_date: '2027-01-01T00:00:00Z' },
      { type: 4, release_date: '2027-02-03T00:00:00Z' },
    ] }] } };
  const content = { articles: [{ slug: 'werwulf-story', title: 'Inside Werwulf' }],
    similar: [{ media_type: 'movie', tmdb_id: 969681, title: 'Spider-Man: Brand New Day', poster_path: null }] };
  const kept = await renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', true, content).text();
  assert.match(kept, /Related stories from Plot/);
  assert.match(kept, /whats-on\/werwulf-story/);
  assert.match(kept, /Similar titles on Plot/);
  assert.match(kept, /movie\/spider-man-brand-new-day-969681/);
  assert.match(kept, /<time datetime="2027-01-01">Jan 1, 2027<\/time>/);
  assert.match(kept, /<time datetime="2027-02-03">Feb 3, 2027<\/time>/);
  assert.doesNotMatch(kept, /Streaming date|aggregateRating|AggregateRating|ratingValue|review/);
  const thin = await renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', false, content).text();
  assert.doesNotMatch(thin, /Related stories from Plot|Similar titles on Plot|US release timeline/);
});

test('a release timeline does not invent dates from availability or a primary release', async () => {
  const html = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true).text();
  assert.doesNotMatch(html, /US release timeline|<time datetime=/);
});

test('a failed Plot-content lookup still serves a kept page as 200', async () => {
  _resetAllowlistForTest();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    if (parsed.searchParams.get('index-allowlist') === '1') {
      return Response.json({ keys: ['movie:969681'] });
    }
    if (parsed.searchParams.get('plot-content') === '1') throw new Error('lookup unavailable');
    return new Response(JSON.stringify(tmdbTitle), { headers: { 'x-plot-backend': 'tmdb' } });
  };
  try {
    const response = await titlePage(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681'),
      'movie', 'spider-man-brand-new-day-969681');
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-plot-backend'), 'tmdb');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(cacheable(response.status, response.headers.get('cache-control')), false);
    assert.doesNotMatch(html, /Related stories from Plot|Similar titles on Plot/);
  } finally {
    globalThis.fetch = realFetch;
    _resetAllowlistForTest();
  }
});

test('AU streaming alone no longer makes a title indexable', async () => {
  // Even with AU flatrate providers, keepIndexed=false means noindex.
  const data = {
    ...videoFixture,
    'watch/providers': { results: {
      AU: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] },
      US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] },
    } },
  };
  const response = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', false);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex,follow');
  assert.match(await response.text(), /<meta name="robots" content="noindex,follow">/);
});

test('a title with no providers is noindexed unless on the keep-list', async () => {
  const data = { id: 1421903, title: 'Werwulf', release_date: '2027-01-01', overview: 'A story in the dark.' };
  const blocked = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', false);
  assert.equal(blocked.status, 200);
  assert.equal(blocked.headers.get('x-robots-tag'), 'noindex,follow');
  assert.match(await blocked.text(), /<meta name="robots" content="noindex,follow">/);

  const kept = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', true);
  assert.equal(kept.status, 200);
  assert.equal(kept.headers.get('x-robots-tag'), null);
  assert.doesNotMatch(await kept.text(), /<meta name="robots" content="noindex/);
});

test('US metadata and region control identify the canonical availability', async () => {
  const html = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true).text();
  assert.match(html, /<title>Werwulf \(2027\): where to watch in the US · Plot<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]*in the US/);
  assert.match(html, /<meta property="og:title" content="Werwulf \(2027\): where to watch in the US · Plot">/);
  assert.match(html, /<meta property="og:description" content="[^"]*in the US/);
  assert.match(html, /<meta name="twitter:title" content="Werwulf \(2027\): where to watch in the US · Plot">/);
  assert.match(html, /<meta name="twitter:description" content="[^"]*in the US/);
  assert.match(html, /Showing US availability/);
  assert.match(html, /<form class="region-menu" method="get"[^>]*>/);
  assert.match(html, /name="r" value="AU"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/theplot.tv\/movie\/werwulf-1421903">/);
});

test('chosen AU region renders AU content with the US canonical URL', async () => {
  const html = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'AU', '', true).text();
  assert.match(html, /Where to watch in Australia/);
  assert.match(html, /Showing Australia availability/);
  assert.match(html, /<link rel="canonical" href="https:\/\/theplot.tv\/movie\/werwulf-1421903">/);
});

test('a first title visit renders from direct TMDB without Supabase', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, options });
    // The allowlist holds other titles, not this one (title not on keep-list).
    if (parsed.searchParams.get('index-allowlist') === '1') {
      return new Response(JSON.stringify({ keys: ['tv:1'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(tmdbTitle), {
      status: 200,
      headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' },
    });
  };
  try {
    const request = Object.assign(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681?r=AU'), { cf: { country: 'US' } });
    const response = await titlePage(request, 'movie', 'spider-man-brand-new-day-969681');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-plot-backend'), 'tmdb');
    assert.match(await response.text(), /Where to watch in Australia/);
    // Two calls: one to the TMDB Worker, one to the keep-list allowlist.
    assert.equal(calls.length, 2);
    const tmdbCall = calls.find((c) => c.url.host === 'tmdb-proxy.sav-black.workers.dev');
    assert.ok(tmdbCall, 'expected a TMDB Worker call');
    assert.equal(tmdbCall.url.searchParams.get('path'), `movie/${tmdbTitle.id}`);
    assert.equal(tmdbCall.options.headers.Origin, 'https://theplot.tv');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a Worker fallback without direct TMDB still uses the existing title function', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(new URL(url));
    if (calls.length === 1) return new Response(JSON.stringify(tmdbTitle), { status: 200 });
    return new Response('<!doctype html>fallback title', { status: 200 });
  };
  try {
    const response = await titlePage(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681'), 'movie', 'spider-man-brand-new-day-969681');
    assert.equal(await response.text(), '<!doctype html>fallback title');
    assert.equal(response.headers.get('x-plot-backend'), 'supabase');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].pathname, '/functions/v1/title-page');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('sampled titles keep the Supabase sitemap index path', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(new URL(url));
    return new Response('<!doctype html>indexed title', { status: 200 });
  };
  try {
    const response = await titlePage(new Request(`https://theplot.tv/movie/coyote-vs-acme-${sitemapTitle.id}`), 'movie', `coyote-vs-acme-${sitemapTitle.id}`);
    assert.equal(await response.text(), '<!doctype html>indexed title');
    assert.equal(response.headers.get('x-plot-backend'), 'supabase');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].pathname, '/functions/v1/title-page');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Captures the region this proxy asks the Edge Function for. The function reads
// ?r= and defaults to US, so whatever lands here is what the reader sees.
const upstreamRegion = async (href, cf, headers = {}) => {
  const real = globalThis.fetch;
  let asked = null;
  globalThis.fetch = (url) => {
    asked = new URL(url).searchParams.get('r');
    return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
  };
  try {
    await titlePage(Object.assign(new Request(href, { headers }), { cf }), 'movie', 'cacheable-title');
  } finally {
    globalThis.fetch = real;
  }
  return asked;
};

test('AU geo without a chosen region defaults to US', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title', { country: 'AU' }), 'US');
});

// This is the bug the region control could not be built around: the proxy used
// to compose ?r= from request.cf alone and drop anything the visitor asked for,
// so every link to another region silently returned the same page.
test('a requested region wins over geo', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=GB', { country: 'AU' }), 'GB');
});

test('a requested region is normalised to upper case', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=gb', { country: 'AU' }), 'GB');
});

test('junk in ?r= falls back to US rather than through to TMDB', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=zzzz', { country: 'AU' }), 'US');
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=1', { country: 'AU' }), 'US');
});

test('no region or geo explicitly passes US to the function', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title', {}), 'US');
});

test('a requested region still works when geo is missing', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=NZ', {}), 'NZ');
});

test('known crawlers ignore geo and explicit region', async () => {
  for (const ua of ['Googlebot', 'Google-InspectionTool', 'bingbot']) {
    assert.equal(isCrawler(new Request('https://theplot.tv/', { headers: { 'user-agent': ua } })), true);
    assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=AU', { country: 'AU' }, { 'user-agent': ua }), 'US');
  }
});

// ── Caching ────────────────────────────────────────────────────────────────
// Cloudflare does not cache Pages Function responses by itself, so without this
// every bot hit was a Supabase invocation, a TMDB lookup and ~14 KB of egress.
// The page depends on the reader's region, so that is part of the key.

import { cacheable } from './title.js';

const SHAREABLE = 'public, s-maxage=86400, stale-while-revalidate=604800';

// A Map-backed stand-in for caches.default, keyed the way the real one is: by URL.
function fakeCache() {
  const store = new Map();
  return {
    store,
    async match(req) { const hit = store.get(req.url); return hit ? hit.clone() : undefined; },
    async put(req, res) { store.set(req.url, res); },
  };
}

// Runs titlePage against a fake upstream and cache. `upstream` is a function of
// the call count so a test can change what the Edge Function answers.
async function withCache(run, upstream = () => new Response('<!doctype html>page', { status: 200, headers: { 'cache-control': SHAREABLE } }), env) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const cache = fakeCache();
  const calls = [];
  globalThis.caches = { default: cache };
  globalThis.fetch = (url) => { calls.push(new URL(url)); return Promise.resolve(upstream(calls.length)); };
  const pending = [];
  const get = (href, cf = { country: 'AU' }, slug = 'cacheable-title', type = 'movie', method = 'GET', headers = {}) =>
    titlePage(Object.assign(new Request(href, { method, headers }), { cf }), type, slug, (p) => pending.push(p), env);
  try {
    await run({ get, cache, calls, settle: () => Promise.all(pending) });
  } finally {
    globalThis.fetch = realFetch;
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
}

// Crawler renders must not write title_page_index (15 Dec 2026 outage); people's do.
test('a crawler render asks the function not to record; a browser render does not', async () => {
  const fnCalls = (calls) => calls.filter((u) => u.pathname.endsWith('/title-page'));
  await withCache(async ({ get, calls }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'crawled-title', 'movie', 'GET', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    const fn = fnCalls(calls);
    assert.ok(fn.length > 0, 'the function rendered the page');
    for (const u of fn) assert.equal(u.searchParams.get('record'), '0');
  });
  await withCache(async ({ get, calls }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'visited-title', 'movie', 'GET', { 'user-agent': 'Mozilla/5.0 Safari/605' });
    const fn = fnCalls(calls);
    assert.ok(fn.length > 0, 'the function rendered the page');
    for (const u of fn) assert.equal(u.searchParams.get('record'), null);
  });
});

// Stale-on-error (15 Dec 2026 outage): a failed render serves the last good copy.
function ageEntries(cache, ms) {
  for (const [url, res] of cache.store) {
    const headers = new Headers(res.headers);
    headers.set('X-Plot-Stored-At', String(Number(headers.get('X-Plot-Stored-At')) - ms));
    cache.store.set(url, new Response(res.body, { status: res.status, headers }));
  }
}
const DAY = 24 * 3600 * 1000;
const PAGE = () => new Response('<!doctype html>good page', { status: 200, headers: { 'cache-control': SHAREABLE } });
const DOWN = () => new Response('error code: 522', { status: 522 });

test('a failed render serves the last good copy, even long expired', async () => {
  let failing = false;
  await withCache(async ({ get, cache, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    ageEntries(cache, 20 * DAY);
    failing = true;
    const res = await get('https://theplot.tv/movie/cacheable-title');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-plot-cache'), 'stale-error');
    assert.equal(await res.text(), '<!doctype html>good page');
    await settle();
    // The failure did not overwrite the good copy.
    assert.equal((await get('https://theplot.tv/movie/cacheable-title')).headers.get('x-plot-cache'), 'stale-error');
  }, () => (failing ? DOWN() : PAGE()));
});

test('a failed render with no copy, or one past 30 days, fails as before', async () => {
  let failing = true;
  await withCache(async ({ get }) => {
    const res = await get('https://theplot.tv/movie/cacheable-title');
    assert.ok(res.status >= 500);
    assert.notEqual(res.headers.get('x-plot-cache'), 'stale-error');
  }, () => DOWN());
  await withCache(async ({ get, cache, settle }) => {
    failing = false;
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    ageEntries(cache, 31 * DAY);
    failing = true;
    assert.ok((await get('https://theplot.tv/movie/cacheable-title')).status >= 500);
  }, () => (failing ? DOWN() : PAGE()));
});

test('a stale-error copy keeps its noindex and its region', async () => {
  let failing = false;
  const adult = () => new Response('<!doctype html>adult', { status: 200, headers: { 'cache-control': SHAREABLE, 'x-robots-tag': 'noindex, follow' } });
  await withCache(async ({ get, cache, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title?r=AU');
    await settle();
    ageEntries(cache, 10 * DAY);
    failing = true;
    const au = await get('https://theplot.tv/movie/cacheable-title?r=AU');
    assert.equal(au.headers.get('x-plot-cache'), 'stale-error');
    assert.equal(au.headers.get('x-robots-tag'), 'noindex, follow');
    // The US page was never stored, so it is not served the AU copy.
    assert.ok((await get('https://theplot.tv/movie/cacheable-title')).status >= 500);
  }, () => (failing ? DOWN() : adult()));
});

// The last good page in R2 (SITE_CACHE), for a data centre with no copy of its own.
function fakeBucket() {
  const objects = new Map();
  return {
    objects,
    puts: 0,
    heads: 0,
    async head(key) { this.heads++; const o = objects.get(key); return o ? { customMetadata: o.customMetadata } : null; },
    async get(key) { const o = objects.get(key); return o ? { customMetadata: o.customMetadata, text: async () => o.body } : null; },
    async put(key, body, options) { this.puts++; objects.set(key, { body, customMetadata: options.customMetadata }); },
  };
}
function ageObjects(bucket, ms) {
  for (const o of bucket.objects.values()) o.customMetadata.storedAt = String(Number(o.customMetadata.storedAt) - ms);
}

test('an indexable page goes into R2 at most once a week', async () => {
  const bucket = fakeBucket();
  await withCache(async ({ get, cache, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    assert.equal(bucket.puts, 1);
    const [key] = bucket.objects.keys();
    assert.match(key, /^title\/movie\/cacheable-title\?r=US&v=\d+&a=/);
    // Another data centre renders it the next day: no second write.
    cache.store.clear();
    ageObjects(bucket, DAY);
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    assert.equal(bucket.puts, 1);
    // A week on, the copy is refreshed.
    cache.store.clear();
    ageObjects(bucket, 7 * DAY);
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    assert.equal(bucket.puts, 2);
    // A HEAD request never writes.
    cache.store.clear();
    ageObjects(bucket, 8 * DAY);
    await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'HEAD');
    await settle();
    assert.equal(bucket.puts, 2);
  }, () => PAGE(), { SITE_CACHE: bucket });
});

test('noindex pages, errors and unshareable pages never go into R2', async () => {
  for (const upstream of [
    () => new Response('<!doctype html>adult', { status: 200, headers: { 'cache-control': SHAREABLE, 'x-robots-tag': 'noindex, follow' } }),
    () => DOWN(),
    () => new Response('<!doctype html>private', { status: 200, headers: { 'cache-control': 'no-store' } }),
  ]) {
    const bucket = fakeBucket();
    await withCache(async ({ get, settle }) => {
      await get('https://theplot.tv/movie/cacheable-title');
      await settle();
      assert.equal(bucket.puts, 0);
    }, upstream, { SITE_CACHE: bucket });
  }
});

test('a failed render in a data centre with no copy serves the R2 copy, up to 30 days old', async () => {
  const bucket = fakeBucket();
  let failing = false;
  await withCache(async ({ get, cache, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    cache.store.clear();
    ageObjects(bucket, 20 * DAY);
    failing = true;
    const res = await get('https://theplot.tv/movie/cacheable-title');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-plot-cache'), 'stale-error');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
    assert.equal(await res.text(), '<!doctype html>good page');
    await settle();
    // The failure stored nothing, in either layer.
    assert.equal(cache.store.size, 0);
    assert.equal(bucket.puts, 1);
    // Another region was never stored, so it is not served this copy.
    assert.ok((await get('https://theplot.tv/movie/cacheable-title?r=AU')).status >= 500);
    ageObjects(bucket, 11 * DAY);
    assert.ok((await get('https://theplot.tv/movie/cacheable-title')).status >= 500);
  }, () => (failing ? DOWN() : PAGE()), { SITE_CACHE: bucket });
});

// Load guards (16 Dec 2026 outage): a visitor limit on fresh renders, and a
// site-wide budget on database requests. Both answered by TITLE_GUARD.
const IP = { 'CF-Connecting-IP': '203.0.113.9' };
// A stand-in for the TITLE_GUARD service binding (also in loadGuard.test.js).
function fakeGuard({ visitor = () => true, budget = () => true, fail = false } = {}) {
  const calls = [];
  return {
    calls,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      calls.push(path);
      if (fail) throw new Error('guard down');
      if (path === '/visitor') return Response.json({ allowed: visitor(request.headers.get('x-plot-client-ip')) });
      const granted = budget();
      return Response.json({ granted, retryAfter: granted ? 0 : 30 });
    },
  };
}
const supabaseCalls = (calls) => calls.filter((u) => u.pathname.endsWith('/title-page')).length;

test('a limited visitor gets a stored copy or a 429, and never reaches the function', async () => {
  _resetGuardsForTest();
  let limited = false;
  const guard = fakeGuard({ visitor: () => !limited });
  await withCache(async ({ get, cache, calls, settle }) => {
    // Nothing stored yet: a 429 with Retry-After, and no function call.
    limited = true;
    const refused = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(refused.status, 429);
    assert.equal(refused.headers.get('retry-after'), '60');
    assert.equal(supabaseCalls(calls), 0);
    assert.equal(cache.store.size, 0);
    // Another visitor renders and stores the page.
    _resetGuardsForTest();
    limited = false;
    await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', { 'CF-Connecting-IP': '198.51.100.4' });
    await settle();
    const rendered = supabaseCalls(calls);
    assert.ok(rendered > 0);
    // A stored copy is served to anyone, limited or not, without asking the guard.
    limited = true;
    const asked = guard.calls.length;
    const hit = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(hit.status, 200);
    assert.equal(guard.calls.length, asked);
    // Once that copy has expired, the limited visitor gets it as a stale-error copy.
    ageEntries(cache, 20 * DAY);
    const old = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(old.status, 200);
    assert.equal(old.headers.get('x-plot-cache'), 'stale-error');
    assert.equal(supabaseCalls(calls), rendered);
  }, () => PAGE(), { TITLE_GUARD: guard });
  _resetGuardsForTest();
});

test('a closed database budget answers 503 with Retry-After, or the stored copy', async () => {
  _resetGuardsForTest();
  let open = true;
  const guard = fakeGuard({ budget: () => open });
  await withCache(async ({ get, cache, calls, settle }) => {
    open = false;
    const busy = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get('retry-after'), '60');
    assert.equal(supabaseCalls(calls), 0);
    _resetGuardsForTest();
    open = true;
    await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    await settle();
    ageEntries(cache, 20 * DAY);
    open = false;
    const old = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(old.status, 200);
    assert.equal(old.headers.get('x-plot-cache'), 'stale-error');
  }, () => PAGE(), { TITLE_GUARD: guard });
  _resetGuardsForTest();
});

test('a guard that is down never stops a page rendering', async () => {
  _resetGuardsForTest();
  await withCache(async ({ get, calls }) => {
    const res = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' }, 'cacheable-title', 'movie', 'GET', IP);
    assert.equal(res.status, 200);
    assert.ok(supabaseCalls(calls) > 0);
  }, () => PAGE(), { TITLE_GUARD: fakeGuard({ fail: 'throw' }) });
  _resetGuardsForTest();
});

test('cacheable: only pages and canonical redirects the function marked shareable', () => {
  assert.equal(cacheable(200, SHAREABLE), true);
  assert.equal(cacheable(301, 'public, s-maxage=86400'), true);
  // Errors and misses are never kept, however they are labelled.
  for (const status of [302, 404, 429, 500, 502, 503]) assert.equal(cacheable(status, SHAREABLE), false, String(status));
  // Nothing says it may be shared, or it says not to.
  assert.equal(cacheable(200, null), false);
  assert.equal(cacheable(200, 'no-store'), false);
  assert.equal(cacheable(200, 'public, max-age=300'), false);
  assert.equal(cacheable(200, 'public, s-maxage=0'), false);
});

test('a second request for the same title and region is served without calling the function', async () => {
  await withCache(async ({ get, calls, settle }) => {
    const first = await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    assert.equal(first.headers.get('x-plot-cache'), 'miss');
    const second = await get('https://theplot.tv/movie/cacheable-title');
    assert.equal(second.headers.get('x-plot-cache'), 'hit');
    assert.equal(await second.text(), '<!doctype html>page');
    assert.equal(second.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(calls.length, 1, 'the function was called once');
  });
});

// The reason the key carries the region: the page is region-specific, and the
// URL is the same for everyone.
test('explicit AU and default US never share a cache entry', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' });
    await settle();
    const au = await get('https://theplot.tv/movie/cacheable-title?r=AU', { country: 'AU' });
    assert.equal(au.headers.get('x-plot-cache'), 'miss');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].searchParams.get('r'), 'US');
    assert.equal(calls[1].searchParams.get('r'), 'AU');
    await settle();
    assert.equal((await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' })).headers.get('x-plot-cache'), 'hit');
    assert.equal((await get('https://theplot.tv/movie/cacheable-title?r=AU', { country: 'AU' })).headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 2);
  });
});

test('crawler requesting AU shares only the default US cache entry', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title?r=AU', { country: 'AU' });
    await settle();
    const crawler = await get('https://theplot.tv/movie/cacheable-title?r=AU', { country: 'AU' }, 'cacheable-title', 'movie', 'GET', { 'user-agent': 'Googlebot' });
    assert.equal(crawler.headers.get('x-plot-cache'), 'miss');
    assert.equal(calls[1].searchParams.get('r'), 'US');
    await settle();
    assert.equal((await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' })).headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 2);
  });
});

test('an explicit ?r= shares the entry of the same requested region', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title?r=GB', { country: 'GB' });
    await settle();
    const asked = await get('https://theplot.tv/movie/cacheable-title?r=gb', { country: 'AU' });
    assert.equal(asked.headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 1);
  });
});

test('tracking parameters and junk share one entry instead of each costing a call', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    for (const q of ['?utm_source=x', '?fbclid=abc&utm_medium=y', '?r=zzzz', '?']) {
      const res = await get(`https://theplot.tv/movie/cacheable-title${q}`);
      assert.equal(res.headers.get('x-plot-cache'), 'hit', q);
    }
    assert.equal(calls.length, 1);
  });
});

test('a movie and a show with the same slug are separate entries', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/same-slug', { country: 'AU' }, 'same-slug', 'movie');
    await settle();
    assert.equal((await get('https://theplot.tv/tv/same-slug', { country: 'AU' }, 'same-slug', 'tv')).headers.get('x-plot-cache'), 'miss');
    assert.equal(calls.length, 2);
  });
});

test('errors, misses and unmarked pages are not kept', async () => {
  for (const make of [
    () => new Response('nope', { status: 404, headers: { 'cache-control': SHAREABLE } }),
    () => new Response('down', { status: 503, headers: { 'cache-control': SHAREABLE } }),
    () => new Response('page', { status: 200, headers: { 'cache-control': 'no-store' } }),
    () => new Response('page', { status: 200, headers: { 'cache-control': 'public, max-age=300' } }),
  ]) {
    await withCache(async ({ get, cache, calls, settle }) => {
      await get('https://theplot.tv/movie/cacheable-title');
      await settle();
      assert.equal(cache.store.size, 0);
      await get('https://theplot.tv/movie/cacheable-title');
      // A 5xx is retried once per reader, so it reaches the function twice each time.
      const perReader = make().status >= 500 ? 2 : 1;
      assert.equal(calls.length, 2 * perReader, 'the next reader still reaches the function');
    }, make);
  }
});

test('an unsuccessful upstream page is never shareable downstream', async () => {
  await withCache(async ({ get }) => {
    const response = await get('https://theplot.tv/movie/cacheable-title');
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }, () => new Response('down', { status: 503, headers: { 'cache-control': SHAREABLE } }));
});

test('a fetch failure returns the fallback page and caches nothing', async () => {
  const real = globalThis.fetch;
  const realCaches = globalThis.caches;
  const cache = fakeCache();
  globalThis.caches = { default: cache };
  globalThis.fetch = () => Promise.reject(new Error('network'));
  try {
    const res = await titlePage(Object.assign(new Request('https://theplot.tv/movie/cacheable-title'), { cf: { country: 'AU' } }), 'movie', 'cacheable-title');
    assert.equal(res.status, 502);
    assert.equal(cache.store.size, 0);
  } finally {
    globalThis.fetch = real;
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
});

test('the canonical redirect is kept too, with its Location', async () => {
  const redirect = () => new Response(null, { status: 301, headers: { location: 'https://theplot.tv/movie/cacheable-title', 'cache-control': 'public, s-maxage=86400' } });
  await withCache(async ({ get, calls, settle }) => {
    const first = await get('https://theplot.tv/movie/canonical-title', { country: 'AU' }, 'canonical-title');
    await settle();
    assert.equal(first.status, 301);
    const again = await get('https://theplot.tv/movie/canonical-title', { country: 'AU' }, 'canonical-title');
    assert.equal(again.status, 301);
    assert.equal(again.headers.get('location'), 'https://theplot.tv/movie/cacheable-title');
    assert.equal(again.headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 1);
  }, redirect);
});

test('HEAD can be served from the cache but never fills it', async () => {
  await withCache(async ({ get, cache, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' }, 'cacheable-title', 'movie', 'HEAD');
    await settle();
    assert.equal(cache.store.size, 0);
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    const head = await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' }, 'cacheable-title', 'movie', 'HEAD');
    assert.equal(head.headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 2);
  });
});

test('a failing cache never breaks a page', async () => {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  globalThis.caches = { default: { match: () => Promise.reject(new Error('cache down')), put: () => Promise.reject(new Error('cache down')) } };
  globalThis.fetch = () => Promise.resolve(new Response('<!doctype html>page', { status: 200, headers: { 'cache-control': SHAREABLE } }));
  try {
    const res = await titlePage(Object.assign(new Request('https://theplot.tv/movie/cacheable-title'), { cf: { country: 'AU' } }), 'movie', 'cacheable-title');
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '<!doctype html>page');
  } finally {
    globalThis.fetch = realFetch;
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
});

test('with no Cache API (local node) it still serves, uncached', async () => {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  delete globalThis.caches;
  let calls = 0;
  globalThis.fetch = () => { calls++; return Promise.resolve(new Response('page', { status: 200, headers: { 'cache-control': SHAREABLE } })); };
  try {
    const get = () => titlePage(Object.assign(new Request('https://theplot.tv/movie/cacheable-title'), { cf: { country: 'AU' } }), 'movie', 'cacheable-title');
    assert.equal((await get()).headers.get('x-plot-cache'), 'miss');
    await get();
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = realFetch;
    if (realCaches !== undefined) globalThis.caches = realCaches;
  }
});

// ── Retry ──────────────────────────────────────────────────────────────────
// A crawl saw brief upstream 503s that a second request did not reproduce.

const withUpstream = async (responses, run) => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    const next = responses[Math.min(calls++, responses.length - 1)];
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next());
  };
  try {
    return { res: await run(), calls: () => calls };
  } finally {
    globalThis.fetch = real;
  }
};
const page = (status) => () => new Response('<!doctype html>', { status });
const load = () => titlePage(new Request('https://theplot.tv/movie/retry-title'), 'movie', 'retry-title');

test('a 503 from the Edge Function is retried once', async () => {
  const { res, calls } = await withUpstream([page(503), page(200)], load);
  assert.equal(res.status, 200);
  assert.equal(calls(), 2);
});

test('a network fault is retried once', async () => {
  const { res, calls } = await withUpstream([new Error('reset'), page(200)], load);
  assert.equal(res.status, 200);
  assert.equal(calls(), 2);
});

test('a second failure is passed through, not retried again', async () => {
  const { res, calls } = await withUpstream([page(503), page(503), page(200)], load);
  assert.equal(res.status, 503);
  assert.equal(calls(), 2);
});

test('a 404 is not retried', async () => {
  const { res, calls } = await withUpstream([page(404), page(200)], load);
  assert.equal(res.status, 404);
  assert.equal(calls(), 1);
});

test('a title page older than a day is served at once and refreshed behind it', async () => {
  let version = 0;
  const realNow = Date.now;
  await withCache(async ({ get, calls, settle }) => {
    const start = 1_800_000_000_000;
    try {
      Date.now = () => start;
      await get('https://theplot.tv/movie/cacheable-title');
      await settle();
      Date.now = () => start + 2 * 86400 * 1000;
      const old = await get('https://theplot.tv/movie/cacheable-title');
      assert.equal(old.headers.get('x-plot-cache'), 'stale');
      assert.equal(old.headers.get('cache-control'), SHAREABLE);
      assert.equal(await old.text(), 'v1');
      await settle();
      assert.equal(calls.length, 2);
      const next = await get('https://theplot.tv/movie/cacheable-title');
      assert.equal(next.headers.get('x-plot-cache'), 'hit');
      assert.equal(await next.text(), 'v2');
    } finally {
      Date.now = realNow;
    }
  }, () => new Response(`v${++version}`, { status: 200, headers: { 'cache-control': SHAREABLE } }));
});

// ── Adult content: noindex ───────────────────────────────────────────────

import { TITLE_CACHE_VERSION } from './title.js';

test('TITLE_CACHE_VERSION is 13', () => {
  assert.equal(TITLE_CACHE_VERSION, 13);
});

test('a TMDB adult=true title renders noindex meta and X-Robots-Tag via the generated renderer', async () => {
  const data = { id: 999999, title: 'Adult Movie', adult: true, release_date: '2026-01-01', overview: 'An adult movie.' };
  const response = renderTitlePage(data, 'movie', 999999, 'adult-movie-999999', 'US', '');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  // Canonical still present
  assert.match(html, /rel="canonical"/);
});

test('a title with an explicit TMDB keyword renders noindex (no title words involved)', async () => {
  const data = { id: 777777, title: 'Plain Title', adult: false, release_date: '2026-01-01', keywords: { keywords: [{ id: 1, name: 'Hentai' }] } };
  const response = renderTitlePage(data, 'movie', 777777, 'plain-title-777777', 'US', '');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
});

test('a TV title with the ecchi keyword (keywords.results) renders noindex', async () => {
  const data = { id: 888881, name: 'Some Anime', adult: false, first_air_date: '2026-01-01', keywords: { results: [{ id: 2, name: 'ecchi' }] } };
  const response = renderTitlePage(data, 'tv', 888881, 'some-anime-888881', 'US', '');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
});

test('a deny-listed title renders noindex even with no keywords (Overflow, tv 95897)', async () => {
  const data = { id: 95897, name: 'Overflow', adult: false, first_air_date: '2020-01-06' };
  const response = renderTitlePage(data, 'tv', 95897, 'overflow-95897', 'US', '');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  assert.match(await response.text(), /<meta name="robots" content="noindex,follow">/);
});

test('title words alone never make a kept page noindex (Zack and Miri Make a Porno, Naked, Naked and Afraid)', async () => {
  for (const [id, title] of [[10358, 'Zack and Miri Make a Porno'], [21450, 'Naked'], [58832, 'Naked and Afraid'], [574883, 'An Affair to Die For'], [1240889, 'Teenage Sex and Death at Camp Miasma']]) {
    const data = { id, title, name: title, adult: false, release_date: '2008-01-01', keywords: { keywords: [], results: [] } };
    const response = renderTitlePage(data, 'movie', id, `x-${id}`, 'US', '', true);
    assert.equal(response.headers.get('x-robots-tag'), null, title);
    assert.doesNotMatch(await response.text(), /<meta name="robots"/, title);
  }
});

test('a kept, allow-listed title with a softcore keyword stays indexable (Carry On Camping, movie 19307)', async () => {
  const data = { id: 19307, title: 'Carry On Camping', adult: false, release_date: '1969-01-01', keywords: { keywords: [{ id: 3, name: 'softcore' }] } };
  const response = renderTitlePage(data, 'movie', 19307, 'carry-on-camping-19307', 'US', '', true);
  assert.equal(response.headers.get('x-robots-tag'), null);
  assert.doesNotMatch(await response.text(), /<meta name="robots"/);
});

// The keep-list and the adult rule both have to clear a title. These ids come
// from the adult lists in supabase/functions/_shared/adultTitles.js.
test('the keep-list never makes an adult title indexable, and it gets no Plot content', async () => {
  const plotContent = { articles: [], similar: [], editorSummary: 'A summary that must not show.' };
  const cases = [
    ['deny list', 'tv', 'overflow-95897', { id: 95897, name: 'Overflow', adult: false, first_air_date: '2020-01-06' }],
    ['keyword', 'movie', 'plain-title-777777', { id: 777777, title: 'Plain Title', adult: false, release_date: '2026-01-01', keywords: { keywords: [{ id: 1, name: 'Hentai' }] } }],
    ['TMDB flag', 'movie', 'adult-movie-999999', { id: 999999, title: 'Adult Movie', adult: true, release_date: '2026-01-01' }],
  ];
  for (const [why, type, slug, data] of cases) {
    const response = renderTitlePage(data, type, data.id, slug, 'US', '', true, plotContent);
    const html = await response.text();
    assert.equal(response.status, 200, why);
    assert.match(html, /<meta name="robots" content="noindex,follow">/, why);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow', why);
    assert.doesNotMatch(html, /From Plot/, why);
  }
});

test('a title off the keep-list is noindex even when the adult rule clears it', async () => {
  const data = { id: 19307, title: 'Carry On Camping', adult: false, release_date: '1969-01-01' };
  const response = renderTitlePage(data, 'movie', 19307, 'carry-on-camping-19307', 'US', '', false);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex,follow');
  assert.match(await response.text(), /<meta name="robots" content="noindex,follow">/);
});

test('TMDB adult=true wins over the allow list', async () => {
  const data = { id: 19307, title: 'Carry On Camping', adult: true, release_date: '1969-01-01' };
  const response = renderTitlePage(data, 'movie', 19307, 'carry-on-camping-19307', 'US', '');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
});

test('a normal title on the keep-list has NO robots meta and no X-Robots-Tag (regression)', async () => {
  const data = {
    ...videoFixture,
    id: 1421903,
    title: 'Werwulf',
    adult: false,
  };
  const response = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '', true);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.doesNotMatch(html, /<meta name="robots"/);
  assert.equal(response.headers.get('x-robots-tag'), null);
});

test('the Supabase fallback passes through x-robots-tag on a 200', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<!doctype html>adult page', {
    status: 200,
    headers: {
      'cache-control': SHAREABLE,
      'x-robots-tag': 'noindex, follow',
    },
  });
  try {
    const response = await titlePage(new Request('https://theplot.tv/movie/adult-movie-999999'), 'movie', 'adult-movie-999999');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
    assert.equal(response.headers.get('x-plot-backend'), 'supabase');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the Supabase fallback passes through x-robots-tag on a redirect', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, {
    status: 301,
    headers: {
      location: 'https://theplot.tv/movie/canonical-slug-999999',
      'cache-control': 'public, s-maxage=86400',
      'x-robots-tag': 'noindex, follow',
    },
  });
  try {
    const response = await titlePage(new Request('https://theplot.tv/movie/wrong-slug-999999'), 'movie', 'wrong-slug-999999');
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ── Fail-safe: never cache a noindex page when the keep-list lookup fails ──

test('cold allowlist failure falls back to edge function and does not cache a noindex page', async () => {
  _resetAllowlistForTest();
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const cache = fakeCache();
  const calls = [];
  globalThis.caches = { default: cache };
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    // Allowlist fetch: network error (cold isolate, Supabase unreachable)
    if (parsed.searchParams.get('index-allowlist') === '1') {
      throw new Error('Supabase unreachable');
    }
    // TMDB Worker: succeeds
    if (parsed.host === 'tmdb-proxy.sav-black.workers.dev') {
      return new Response(JSON.stringify(tmdbTitle), {
        status: 200,
        headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' },
      });
    }
    // Edge function fallback: returns no-store (its own DB lookup also failed)
    return new Response('<!doctype html>edge render', {
      status: 200,
      headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex,follow', 'x-plot-index-state': 'unknown' },
    });
  };
  try {
    const request = Object.assign(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681'), { cf: { country: 'US' } });
    const pending = [];
    const response = await titlePage(request, 'movie', 'spider-man-brand-new-day-969681', (p) => pending.push(p));
    await Promise.all(pending);
    // Fell back to edge function, not the local TMDB render
    assert.equal(response.headers.get('x-plot-backend'), 'supabase');
    // The edge function's no-store is passed through
    assert.equal(response.headers.get('cache-control'), 'no-store');
    // Not stored in the edge cache
    // (The stable TMDB record and recommendations have their own tiers and are stored.)
    assert.equal([...cache.store.keys()].filter((k) => !k.includes('title-cache.plot.invalid')).length, 0, 'a no-store page must not be cached');
    // All three legs were attempted
    assert.ok(calls.some((u) => u.host === 'tmdb-proxy.sav-black.workers.dev'), 'TMDB Worker was called');
    assert.ok(calls.some((u) => u.searchParams.get('index-allowlist') === '1'), 'allowlist was attempted');
    assert.ok(calls.some((u) => u.pathname === '/functions/v1/title-page' && !u.searchParams.has('index-allowlist')), 'edge function was called as fallback');
  } finally {
    _resetAllowlistForTest();
    globalThis.fetch = realFetch;
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
});

test('stale allowlist is served for up to 24 h when refresh fails', async () => {
  _resetAllowlistForTest();
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  const start = 2_000_000_000_000;
  try {
    // Step 1: load the allowlist successfully at t=0
    Date.now = () => start;
    globalThis.fetch = async (url) => {
      const parsed = new URL(url);
      if (parsed.searchParams.get('index-allowlist') === '1') {
        return new Response(JSON.stringify({ keys: ['movie:969681'] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(tmdbTitle), {
        status: 200,
        headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' },
      });
    };
    const r1 = Object.assign(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681'), { cf: { country: 'US' } });
    const first = await titlePage(r1, 'movie', 'spider-man-brand-new-day-969681');
    assert.equal(first.headers.get('x-plot-backend'), 'tmdb');
    // The title is on the keep-list, so it should be indexable
    assert.doesNotMatch(await first.text(), /<meta name="robots" content="noindex/);

    // Step 2: advance 2 h (past 1 h TTL, within 24 h stale window), and fail the refresh
    Date.now = () => start + 2 * 60 * 60 * 1000;
    globalThis.fetch = async (url) => {
      const parsed = new URL(url);
      if (parsed.searchParams.get('index-allowlist') === '1') {
        throw new Error('Supabase unreachable');
      }
      return new Response(JSON.stringify(tmdbTitle), {
        status: 200,
        headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' },
      });
    };
    const r2 = Object.assign(new Request('https://theplot.tv/movie/spider-man-brand-new-day-969681'), { cf: { country: 'US' } });
    const second = await titlePage(r2, 'movie', 'spider-man-brand-new-day-969681');
    // Still renders via direct TMDB (stale allowlist used, not unknown)
    assert.equal(second.headers.get('x-plot-backend'), 'tmdb');
    // Title is still indexable (member of stale allowlist)
    assert.doesNotMatch(await second.text(), /<meta name="robots" content="noindex/, 'stale allowlist should still know this title is a member');
  } finally {
    _resetAllowlistForTest();
    Date.now = realNow;
    globalThis.fetch = realFetch;
  }
});

test('a normal Supabase response has no x-robots-tag', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<!doctype html>normal page', {
    status: 200,
    headers: { 'cache-control': SHAREABLE },
  });
  try {
    const response = await titlePage(new Request('https://theplot.tv/movie/normal-title-123456'), 'movie', 'normal-title-123456');
    assert.equal(response.headers.get('x-robots-tag'), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Provider ids and names here are placeholders, in the shape TMDB returns,
// except 9 and 10: Prime Video ids packages/core/signupLinks.js lists (taken
// from a TMDB response on 2026-12-04).
const providersFixture = (region, code = 'US') => ({
  ...videoFixture,
  'watch/providers': { results: { [code]: region } },
});
const render = (region, code = 'US') =>
  renderTitlePage(providersFixture(region, code), 'movie', 1421903, 'werwulf-1421903', code, '').text();
// TMDB's own where-to-watch page for the fixture title. Pills must never link to it.
const tmdbWatchLink = 'https://www.themoviedb.org/movie/1421903/watch?locale=US';

test('viewing options are plain labels, never links to TMDB, and Save stays the main button', async () => {
  const html = await render({
    link: tmdbWatchLink,
    flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }],
    rent: [{ provider_id: 4, provider_name: 'Example Store', logo_path: null }],
  });
  assert.match(html, /<span class="prov"><span>Example<\/span><\/span>/);
  assert.match(html, /<span class="prov"><span>Example Store<\/span><\/span>/);
  assert.doesNotMatch(html, /prov-link|themoviedb\.org\/movie\/1421903\/watch|Watch on|commission|leave-dialog/);
  assert.match(html, /<a class="cta" href="[^"]+" data-cta="title_save">/);
});

test('ad-supported options say "with ads" once, whether TMDB says so by bucket or by name', async () => {
  const html = await render({
    flatrate: [
      { provider_id: 1, provider_name: 'Example', logo_path: null },
      { provider_id: 2, provider_name: 'Example Standard with Ads', logo_path: null },
    ],
    ads: [
      { provider_id: 1, provider_name: 'Example', logo_path: null },
      { provider_id: 3, provider_name: 'Example Free TV', logo_path: null },
    ],
  });
  // Also a subscription, so the plain pill wins and is not marked.
  assert.match(html, /<span>Example<\/span>/);
  assert.match(html, /<span>Example <span class="prov-tier">with ads<\/span><\/span>/);
  assert.match(html, /<span>Example Free TV <span class="prov-tier">with ads<\/span><\/span>/);
  assert.equal(html.match(/class="prov-tier"/g).length, 2);
  // The pill shows the plain service name; the ad tier is the tag beside it.
  assert.doesNotMatch(html, /<span>Example Standard/);
});

test('two providers that read the same become one pill', async () => {
  // TMDB's US list on 2026-12-25 had two Prime Video ad tiers (2100 in
  // flatrate, 613 in ads) that both read "Amazon Prime Video with ads".
  const html = await render({
    flatrate: [
      { provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null },
      { provider_id: 2100, provider_name: 'Amazon Prime Video with Ads', logo_path: null },
    ],
    ads: [
      { provider_id: 613, provider_name: 'Amazon Prime Video Free with Ads', logo_path: null },
      { provider_id: 1, provider_name: 'Example Standard with Ads', logo_path: null },
      { provider_id: 2, provider_name: 'Example Free with Ads', logo_path: null },
    ],
  });
  assert.equal(html.match(/<span>Amazon Prime Video <span class="prov-tier">with ads<\/span><\/span>/g).length, 1);
  assert.equal(html.match(/<span>Amazon Prime Video<\/span>/g).length, 1);
  assert.equal(html.match(/<span>Example <span class="prov-tier">with ads<\/span><\/span>/g).length, 1);
});

test('providers the apps hide are hidden on the title page too', async () => {
  const hidden = [...HIDDEN_PROVIDER_IDS];
  assert.ok(hidden.length > 0);
  const html = await render({
    flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }],
    ads: hidden.map((id) => ({ provider_id: id, provider_name: `Hidden Example ${id}`, logo_path: null })),
    buy: hidden.map((id) => ({ provider_id: id, provider_name: `Hidden Example ${id}`, logo_path: null })),
  });
  assert.match(html, /<span>Example<\/span>/);
  assert.doesNotMatch(html, /Hidden Example/);
});

test('a title whose only providers are hidden shows no Where to watch rows', async () => {
  const html = await render({
    ads: [...HIDDEN_PROVIDER_IDS].map((id) => ({ provider_id: id, provider_name: `Hidden Example ${id}`, logo_path: null })),
  });
  assert.doesNotMatch(html, /Hidden Example|class="watch-row"/);
});

test('when two same-reading providers differ, the one with a sign-up link stays', async () => {
  const html = await render({
    flatrate: [{ provider_id: 1, provider_name: 'Amazon Prime Video with Ads', logo_path: null }],
    ads: [{ provider_id: 613, provider_name: 'Amazon Prime Video Free with Ads', logo_path: null }],
  });
  assert.equal(html.match(/Amazon Prime Video <span class="prov-tier">with ads/g).length, 1);
  assert.match(html, /data-provider-id="613"/);
});

test('only a service with an approved affiliate link is a link, and it goes to that link', async () => {
  const html = await render({
    link: tmdbWatchLink,
    flatrate: [
      { provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null },
      { provider_id: 1, provider_name: 'Example', logo_path: null },
      { provider_id: 5, provider_name: 'Example Plus Amazon Channel', logo_path: null },
    ],
    buy: [{ provider_id: 10, provider_name: 'Amazon Video', logo_path: null }],
  });
  assert.match(html, /<a class="prov prov-link" href="https:\/\/www\.amazon\.com\/prime\?tag=theplot0f-20" target="_blank" rel="noopener nofollow sponsored" aria-haspopup="dialog" data-leave-title="Leaving Plot for Prime Video" data-signup-service="Prime Video" data-provider-id="9" data-region="US"><span>Amazon Prime Video<\/span><\/a>/);
  // An add-on channel goes to the add-on storefront, and the store pill is a link too.
  assert.match(html, /href="https:\/\/www\.amazon\.com\/gp\/video\/storefront\/subscription\/default\?tag=theplot0f-20"[^>]*data-signup-service="Example Plus"/);
  assert.equal(html.match(/class="prov prov-link"/g).length, 3);
  // No pill has an arrow; every pill is the same shape.
  assert.doesNotMatch(html, /prov-out/);
  // The disclosure is in the pop-up a pill opens, once per page, not under the card (Savannah, 24 Dec 2026).
  assert.equal(html.match(/<dialog class="leave" id="leave-dialog"/g).length, 1);
  assert.match(html, /<p class="leave-msg" id="leave-msg">Plot may earn a commission if you sign up\. It doesn’t change the price you pay\.<\/p>/);
  assert.match(html, /<button type="button" class="leave-cancel">Cancel<\/button>/);
  assert.match(html, /<a class="cta leave-go" href="#" target="_blank" rel="noopener nofollow sponsored">Continue<span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.match(html, /<span class="src">Availability from JustWatch via TMDB\. Changes over time\.<\/span>/);
  // Every service is still listed, in TMDB's order; the one without a program stays a label.
  assert.match(html, /Amazon Prime Video<.*<span class="prov"><span>Example<\/span><\/span>.*Example Plus Amazon Channel</s);
  assert.doesNotMatch(html, /themoviedb\.org\/movie\/1421903\/watch/);
});

test('no affiliate link where no program covers the region', async () => {
  const html = await render({ flatrate: [{ provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null }] }, 'DE');
  assert.match(html, /<span class="prov"><span>Amazon Prime Video<\/span><\/span>/);
  assert.doesNotMatch(html, /prov-link|commission|leave-dialog/);
});

test('affiliate links do not change the adult rule: an adult title is still noindex', async () => {
  const region = { flatrate: [{ provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null }] };
  const response = renderTitlePage({ ...providersFixture(region), adult: true }, 'movie', 1421903, 'werwulf-1421903', 'US', '');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, follow');
  assert.match(await response.text(), /<meta name="robots" content="noindex,follow">/);
});

test('edge function no-store response (keep-list unknown) is never cached by the Cloudflare layer', async () => {
  // This is the second half of the fail-safe: even when the edge function
  // renders a page under 'unknown' state (no-store + noindex,follow), the
  // Cloudflare cache must not store it.
  await withCache(async ({ get, cache, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title');
    await settle();
    assert.equal(cache.store.size, 0, 'no-store must not be stored');
  }, () => new Response('<!doctype html>noindex-unknown', {
    status: 200,
    headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex,follow', 'x-plot-index-state': 'unknown' },
  }));
});

test('editor summary appears only for kept approved content before the synopsis', async () => {
  const base = { articles: [], similar: [] };
  const missing = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true, base).text();
  const draft = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true, { ...base, editorSummary: null }).text();
  const summary = 'Plot says & "hello" and keeps this plain.';
  const approved = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true, { ...base, editorSummary: summary }).text();
  const thin = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', false, { ...base, editorSummary: summary }).text();
  assert.doesNotMatch(missing, /From Plot/);
  assert.doesNotMatch(draft, /From Plot/);
  assert.doesNotMatch(thin, /From Plot/);
  assert.match(approved, /<h2>From Plot<\/h2><p class="overview"[^>]*>Plot says &amp; &quot;hello&quot;/);
  assert.ok(approved.indexOf('From Plot') < approved.indexOf('Synopsis'));
  assert.deepEqual(jsonLdFrom(approved), jsonLdFrom(missing));
  assert.equal(approved.match(/<meta name="description"[^>]*>/)?.[0], missing.match(/<meta name="description"[^>]*>/)?.[0]);
  assert.doesNotMatch(approved, /aggregateRating|ratingValue|reviewRating|"@type":"Person"/);
});

test('summary text is always escaped, even if an invalid value reaches the renderer', async () => {
  const html = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true,
    { articles: [], similar: [], editorSummary: '<script>alert("x")</script> & ok' }).text();
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; ok/);
  assert.doesNotMatch(html, /<script>alert/);
});

test('a similar-title link is built from a coerced type and id, and escaped like its siblings', async () => {
  const html = await renderTitlePage(videoFixture, 'movie', 1421903, 'werwulf-1421903', 'US', '', true,
    { articles: [], similar: [
      { media_type: 'x"><script>alert(1)</script>', tmdb_id: '7"><b>', title: 'Odd One', poster_path: null },
      { media_type: 'tv', tmdb_id: 1399, title: 'Kept Show', poster_path: null },
    ] }).text();
  assert.match(html, /<a href="https:\/\/theplot\.tv\/movie\/odd-one-0">/);
  assert.match(html, /<a href="https:\/\/theplot\.tv\/tv\/kept-show-1399">/);
  assert.doesNotMatch(html, /<script>alert\(1\)|"><b>/);
});

// ── One cache entry per title, whatever the slug says ───────────────────────
// The trailing id picks the title; the words before it are decoration anyone
// can vary. Each variant used to be its own entry and its own render.

import { readFileSync } from 'node:fs';
import { SUPPORTED_REGIONS } from './title.js';
import { titlePageHeaders, CALLER_SECRET_HEADER } from './proxy.js';

const CANONICAL = `spider-man-brand-new-day-${tmdbTitle.id}`;

async function withDirectTmdb(run) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const cache = fakeCache();
  const calls = [];
  _resetAllowlistForTest();
  globalThis.caches = { default: cache };
  globalThis.fetch = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.searchParams.get('index-allowlist') === '1') {
      return new Response(JSON.stringify({ keys: ['tv:1'] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify(tmdbTitle), { status: 200, headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' } });
  };
  const pending = [];
  const get = (slug, query = '') => titlePage(new Request(`https://theplot.tv/movie/${slug}${query}`), 'movie', slug, (p) => pending.push(p));
  const pageKeys = () => [...cache.store.keys()].filter((key) => new URL(key).pathname.startsWith('/movie/'));
  try {
    await run({ get, calls, pageKeys, settle: async () => { while (pending.length) await pending.shift(); } });
  } finally {
    globalThis.fetch = realFetch;
    _resetAllowlistForTest();
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
}

test('every slug for one title shares one entry; the wrong ones are redirected from it', async () => {
  await withDirectTmdb(async ({ get, calls, pageKeys, settle }) => {
    const first = await get(CANONICAL);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-plot-cache'), 'miss');
    await settle();
    assert.deepEqual(pageKeys().map((key) => new URL(key).pathname), [`/movie/${tmdbTitle.id}`]);
    const rendered = calls.length;
    for (const slug of [`anything-at-all-${tmdbTitle.id}`, `${tmdbTitle.id}`, `Spider-Man-${tmdbTitle.id}`]) {
      const res = await get(slug, '?utm_source=x');
      assert.equal(res.status, 301, slug);
      assert.equal(res.headers.get('location'), `https://theplot.tv/movie/${CANONICAL}`, slug);
      assert.equal(res.headers.get('x-plot-cache'), 'hit', slug);
    }
    const again = await get(CANONICAL);
    assert.equal(again.status, 200);
    assert.equal(again.headers.get('x-plot-cache'), 'hit');
    await settle();
    assert.equal(calls.length, rendered, 'no variant reached TMDB or Supabase');
    assert.equal(pageKeys().length, 1);
  });
});

test('a wrong slug asked for first gets the renderer\'s redirect, and the page it points at is stored behind it', async () => {
  await withDirectTmdb(async ({ get, calls, pageKeys, settle }) => {
    const first = await get(`wrong-words-${tmdbTitle.id}`);
    assert.equal(first.status, 301);
    assert.equal(first.headers.get('location'), `https://theplot.tv/movie/${CANONICAL}`);
    assert.equal(first.headers.get('x-plot-cache'), 'miss');
    await settle();
    assert.equal(pageKeys().length, 1, 'the canonical page, not the redirect, was stored');
    const rendered = calls.length;
    const other = await get(`other-words-${tmdbTitle.id}`);
    assert.equal(other.status, 301);
    assert.equal(other.headers.get('x-plot-cache'), 'hit');
    const page = await get(CANONICAL);
    assert.equal(page.status, 200, 'the canonical URL is never redirected to itself');
    assert.equal(page.headers.get('x-plot-cache'), 'hit');
    assert.match(await page.text(), /Spider-Man: Brand New Day/);
    assert.equal(calls.length, rendered);
  });
});

test('a different title, type or region is still a different entry', async () => {
  await withDirectTmdb(async ({ get, pageKeys, settle }) => {
    await get(CANONICAL);
    await get(CANONICAL, '?r=AU');
    await settle();
    assert.equal(pageKeys().length, 2);
    assert.ok(pageKeys().every((key) => new URL(key).searchParams.get('k') === 'id'));
  });
});

test('only the regions the page offers get a page of their own', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=NO', {}), 'US');
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=zz', {}), 'US');
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=sg', {}), 'SG');
  // The list is the renderer's own region menu.
  const source = readFileSync(new URL('../../../../supabase/functions/title-page/index.ts', import.meta.url), 'utf8');
  const block = /const REGION_NAMES: Record<string, string> = \{([\s\S]*?)\n\};/.exec(source);
  assert.ok(block, 'REGION_NAMES found in title-page/index.ts');
  const offered = [...block[1].matchAll(/\b([A-Z]{2}):/g)].map((match) => match[1]);
  assert.deepEqual([...SUPPORTED_REGIONS].sort(), offered.sort());
});

// ── The caller secret ───────────────────────────────────────────────────────

test('the caller secret is sent to the Edge Function only when this project has one', async () => {
  assert.equal(CALLER_SECRET_HEADER in titlePageHeaders(undefined), false);
  assert.equal(CALLER_SECRET_HEADER in titlePageHeaders({}), false);
  assert.equal(CALLER_SECRET_HEADER in titlePageHeaders({ PLOT_PAGES_SHARED_SECRET: '  ' }), false);
  assert.equal(titlePageHeaders({ PLOT_PAGES_SHARED_SECRET: ' abc ' })[CALLER_SECRET_HEADER], 'abc');
  assert.ok(titlePageHeaders({ PLOT_PAGES_SHARED_SECRET: 'abc' }).apikey, 'the publishable key is still sent');

  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options) => {
    sent.push({ url: new URL(url), headers: options?.headers || {} });
    return new Response('<!doctype html>', { status: 200 });
  };
  try {
    _resetAllowlistForTest();
    await titlePage(new Request('https://theplot.tv/movie/cacheable-title'), 'movie', 'cacheable-title', undefined, { PLOT_PAGES_SHARED_SECRET: 'abc' });
    const toFunction = sent.filter((call) => call.url.pathname === '/functions/v1/title-page');
    assert.ok(toFunction.length > 0);
    assert.ok(toFunction.every((call) => call.headers[CALLER_SECRET_HEADER] === 'abc'));
    assert.ok(sent.filter((call) => call.url.host !== toFunction[0].url.host).every((call) => !(CALLER_SECRET_HEADER in call.headers)), 'never sent anywhere else');
    sent.length = 0;
    await titlePage(new Request('https://theplot.tv/movie/cacheable-title'), 'movie', 'cacheable-title');
    assert.ok(sent.length > 0);
    assert.ok(sent.every((call) => !(CALLER_SECRET_HEADER in call.headers)));
  } finally {
    globalThis.fetch = realFetch;
    _resetAllowlistForTest();
  }
});
