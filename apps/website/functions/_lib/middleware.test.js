import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../_middleware.js';

function ctx(url, { env = {}, next } = {}) {
  return {
    request: new Request(url),
    env,
    next: next || (async () => new Response('ok', { status: 200 })),
  };
}

test('moves /plans and /plans.html to /pricing, keeping the query', async () => {
  for (const path of ['/plans', '/plans.html']) {
    const res = await onRequest(ctx(`https://theplot.tv${path}?utm_source=x`));
    assert.equal(res.status, 301, path);
    const loc = new URL(res.headers.get('location'));
    assert.equal(loc.pathname, '/pricing', path);
    assert.equal(loc.search, '?utm_source=x', path);
  }
});

test('serves /pricing', async () => {
  const res = await onRequest(ctx('https://theplot.tv/pricing'));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'ok');
});

test('collapses /whats-on/ onto /whats-on', async () => {
  const res = await onRequest(ctx('https://theplot.tv/whats-on/?utm_source=x'));
  assert.equal(res.status, 301);
  const loc = new URL(res.headers.get('location'));
  assert.equal(loc.pathname, '/whats-on');
  assert.equal(loc.search, '?utm_source=x');
});

test('admin host serves a disallow-all robots.txt', async () => {
  const res = await onRequest(ctx('https://admin.theplot.tv/robots.txt'));
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Disallow: \//);
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
});

test('admin host returns 410 for the retired desk', async () => {
  // A path _routes.json still sends to Functions. The admin homepage itself is
  // static now (noindex via _headers), so the middleware never sees it.
  const res = await onRequest(ctx('https://admin.theplot.tv/whats-on'));
  assert.equal(res.status, 410);
  assert.equal(await res.text(), 'This page has been removed.');
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(res.headers.get('Content-Type') || '', /text\/plain/);
});

// ── Security headers ────────────────────────────────────────────────────────
// _headers never reaches a Function response, so the middleware sets them.

import { readFileSync } from 'node:fs';
import { SECURITY_HEADERS } from '../_middleware.js';

const html = (headers = {}) => async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers } });

test('a server-rendered page carries the static pages\' security headers as well as the policy', async () => {
  const res = await onRequest(ctx('https://theplot.tv/movie/some-title-1', { next: html() }));
  assert.ok(res.headers.get('Content-Security-Policy'));
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(res.headers.get(name), value, name);
});

test('the values are the ones _headers sets on static pages', () => {
  const file = readFileSync(new URL('../../_headers', import.meta.url), 'utf8');
  const rule = /^\/\*\n((?: {2}.*\n)+)/m.exec(file);
  assert.ok(rule, 'the main /* rule');
  const fromFile = Object.fromEntries(rule[1].trim().split('\n').map((line) => {
    const at = line.indexOf(':');
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
  }));
  delete fromFile['Content-Security-Policy'];
  assert.deepEqual(SECURITY_HEADERS, fromFile);
});

test('a header a route set on purpose is left alone', async () => {
  const res = await onRequest(ctx('https://theplot.tv/whats-on', { next: html({ 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer' }) }));
  assert.equal(res.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('a non-HTML response gets the transport headers only, and no policy', async () => {
  const xml = async () => new Response('<urlset/>', { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=86400' } });
  const res = await onRequest(ctx('https://theplot.tv/sitemap-titles.xml', { next: xml }));
  assert.equal(res.headers.get('Strict-Transport-Security'), SECURITY_HEADERS['Strict-Transport-Security']);
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(res.headers.get('Cache-Control'), 'public, s-maxage=86400');
  for (const name of ['Content-Security-Policy', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) assert.equal(res.headers.get(name), null, name);
  assert.equal(await res.text(), '<urlset/>');
});

test('a redirect keeps its status and Location', async () => {
  const res = await onRequest(ctx('https://theplot.tv/plans'));
  assert.equal(res.status, 301);
  assert.equal(new URL(res.headers.get('location')).pathname, '/pricing');
  assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
});
