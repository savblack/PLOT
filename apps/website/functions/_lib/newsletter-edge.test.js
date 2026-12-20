import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../api/newsletter.js';

const request = (method = 'POST', ip = '192.0.2.1') => new Request('https://theplot.tv/api/newsletter?token=test', {
  method, headers: { ...(ip ? { 'CF-Connecting-IP': ip } : {}), 'x-forwarded-for': 'spoofed', 'x-plot-client-ip': 'spoofed', 'x-plot-pages-secret': 'spoofed', 'content-type': 'application/json' },
  ...(method === 'POST' ? { body: JSON.stringify({ email: 'test@example.invalid' }) } : {}),
});

function upstream(t) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), options });
    return Response.json({ ok: true });
  });
  return calls;
}

test('an admitted signup forwards once with the platform client address', async t => {
  const calls = upstream(t);
  const response = await onRequest({ request: request(), env: { NEWSLETTER_EDGE_LIMITER: {
    fetch: async req => {
      assert.equal(req.headers.get('x-plot-client-ip'), '192.0.2.1');
      assert.equal(req.headers.get('x-forwarded-for'), null);
      return Response.json({ allowed: true });
    },
  } } });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /newsletter-subscribe\?token=test$/);
  assert.equal(calls[0].options.headers.get('x-forwarded-for'), '192.0.2.1');
  // No shared secret on this project: nothing claims to name the visitor.
  assert.equal(calls[0].options.headers.get('x-plot-client-ip'), null);
  assert.equal(calls[0].options.headers.get('x-plot-pages-secret'), null);
});

test('with the shared secret, the visitor address travels with proof of who sent it', async t => {
  const calls = upstream(t);
  const response = await onRequest({ request: request(), env: {
    PLOT_PAGES_SHARED_SECRET: ' s3cret-value\n',
    NEWSLETTER_EDGE_LIMITER: { fetch: async () => Response.json({ allowed: true }) },
  } });
  assert.equal(response.status, 200);
  assert.equal(calls[0].options.headers.get('x-plot-client-ip'), '192.0.2.1');
  assert.equal(calls[0].options.headers.get('x-plot-pages-secret'), 's3cret-value');
});

test('confirm and unsubscribe never carry the shared secret', async t => {
  const calls = upstream(t);
  const env = { PLOT_PAGES_SHARED_SECRET: 's3cret-value', NEWSLETTER_EDGE_LIMITER: { fetch: async () => Response.json({ allowed: true }) } };
  for (const [method, action] of [['GET', 'unsubscribe'], ['POST', 'unsubscribe'], ['GET', 'confirm'], ['POST', 'confirm']]) {
    await onRequest({ request: new Request(`https://theplot.tv/api/newsletter?action=${action}&token=test`, {
      method, headers: { 'CF-Connecting-IP': '192.0.2.1', 'x-plot-pages-secret': 'spoofed' },
    }), env });
  }
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.options.headers.get('x-plot-pages-secret'), null);
    assert.equal(call.options.headers.get('x-plot-client-ip'), null);
  }
});

test('a blocked signup returns 429 without invoking Supabase', async t => {
  const calls = upstream(t);
  const response = await onRequest({ request: request(), env: { NEWSLETTER_EDGE_LIMITER: {
    fetch: async () => Response.json({ allowed: false }, { status: 429, headers: { 'retry-after': '577' } }),
  } } });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '577');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(calls.length, 0);
});

for (const mode of ['missing_binding', 'missing_ip', 'unavailable', 'invalid_response', 'rejected']) {
  test(`POST fails closed when admission is ${mode}`, async t => {
    const calls = upstream(t);
    const env = { NEWSLETTER_EDGE_LIMITER: { fetch: async () => {
      if (mode === 'rejected') throw new Error('Unavailable');
      if (mode === 'invalid_response') return Response.json({});
      return new Response(null, { status: 503 });
    } } };
    const response = await onRequest({ request: request('POST', mode === 'missing_ip' ? null : '192.0.2.1'), env: mode === 'missing_binding' ? {} : env });
    assert.equal(response.status, 503);
    assert.equal(calls.length, 0);
  });
}

for (const method of ['GET', 'HEAD', 'OPTIONS']) {
  test(`${method} unsubscribe and preflight handling bypasses signup admission`, async t => {
    const calls = upstream(t);
    const response = await onRequest({ request: request(method), env: {} });
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
  });
}

for (const mode of ['missing', 'blocked', 'unavailable']) {
  test(`POST unsubscribe bypasses ${mode} signup admission`, async t => {
    const calls = upstream(t);
    const req = new Request('https://theplot.tv/api/newsletter?action=unsubscribe&token=test', {
      method: 'POST', body: 'List-Unsubscribe=One-Click',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    let limiterCalls = 0;
    const env = mode === 'missing' ? {} : { NEWSLETTER_EDGE_LIMITER: { fetch: async () => {
      limiterCalls++;
      return new Response(null, { status: mode === 'blocked' ? 429 : 503 });
    } } };
    const response = await onRequest({ request: req, env });
    assert.equal(response.status, 200);
    assert.equal(limiterCalls, 0);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /newsletter-subscribe\?action=unsubscribe&token=test$/);
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(await new Response(calls[0].options.body).text(), 'List-Unsubscribe=One-Click');
  });
}
