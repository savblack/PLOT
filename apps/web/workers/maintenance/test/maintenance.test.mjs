import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { passThrough, maintenanceResponse, PAGE } from '../src/index.js';

const through = (href, userAgent = 'Mozilla/5.0') => passThrough(new URL(href), userAgent);

test('pages on both hosts get the maintenance page', () => {
  for (const href of [
    'https://theplot.tv/',
    'https://theplot.tv/index.html',
    'https://theplot.tv/pricing',
    'https://theplot.tv/whats-on',
    'https://theplot.tv/whats-on/some-article',
    'https://theplot.tv/movie/123-some-title',
    'https://theplot.tv/auth/tmdb',
    'https://app.theplot.tv/',
    'https://app.theplot.tv/home',
    'https://app.theplot.tv/login',
    'https://app.theplot.tv/u/someone',
    'https://app.theplot.tv/save',
    'https://app.theplot.tv/privacy',
    // A dot in a folder name, or a leading dot, is not a file extension.
    'https://theplot.tv/v1.2/notes',
    'https://theplot.tv/.env',
  ]) {
    assert.equal(through(href), false, href);
  }
});

test('the pages the App Store listing and the iPhone app link to stay up', () => {
  for (const href of [
    'https://theplot.tv/privacy',
    'https://theplot.tv/privacy.html',
    'https://theplot.tv/privacy/',
    'https://theplot.tv/terms.html',
    'https://theplot.tv/support',
    'https://theplot.tv/community.html',
  ]) {
    assert.equal(through(href), true, href);
  }
});

test('files, /api and /.well-known reach the real site', () => {
  for (const href of [
    'https://theplot.tv/theme.css?v=8b708ffd',
    'https://theplot.tv/fonts/DMSans-Variable.woff2',
    'https://theplot.tv/favicon.svg',
    'https://theplot.tv/robots.txt',
    'https://theplot.tv/sitemap.xml',
    'https://theplot.tv/api/newsletter',
    'https://app.theplot.tv/api/region',
    'https://app.theplot.tv/assets/index-abc123.js',
    'https://app.theplot.tv/.well-known/apple-app-site-association',
  ]) {
    assert.equal(through(href), true, href);
  }
});

test('sign-in and import returns on the app host reach the real app', () => {
  assert.equal(through('https://app.theplot.tv/auth/callback'), true);
  assert.equal(through('https://app.theplot.tv/auth/tmdb'), true);
});

test('our own watchers see the real site, by exact name only', () => {
  assert.equal(through('https://app.theplot.tv/', 'plot-uptime-watch'), true);
  assert.equal(through('https://theplot.tv/whats-on', 'plot-whats-on-watch'), true);
  assert.equal(through('https://theplot.tv/', 'plot-uptime-watch/2'), false);
  assert.equal(through('https://theplot.tv/', null), false);
});

test('a host this Worker was not written for gets the page, not the site', () => {
  assert.equal(through('https://admin.theplot.tv/privacy'), false);
  assert.equal(through('https://admin.theplot.tv/auth/callback'), false);
});

test('the answer is a 503 that asks to come back, and is never stored or indexed', async () => {
  const res = maintenanceResponse('GET');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('retry-after'), '3600');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(await res.text(), PAGE);
  assert.equal(await maintenanceResponse('HEAD').text(), '');
});

test('the page says what it should and loads nothing from elsewhere', () => {
  assert.match(PAGE, /<h1>We'll be back soon<\/h1>/);
  assert.match(PAGE, /Plot is undergoing maintenance to make it so much better\./);
  // No em dashes in user-facing copy, no scripts, no other hosts.
  assert.doesNotMatch(PAGE, /—/);
  assert.doesNotMatch(PAGE, /<script/i);
  const urls = [...PAGE.matchAll(/(?:href|src)="([^"]+)"|url\('([^']+)'\)/g)].map((m) => m[1] || m[2]);
  assert.deepEqual(urls.filter((u) => !u.startsWith('/')), []);
});

test('the Worker serves the page, and passes a kept request on unchanged', async () => {
  const page = await worker.fetch(new Request('https://theplot.tv/'));
  assert.equal(page.status, 503);

  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (req) => { seen.push(req.url); return new Response('real', { status: 200 }); };
  try {
    const kept = await worker.fetch(new Request('https://theplot.tv/privacy'));
    assert.equal(kept.status, 200);
    assert.deepEqual(seen, ['https://theplot.tv/privacy']);
  } finally {
    globalThis.fetch = realFetch;
  }
});
