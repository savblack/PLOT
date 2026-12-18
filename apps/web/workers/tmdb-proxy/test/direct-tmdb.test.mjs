import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/index.js';
import { fetchTMDB } from '../src/tmdb.js';

test('serves preflight at Cloudflare without calling the limiter', async () => {
  const response = await handler.fetch(new Request('https://proxy.example/?path=genre/movie/list', {
    method: 'OPTIONS',
    headers: { Origin: 'https://app.theplot.tv' },
  }), { RL: { limit: () => { throw new Error('rate limit called'); } } }, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://app.theplot.tv');
  assert.match(response.headers.get('Access-Control-Allow-Headers'), /authorization/);
  // Each preflight is a billable Worker request; the browser must remember it.
  assert.equal(response.headers.get('Access-Control-Max-Age'), '86400');
});

test('rejects an unapproved TMDB path before reaching TMDB', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('unexpected fetch'); };
  try {
    const response = await fetchTMDB(new URL('https://proxy.example/?path=account'), 'server-key', null);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'TMDB path not allowed' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('uses the Worker secret for TMDB and keeps client-supplied api_key out', async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let fetchedUrl;
  globalThis.fetch = async (url) => {
    fetchedUrl = new URL(url);
    return Response.json({ genres: [] });
  };
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  try {
    const response = await handler.fetch(new Request(
      'https://proxy.example/?path=genre%2Fmovie%2Flist&language=en-US&api_key=client-key',
      { headers: { Origin: 'https://app.theplot.tv', 'CF-Connecting-IP': '127.0.0.1' } },
    ), {
      TMDB_API_KEY: 'server-key',
      RL: { limit: async () => ({ success: true }) },
    }, { waitUntil() {} });
    assert.equal(fetchedUrl.origin, 'https://api.themoviedb.org');
    assert.equal(fetchedUrl.pathname, '/3/genre/movie/list');
    assert.equal(fetchedUrl.searchParams.get('api_key'), 'server-key');
    assert.equal(fetchedUrl.searchParams.get('language'), 'en-US');
    assert.equal(response.headers.get('X-Plot-Backend'), 'tmdb');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://app.theplot.tv');
    assert.deepEqual(await response.json(), { genres: [] });
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('supports a TMDB read token without putting it in the URL', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl;
  let authorization;
  globalThis.fetch = async (url, init) => {
    requestedUrl = new URL(url);
    authorization = init.headers.Authorization;
    return Response.json({ genres: [] });
  };
  try {
    const response = await fetchTMDB(new URL('https://proxy.example/?path=genre/movie/list'), 'eyJ-test-token', null);
    assert.equal(response.status, 200);
    assert.equal(requestedUrl.searchParams.has('api_key'), false);
    assert.equal(authorization, 'Bearer eyJ-test-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('answers 503 and calls nothing when the Worker key is absent', async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  globalThis.fetch = () => { throw new Error('unexpected fetch'); };
  globalThis.caches = { default: { match: async () => null, put: async () => { throw new Error('a failure was cached'); } } };
  try {
    // The Supabase fallback is gone: leftover settings from it change nothing.
    const response = await handler.fetch(new Request('https://proxy.example/?path=genre/movie/list', {
      headers: { Origin: 'https://app.theplot.tv' },
    }), {
      UPSTREAM: 'https://example.supabase.co/functions/v1/tmdb-proxy',
      UPSTREAM_SHARED_SECRET: 'test-secret',
      RL: { limit: async () => ({ success: true }) },
    }, { waitUntil() {} });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'TMDB proxy is not configured' });
    assert.equal(response.headers.get('X-Plot-Backend'), 'none');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('allows the artwork image routes and forwards include_image_language', async () => {
  const originalFetch = globalThis.fetch;
  const paths = [
    'movie/550/images',
    'tv/1396/images',
    'person/287/images',
    'tv/1396/season/0/images',
  ];
  try {
    for (const path of paths) {
      let fetchedUrl;
      globalThis.fetch = async (url) => {
        fetchedUrl = new URL(url);
        return Response.json({ posters: [] });
      };
      const response = await fetchTMDB(new URL(
        `https://proxy.example/?path=${encodeURIComponent(path)}&include_image_language=en,null&junk=1`,
      ), 'server-key', null);
      assert.equal(response.status, 200, path);
      assert.equal(fetchedUrl.pathname, `/3/${path}`);
      assert.equal(fetchedUrl.searchParams.get('include_image_language'), 'en,null');
      assert.equal(fetchedUrl.searchParams.has('junk'), false);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('allows series content ratings', async () => {
  const originalFetch = globalThis.fetch;
  let fetchedUrl;
  globalThis.fetch = async (url) => {
    fetchedUrl = new URL(url);
    return Response.json({ results: [] });
  };
  try {
    const response = await fetchTMDB(new URL(
      `https://proxy.example/?path=${encodeURIComponent('tv/288673/content_ratings')}`,
    ), 'server-key', null);
    assert.equal(response.status, 200);
    assert.equal(fetchedUrl.pathname, '/3/tv/288673/content_ratings');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('allows the rating meaning lists', async () => {
  const originalFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(new URL(url).pathname);
    return Response.json({ certifications: {} });
  };
  try {
    for (const type of ['movie', 'tv']) {
      const response = await fetchTMDB(new URL(
        `https://proxy.example/?path=${encodeURIComponent(`certification/${type}/list`)}`,
      ), 'server-key', null);
      assert.equal(response.status, 200);
    }
    assert.deepEqual(fetched, ['/3/certification/movie/list', '/3/certification/tv/list']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('forwards only allow-listed parameters to TMDB', async () => {
  const originalFetch = globalThis.fetch;
  let fetchedUrl;
  globalThis.fetch = async (url) => {
    fetchedUrl = new URL(url);
    return Response.json({ results: [] });
  };
  try {
    const response = await fetchTMDB(new URL(
      'https://proxy.example/?path=discover/movie&with_genres=27&junk=1&utm_source=x&page=9999&sort_by=popularity.desc',
    ), 'server-key', null);
    assert.equal(response.status, 200);
    assert.equal(fetchedUrl.searchParams.get('with_genres'), '27');
    assert.equal(fetchedUrl.searchParams.get('sort_by'), 'popularity.desc');
    assert.equal(fetchedUrl.searchParams.get('page'), '500');
    assert.equal(fetchedUrl.searchParams.has('junk'), false);
    assert.equal(fetchedUrl.searchParams.has('utm_source'), false);
    assert.equal(fetchedUrl.searchParams.has('path'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
