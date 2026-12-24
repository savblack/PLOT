import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARTICLE_AUTHOR,
  PUBLISHER,
  WHATSON_NOINDEX_SLUGS,
  articleAiNoteHtml,
  articleBylineHtml,
  articleDateModified,
  articleJsonLd,
  filterIndexablePosts,
  isNoindexSlug,
} from '../../supabase/functions/_shared/articleSeo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
));

// ── Noindex list ────────────────────────────────────────────

test('the noindex list matches marketing/seo/noindex-slugs.json and has 93 unique slugs', () => {
  const fromFile = JSON.parse(readFileSync(join(ROOT, 'marketing/seo/noindex-slugs.json'), 'utf8'));
  assert.deepEqual([...WHATSON_NOINDEX_SLUGS].sort(), [...fromFile].sort());
  assert.equal(WHATSON_NOINDEX_SLUGS.length, 93, 'expected exactly 93 noindex slugs');
  assert.equal(new Set(WHATSON_NOINDEX_SLUGS).size, WHATSON_NOINDEX_SLUGS.length, 'slugs must be unique');
});

test('isNoindexSlug flags formula filler and thin duplicates, and leaves keepers alone', () => {
  // Formula filler
  assert.equal(isNoindexSlug('inception-16-years-on-2026-07-16'), true);
  assert.equal(isNoindexSlug('14-days-until-dear-you-2026-08-21'), true);
  // Thin duplicates from Alix review
  assert.equal(isNoindexSlug('the-love-hypothesis-tests-a-favorite-romance-formula-2026-09-22'), true);
  assert.equal(isNoindexSlug('ghost-in-the-cell-turns-a-prison-hierarchy-against-the-super-2026-09-25'), true);
  assert.equal(isNoindexSlug('visionquest-arrives-on-14-october-to-finish-what-wandavision-2026-09-30'), true);
  // Normal articles stay indexed
  assert.equal(isNoindexSlug('best-watchlist-apps-film-and-tv'), false);
  assert.equal(isNoindexSlug('hexed-opens-wednesday-november-25-disney-animation-s-witch-r-2026-11-17'), false);
  // The 3 Alix-kept retrospectives stay indexed
  assert.equal(isNoindexSlug('drive-at-fifteen-the-getaway-thriller-that-turned-a-jacket-i-2026-09-15'), false);
  assert.equal(isNoindexSlug('spirited-away-25-years-on-2026-07-20'), false);
  assert.equal(isNoindexSlug('ten-years-on-jason-bourne-s-surveillance-story-still-lands-2026-07-27'), false);
  // Both Odyssey event pieces stay; the formula countdown does not
  assert.equal(isNoindexSlug('the-countdown-to-the-odyssey-is-on-2026-05-07'), true);
  // Edge cases
  assert.equal(isNoindexSlug(''), false);
  assert.equal(isNoindexSlug(null), false);
  assert.equal(isNoindexSlug(undefined), false);
});

test('the 3 kept retrospectives are NOT in the noindex list', () => {
  const kept = [
    'drive-at-fifteen-the-getaway-thriller-that-turned-a-jacket-i-2026-09-15',
    'spirited-away-25-years-on-2026-07-20',
    'ten-years-on-jason-bourne-s-surveillance-story-still-lands-2026-07-27',
  ];
  for (const slug of kept) {
    assert.equal(WHATSON_NOINDEX_SLUGS.includes(slug), false,
      `${slug} should NOT be in the noindex list (Alix kept it)`);
  }
});

test('filterIndexablePosts drops noindex slugs from a sitemap list', () => {
  const posts = [
    { slug: 'best-watchlist-apps-film-and-tv' },
    { slug: 'inception-16-years-on-2026-07-16' },
    { slug: 'new-on-netflix-november-2026' },
    { slug: 'the-love-hypothesis-tests-a-favorite-romance-formula-2026-09-22' },
  ];
  const result = filterIndexablePosts(posts);
  assert.deepEqual(result.map((p) => p.slug), [
    'best-watchlist-apps-film-and-tv',
    'new-on-netflix-november-2026',
  ]);
});

// ── Article JSON-LD ─────────────────────────────────────────

test('article JSON-LD names Plot as author and publisher, both Organizations, and both dates', () => {
  const ld = articleJsonLd({
    title: 'Inception, 16 years on',
    url: 'https://theplot.tv/whats-on/inception-16-years-on-2026-07-16',
    datePublished: '2026-07-16T14:00:00+00:00',
    dateModified: '2026-07-17T09:00:00+00:00',
    image: 'https://image.tmdb.org/t/p/w1280/example.jpg',
  });
  assert.equal(ld['@type'], 'Article');
  assert.equal(ld.author['@type'], 'Organization');
  assert.equal(ld.author.name, 'Plot');
  assert.equal(ld.author.url, 'https://theplot.tv');
  assert.doesNotMatch(JSON.stringify(ld), /Person|Savannah/);
  assert.equal(ld.publisher['@type'], 'Organization');
  assert.equal(ld.publisher.name, 'Plot');
  assert.equal(ld.publisher.url, 'https://theplot.tv');
  assert.equal(ld.datePublished, '2026-07-16T14:00:00+00:00');
  assert.equal(ld.dateModified, '2026-07-17T09:00:00+00:00');
  assert.deepEqual(ld.image, ['https://image.tmdb.org/t/p/w1280/example.jpg']);
});

