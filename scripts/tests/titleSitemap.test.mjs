import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lastmodXml, laterContentDate, renderTitlesSitemap, sitemapLastmod } from '../../supabase/functions/_shared/titleSitemap.js';

test('the Week 1 tracked titles render as nine canonical movie URLs', async () => {
  const titles = JSON.parse(await readFile(new URL('../title-sitemap-week1.json', import.meta.url), 'utf8'));
  const { xml, count } = renderTitlesSitemap(titles);
  assert.equal(count, 9);
  for (const title of titles) {
    const slug = title.title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    assert.match(xml, new RegExp(`<loc>https://theplot\\.tv/movie/${slug}-${title.tmdb_id}</loc>`));
  }
  assert.equal((xml.match(/<url>/g) || []).length, 9);
  const withFeedDuplicate = renderTitlesSitemap([...titles, { id: 1421903, media_type: 'movie', title: 'Different feed title' }]);
  assert.match(withFeedDuplicate.xml, /<loc>https:\/\/theplot.tv\/movie\/werwulf-1421903<\/loc>/);
  assert.equal(withFeedDuplicate.count, 9);
});


test('a title lastmod uses the content date, not now', () => {
  const { xml, count } = renderTitlesSitemap([
    { media_type: 'movie', tmdb_id: 27205, title: 'Inception', lastmod: '2026-10-02T08:15:00Z' },
  ]);
  assert.equal(count, 1);
  assert.match(xml, /<loc>https:\/\/theplot\.tv\/movie\/inception-27205<\/loc><lastmod>2026-10-02<\/lastmod><changefreq>weekly<\/changefreq>/);
});

test('a title without a content date omits lastmod rather than inventing one', () => {
  const { xml } = renderTitlesSitemap([
    { media_type: 'movie', tmdb_id: 27205, title: 'Inception' },
  ]);
  assert.doesNotMatch(xml, /<lastmod>/);
});

test('sitemapLastmod keeps only a real YYYY-MM-DD and drops junk', () => {
  assert.equal(sitemapLastmod('2026-11-21T16:18:24+11:00'), '2026-11-21');
  assert.equal(sitemapLastmod('2026-11-23'), '2026-11-23');
  assert.equal(sitemapLastmod(''), '');
  assert.equal(sitemapLastmod(null), '');
  assert.equal(sitemapLastmod('not-a-date'), '');
  assert.equal(lastmodXml('2026-11-21T00:00:00Z'), '<lastmod>2026-11-21</lastmod>');
  assert.equal(lastmodXml(''), '');
});

test('laterContentDate picks the later instant across time zones', () => {
  // 2026-11-21 05:18 UTC is later than 2026-11-21 14:00 +11 (03:00 UTC).
  assert.equal(
    laterContentDate('2026-11-21T14:00:00+11:00', '2026-11-21T05:18:00Z'),
    '2026-11-21T05:18:00Z',
  );
  assert.equal(laterContentDate('2026-11-23T00:00:00Z', null), '2026-11-23T00:00:00Z');
  assert.equal(laterContentDate('', '2026-11-21'), '2026-11-21');
});

test('the static sitemap uses git content dates and omits lastmod on /whats-on', async () => {
  const xml = await readFile(new URL('../../apps/website/sitemap.xml', import.meta.url), 'utf8');
  assert.match(xml, /<loc>https:\/\/theplot\.tv\/<\/loc>\s*<lastmod>2026-11-23<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/theplot\.tv\/pricing<\/loc>\s*<lastmod>2026-11-23<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/theplot\.tv\/about<\/loc>\s*<lastmod>2026-11-21<\/lastmod>/);
  const whats = xml.match(/<url>\s*<loc>https:\/\/theplot\.tv\/whats-on<\/loc>[\s\S]*?<\/url>/);
  assert.ok(whats, 'whats-on URL is in the static sitemap');
  assert.doesNotMatch(whats[0], /<lastmod>/);
});
