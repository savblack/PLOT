import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titlePage } from './title.js';
import { renderTitlePage } from './titleRenderer.generated.js';

// TMDB returned this ID and title through Plot's Worker on 2026-10-13.
const tmdbTitle = { id: 969681, title: 'Spider-Man: Brand New Day', release_date: '2026-07-29' };
// Plot's Worker returned this ID and title on 2026-10-13.
const sitemapTitle = { id: 1204680, title: 'Coyote vs. Acme' };

const videoFixture = {
  id: 1421903,
  title: 'Werwulf',
  release_date: '2027-01-01',
  overview: 'A story in the dark.',
  'watch/providers': { results: { US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] } } },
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
    'watch/providers': { results: { US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] } } },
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

test('a first title visit renders from direct TMDB without Supabase', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url), options });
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
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.host, 'tmdb-proxy.sav-black.workers.dev');
    assert.equal(calls[0].url.searchParams.get('path'), `movie/${tmdbTitle.id}`);
    assert.equal(calls[0].options.headers.Origin, 'https://theplot.tv');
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
const upstreamRegion = async (href, cf) => {
  const real = globalThis.fetch;
  let asked = null;
  globalThis.fetch = (url) => {
    asked = new URL(url).searchParams.get('r');
    return Promise.resolve(new Response('<!doctype html>', { status: 200 }));
  };
  try {
    await titlePage(Object.assign(new Request(href), { cf }), 'movie', 'cacheable-title');
  } finally {
    globalThis.fetch = real;
  }
  return asked;
};

test('geo decides when the reader asks for nothing', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title', { country: 'AU' }), 'AU');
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

test('junk in ?r= falls back to geo rather than through to TMDB', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=zzzz', { country: 'AU' }), 'AU');
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=1', { country: 'AU' }), 'AU');
});

test('no region at all is left for the function to default', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title', {}), null);
});

test('a requested region still works when geo is missing', async () => {
  assert.equal(await upstreamRegion('https://theplot.tv/movie/cacheable-title?r=NZ', {}), 'NZ');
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
async function withCache(run, upstream = () => new Response('<!doctype html>page', { status: 200, headers: { 'cache-control': SHAREABLE } })) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const cache = fakeCache();
  const calls = [];
  globalThis.caches = { default: cache };
  globalThis.fetch = (url) => { calls.push(new URL(url)); return Promise.resolve(upstream(calls.length)); };
  const pending = [];
  const get = (href, cf = { country: 'AU' }, slug = 'cacheable-title', type = 'movie', method = 'GET') =>
    titlePage(Object.assign(new Request(href, { method }), { cf }), type, slug, (p) => pending.push(p));
  try {
    await run({ get, cache, calls, settle: () => Promise.all(pending) });
  } finally {
    globalThis.fetch = realFetch;
    if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches;
  }
}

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
test('a different region never shares an entry', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' });
    await settle();
    const us = await get('https://theplot.tv/movie/cacheable-title', { country: 'US' });
    assert.equal(us.headers.get('x-plot-cache'), 'miss');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].searchParams.get('r'), 'US');
    await settle();
    // And each one is then served from its own entry.
    assert.equal((await get('https://theplot.tv/movie/cacheable-title', { country: 'AU' })).headers.get('x-plot-cache'), 'hit');
    assert.equal((await get('https://theplot.tv/movie/cacheable-title', { country: 'US' })).headers.get('x-plot-cache'), 'hit');
    assert.equal(calls.length, 2);
  });
});