test('article JSON-LD has no aggregateRating or review', () => {
  const ld = articleJsonLd({
    title: 'Test',
    url: 'https://theplot.tv/whats-on/test',
    datePublished: '2026-01-01',
  });
  assert.equal(ld.aggregateRating, undefined);
  assert.equal(ld.review, undefined);
  assert.equal(ld.ratingValue, undefined);
});

// ── dateModified ────────────────────────────────────────────

test('dateModified falls back to publish date and prefers a later update', () => {
  assert.equal(articleDateModified('2026-07-16T14:00:00Z', null), '2026-07-16T14:00:00Z');
  assert.equal(
    articleDateModified('2026-07-16T14:00:00Z', '2026-07-15T14:00:00Z'),
    '2026-07-16T14:00:00Z',
  );
  assert.equal(
    articleDateModified('2026-07-16T14:00:00Z', '2026-07-18T14:00:00Z'),
    '2026-07-18T14:00:00Z',
  );
  assert.equal(articleDateModified(null, '2026-07-18T14:00:00Z'), '2026-07-18T14:00:00Z');
  assert.equal(articleDateModified(null, null), '');
});

// ── Byline ──────────────────────────────────────────────────

test('the byline says "By Plot", with no link and no person named', () => {
  const html = articleBylineHtml({ date: 'July 16, 2026', readMins: 2, esc });
  assert.match(html, /<span class="d sc">By Plot<\/span>/);
  assert.doesNotMatch(html, /<a |Savannah|authors\//);
  assert.match(html, /July 16, 2026/);
  assert.match(html, /2 min read/);
});

test('the byline does NOT say "Edited by"', () => {
  const html = articleBylineHtml({ date: 'July 16, 2026', readMins: 2, esc });
  assert.doesNotMatch(html, /Edited by/i);
});

test('author metadata has the correct values', () => {
  assert.equal(ARTICLE_AUTHOR.name, 'Plot');
  assert.equal(ARTICLE_AUTHOR.url, 'https://theplot.tv');
  assert.equal('jobTitle' in ARTICLE_AUTHOR, false);
  assert.equal(PUBLISHER.name, 'Plot');
  assert.equal(PUBLISHER.url, 'https://theplot.tv');
});

// ── No AI-assisted note anywhere ────────────────────────────

test('no AI-assisted or human-edited string is exported from articleSeo', () => {
  // The module must not export any AI_NOTE constant
  const moduleSource = readFileSync(
    join(ROOT, 'supabase/functions/_shared/articleSeo.js'), 'utf8');
  assert.doesNotMatch(moduleSource, /AI.assisted/i,
    'articleSeo.js must not contain "AI-assisted" or "AI assisted"');
  assert.doesNotMatch(moduleSource, /human.edited/i,
    'articleSeo.js must not contain "human-edited"');
});

// ── No author page ──────────────────────────────────────────
// Articles are by Plot, so nothing links to or lists a personal author page.

test('there is no author page, and nothing lists one', () => {
  assert.equal(existsSync(join(ROOT, 'apps/website/authors')), false);
  const xml = readFileSync(join(ROOT, 'apps/website/sitemap.xml'), 'utf8');
  assert.doesNotMatch(xml, /\/authors\//);
  const footer = readFileSync(join(ROOT, 'scripts/build-footer.mjs'), 'utf8');
  assert.doesNotMatch(footer, /authors\//);
  const feed = readFileSync(join(ROOT, 'supabase/functions/marketing-feed/index.ts'), 'utf8');
  assert.doesNotMatch(feed, /authors\//);
});

// ── Title page JSON-LD: no Person author, has Organization publisher ──

test('title page renderer JSON-LD has publisher Organization Plot and no Person author', () => {
  const src = readFileSync(
    join(ROOT, 'apps/website/functions/_lib/titleRenderer.generated.js'), 'utf8');
  // Must have publisher Organization
  assert.match(src, /publisher.*Organization.*Plot/s, 'title renderer must have publisher Organization Plot');
  // The only Person types should be for director and actor credits, not author
  const authorMatch = src.match(/author.*Person/);
  assert.equal(authorMatch, null, 'title renderer must NOT have a Person author');
});

test('title page source has publisher Organization Plot', () => {
  const src = readFileSync(join(ROOT, 'supabase/functions/title-page/index.ts'), 'utf8');
  assert.match(src, /publisher.*Organization.*Plot/s, 'title page source must have publisher Organization Plot');
});

test('title page JSON-LD has no aggregateRating or review or ratingValue', () => {
  const src = readFileSync(
    join(ROOT, 'apps/website/functions/_lib/titleRenderer.generated.js'), 'utf8');
  assert.doesNotMatch(src, /aggregateRating/, 'title renderer must not have aggregateRating');
  assert.doesNotMatch(src, /ratingValue/, 'title renderer must not have ratingValue');
  // Check the source too
  const srcTs = readFileSync(join(ROOT, 'supabase/functions/title-page/index.ts'), 'utf8');
  assert.doesNotMatch(srcTs, /aggregateRating/, 'title page source must not have aggregateRating');
  assert.doesNotMatch(srcTs, /ratingValue/, 'title page source must not have ratingValue');
});

test('the AI note says AI tools help write the article, escaped', () => {
  const html = articleAiNoteHtml({ esc });
  assert.match(html, /^<p class="a-ai-note">Plot writes these articles with help from AI tools/);
  assert.doesNotMatch(html, /\u2014/);
});
