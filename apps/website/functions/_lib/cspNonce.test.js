import assert from 'node:assert/strict';
import test from 'node:test';
import { freshNonce, withNonce } from './cspNonce.js';
import { CONTENT_SECURITY_POLICY } from './csp.generated.js';
import { onRequest } from '../_middleware.js';

test('withNonce adds the nonce to script-src and nowhere else', () => {
  const out = withNonce(CONTENT_SECURITY_POLICY, 'abc123');
  assert.match(out, /(^|; )script-src 'nonce-abc123' 'self' /);
  assert.equal(out.match(/'nonce-/g).length, 1);
  assert.equal(out.replace("'nonce-abc123' ", ''), CONTENT_SECURITY_POLICY);
});

test('freshNonce is 128 random bits in base64, different each time', () => {
  const a = freshNonce();
  assert.match(a, /^[A-Za-z0-9+/]{22}==$/);
  assert.notEqual(a, freshNonce());
});

test('each HTML response from a Function gets its own nonce', async () => {
  const html = () => new Response('<p>hi</p>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  const get = () => onRequest({ request: new Request('https://theplot.tv/whats-on'), env: {}, next: async () => html() });
  const [a, b] = await Promise.all([get(), get()]);
  const nonce = (r) => r.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1];
  assert.notEqual(nonce(a), nonce(b));
});

test('non-HTML responses are left alone', async () => {
  const res = await onRequest({
    request: new Request('https://theplot.tv/sitemap-titles.xml'),
    env: {},
    next: async () => new Response('<urlset/>', { headers: { 'content-type': 'application/xml' } }),
  });
  assert.equal(res.headers.get('content-security-policy'), null);
});
