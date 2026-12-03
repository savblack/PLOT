import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSitemap, hasNoindexMeta, hasNoindexHeader } from '../adult-title-health.mjs';

// ── parseSitemap ─────────────────────────────────────────────────────────

test('parseSitemap extracts movie and tv entries from XML', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://theplot.tv/movie/dune-part-two-693134</loc><changefreq>weekly</changefreq></url>
<url><loc>https://theplot.tv/tv/game-of-thrones-1399</loc><changefreq>weekly</changefreq></url>
</urlset>`;
  const entries = parseSitemap(xml);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { url: 'https://theplot.tv/movie/dune-part-two-693134', type: 'movie', tmdb_id: 693134 });
  assert.deepEqual(entries[1], { url: 'https://theplot.tv/tv/game-of-thrones-1399', type: 'tv', tmdb_id: 1399 });
});

test('parseSitemap handles empty sitemap', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`;
  assert.deepEqual(parseSitemap(xml), []);
});

test('parseSitemap ignores non-title URLs', () => {
  const xml = `<urlset><url><loc>https://theplot.tv/about</loc></url><url><loc>https://theplot.tv/movie/test-123</loc></url></urlset>`;
  const entries = parseSitemap(xml);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].tmdb_id, 123);
});

// ── hasNoindexMeta ───────────────────────────────────────────────────────

test('hasNoindexMeta detects standard noindex meta', () => {
  assert.equal(hasNoindexMeta('<meta name="robots" content="noindex,follow">'), true);
  assert.equal(hasNoindexMeta('<meta name="robots" content="noindex, follow">'), true);
  assert.equal(hasNoindexMeta('<meta name="robots" content="noindex">'), true);
});

test('hasNoindexMeta returns false for indexable pages', () => {
  assert.equal(hasNoindexMeta('<meta name="description" content="A movie">'), false);
  assert.equal(hasNoindexMeta('<html><head></head><body></body></html>'), false);
});

test('hasNoindexMeta handles single quotes', () => {
  assert.equal(hasNoindexMeta("<meta name='robots' content='noindex,follow'>"), true);
});

// ── hasNoindexHeader ─────────────────────────────────────────────────────

test('hasNoindexHeader detects noindex in header value', () => {
  assert.equal(hasNoindexHeader('noindex, follow'), true);
  assert.equal(hasNoindexHeader('noindex'), true);
});

test('hasNoindexHeader returns false for null or absent', () => {
  assert.equal(hasNoindexHeader(null), false);
  assert.equal(hasNoindexHeader(undefined), false);
});

test('hasNoindexHeader returns false for other directives', () => {
  assert.equal(hasNoindexHeader('index, follow'), false);
});