test('an explicit ?r= shares the entry of the same region reached by geo', async () => {
  await withCache(async ({ get, calls, settle }) => {
    await get('https://theplot.tv/movie/cacheable-title', { country: 'GB' });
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

test('TITLE_CACHE_VERSION is 9', () => {
  assert.equal(TITLE_CACHE_VERSION, 9);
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

test('title words alone never make a page noindex (Zack and Miri Make a Porno, Naked, Naked and Afraid)', async () => {
  for (const [id, title] of [[10358, 'Zack and Miri Make a Porno'], [21450, 'Naked'], [58832, 'Naked and Afraid'], [574883, 'An Affair to Die For'], [1240889, 'Teenage Sex and Death at Camp Miasma']]) {
    const data = { id, title, name: title, adult: false, release_date: '2008-01-01', keywords: { keywords: [], results: [] } };
    const response = renderTitlePage(data, 'movie', id, `x-${id}`, 'US', '');
    assert.equal(response.headers.get('x-robots-tag'), null, title);
    assert.doesNotMatch(await response.text(), /<meta name="robots"/, title);
  }
});

test('an allow-listed title with a softcore keyword stays indexable (Carry On Camping, movie 19307)', async () => {
  const data = { id: 19307, title: 'Carry On Camping', adult: false, release_date: '1969-01-01', keywords: { keywords: [{ id: 3, name: 'softcore' }] } };
  const response = renderTitlePage(data, 'movie', 19307, 'carry-on-camping-19307', 'US', '');
  assert.equal(response.headers.get('x-robots-tag'), null);
  assert.doesNotMatch(await response.text(), /<meta name="robots"/);
});

test('TMDB adult=true wins over the allow list', async () => {
  const data = { id: 19307, title: 'Carry On Camping', adult: true, release_date: '1969-01-01' };
  const response = renderTitlePage(data, 'movie', 19307, 'carry-on-camping-19307', 'US', '');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
});

test('a normal title has NO robots meta and no X-Robots-Tag (regression)', async () => {
  const data = {
    ...videoFixture,
    id: 1421903,
    title: 'Werwulf',
    adult: false,
  };
  const response = renderTitlePage(data, 'movie', 1421903, 'werwulf-1421903', 'US', '');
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

// Provider ids and names here are placeholders, in the shape TMDB returns.
const providersFixture = (region) => ({
  ...videoFixture,
  'watch/providers': { results: { US: region } },
});
const render = (region, adult = false) =>
  renderTitlePage({ ...providersFixture(region), adult }, 'movie', 1421903, 'werwulf-1421903', 'US', '').text();
// TMDB's own where-to-watch page for the fixture title, the only link TMDB gives.
const tmdbWatchLink = 'https://www.themoviedb.org/movie/1421903/watch?locale=US';

test('viewing options are links that name their action, and Save stays the main button', async () => {
  const html = await render({
    link: tmdbWatchLink,
    flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }],
    rent: [{ provider_id: 4, provider_name: 'Example Store', logo_path: null }],
  });
  assert.match(html, /<a class="prov prov-link" href="https:\/\/www\.themoviedb\.org\/movie\/1421903\/watch\?locale=US" target="_blank" rel="noopener" data-provider="Example" data-region="US">/);
  assert.match(html, /Watch on Example</);
  assert.match(html, /Watch on Example Store</);
  assert.match(html, /\(opens in a new tab\)/);
  assert.match(html, /Watch links open this title on TMDB/);
  assert.doesNotMatch(html, /<span class="prov">/);
  assert.match(html, /<a class="cta" href="[^"]+" data-cta="title_save">/);
});

test('ad-supported options say "with ads" once, whether TMDB says so by bucket or by name', async () => {
  const html = await render({
    link: tmdbWatchLink,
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
  assert.match(html, /Watch on Example</);
  assert.match(html, /data-provider="Example Standard with Ads" data-region="US">.*?Watch on Example <span class="prov-tier">with ads<\/span>/);
  assert.match(html, /Watch on Example Free TV <span class="prov-tier">with ads<\/span>/);
  assert.equal(html.match(/class="prov-tier"/g).length, 2);
  // The pill shows the plain service name; the ad tier is the tag beside it.
  assert.doesNotMatch(html, /Watch on Example Standard/);
});

test('with no TMDB link, or one that is not TMDB, the options stay plain labels', async () => {
  for (const link of [undefined, 'https://example.com/watch', 'javascript:alert(1)', 'http://www.themoviedb.org/movie/1421903/watch']) {
    const html = await render({ link, flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] });
    assert.match(html, /<span class="prov"><span>Example<\/span><\/span>/);
    assert.doesNotMatch(html, /prov-link|Watch on Example|Watch links open/);
  }
});

test('watch links do not change the adult rule: an adult title is still noindex', async () => {
  const region = { link: tmdbWatchLink, flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] };
  const response = renderTitlePage({ ...providersFixture(region), adult: true }, 'movie', 1421903, 'werwulf-1421903', 'US', '');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, follow');
  assert.match(await response.text(), /<meta name="robots" content="noindex,follow">/);
});

// 9 is one of the Prime Video provider ids packages/core/signupLinks.js lists
// (taken from a TMDB response on 2026-12-04); 1 is a placeholder with no program.
test('a service with an approved sign-up link gets one quiet affiliate link beside the pills', async () => {
  const region = {
    link: tmdbWatchLink,
    flatrate: [
      { provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null },
      { provider_id: 1, provider_name: 'Example', logo_path: null },
      { provider_id: 5, provider_name: 'Example Plus Amazon Channel', logo_path: null },
    ],
    buy: [{ provider_id: 10, provider_name: 'Amazon Video', logo_path: null }],
  };
  const html = await render(region);
  assert.match(html, /<a class="signup-link" href="https:\/\/www\.amazon\.com\/prime\?tag=theplot0f-20" target="_blank" rel="noopener nofollow sponsored" data-signup-service="Prime Video" data-provider-id="9" data-region="US">Sign up for Prime Video</);
  assert.match(html, />Sign up for Example Plus on Prime Video</);
  // Prime Video is listed twice (stream and buy) and still gets one link.
  assert.equal(html.match(/class="signup-link"/g).length, 2);
  assert.match(html, /Plot may earn a commission on sign-ups\./);
  // The pills are untouched: every service is still listed, in TMDB's order, and still opens TMDB.
  assert.match(html, /Watch on Amazon Prime Video<.*Watch on Example<.*Watch on Example Plus Amazon Channel</s);
  assert.doesNotMatch(html, /class="prov prov-link" href="https:\/\/www\.amazon/);
});

test('no sign-up link where no program covers the service or the region', async () => {
  const prime = { link: tmdbWatchLink, flatrate: [{ provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: null }] };
  const elsewhere = { ...providersFixture(prime), 'watch/providers': { results: { DE: prime } } };
  const german = await renderTitlePage(elsewhere, 'movie', 1421903, 'werwulf-1421903', 'DE', '').text();
  const other = await render({ link: tmdbWatchLink, flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] });
  for (const html of [german, other]) assert.doesNotMatch(html, /signup-link|No account|commission/);
});
