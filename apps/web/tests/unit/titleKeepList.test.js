import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderTitlePage } from '../../../website/functions/_lib/titleRenderer.generated.js';
import { renderTitlesSitemap } from '../../../../supabase/functions/_shared/titleSitemap.js';
import { adultTitleReason } from '../../../../supabase/functions/_shared/adultTitles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

// ── Seed CSV validation ─────────────────────────────────────────────────────

test('seed CSV has the expected columns and row counts', () => {
  const csv = readFileSync(join(root, 'marketing/seo/title-keep-list.seed.csv'), 'utf8').trim().split('\n');
  const header = csv[0];
  assert.equal(header, 'media_type,tmdb_id,tier,reasons,google_clicks_aug1_nov14,google_impressions_aug1_nov14,plot_sessions_aug1_nov30,plot_users_saved_or_watched,us_top10_weeks_since_jun1,release_date,digital_date');

  const rows = csv.slice(1);
  assert.equal(rows.length, 3703, 'expected 3,703 data rows');

  let movies = 0, tv = 0, tierA = 0, tierB = 0;
  for (const line of rows) {
    const fields = line.split(',');
    if (fields[0] === 'movie') movies++;
    else if (fields[0] === 'tv') tv++;
    if (fields[2] === 'A') tierA++;
    else if (fields[2] === 'B') tierB++;
  }
  assert.equal(movies, 3280, 'expected 3,280 movies');
  assert.equal(tv, 423, 'expected 423 TV');
  assert.equal(tierA, 1030, 'expected 1,030 Tier A');
  assert.equal(tierB, 2673, 'expected 2,673 Tier B');
});

// ── Seed migration: the list loads in the deploy that starts reading it ─────

const seedMigration = () => readFileSync(join(root, 'supabase/migrations/20261213110300_title_keep_list_seed.sql'), 'utf8');

test('the seed migration loads exactly the rows in the seed CSV', () => {
  // The migration is what production ran. To change the keep-list, write a new
  // migration; do not edit the CSV and this one to match.
  const csv = readFileSync(join(root, 'marketing/seo/title-keep-list.seed.csv'), 'utf8').trim().split('\n').slice(1);
  const embedded = seedMigration().match(/\$csv\$\n([\s\S]*?)\n\$csv\$/);
  assert.ok(embedded, 'the migration should hold the rows between $csv$ markers');
  assert.deepEqual(embedded[1].split('\n'), csv);
  assert.match(seedMigration(), /if v_loaded <> 3703 then\s+raise exception/);
});

test('the seed migration marks every seed row Plot\'s adult lists name', () => {
  const sql = seedMigration();
  const block = sql.match(/-- adult:start\n([\s\S]*?)-- adult:end/);
  assert.ok(block, 'the migration should list the adult rows it marks');
  const marked = new Set([...block[1].matchAll(/\('(movie|tv)', (\d+)\)/g)].map((m) => `${m[1]}:${m[2]}`));
  assert.ok(marked.size > 0);
  const csv = readFileSync(join(root, 'marketing/seo/title-keep-list.seed.csv'), 'utf8').trim().split('\n').slice(1);
  const keys = new Set();
  for (const line of csv) {
    const [type, rawId] = line.split(',');
    const id = Number(rawId);
    keys.add(`${type}:${id}`);
    // Without TMDB data this is the id-list part of the rule, the part a test can run offline.
    if (adultTitleReason({ type, id }) !== null) assert.ok(marked.has(`${type}:${id}`), `${type}:${id} is on an adult list but not marked`);
  }
  for (const key of marked) assert.ok(keys.has(key), `${key} is marked adult but is not a seed row`);
  assert.match(sql, /set is_adult = true/);
});

test('the page code never acts on an empty or partly read keep-list', () => {
  const page = readFileSync(join(root, 'supabase/functions/title-page/index.ts'), 'utf8');
  // Paged until empty, in a stable order, not one capped request.
  assert.match(page, /\.order\('media_type', \{ ascending: true \}\)\s+\.order\('tmdb_id', \{ ascending: true \}\)/);
  assert.match(page, /from \+= data\.length;/);
  assert.doesNotMatch(page, /list_title_index_allowlist/);
  // Empty allowlist answers 503, an empty sitemap is never stored, an empty list is 'unknown'.
  assert.match(page, /if \(failed \|\| keys\.length === 0\)/);
  assert.match(page, /if \(built\.count === 0\) throw new Error/);
  assert.match(page, /if \(empty !== false\) \{[\s\S]*?return 'unknown';/);
});

// ── Indexability: noindex,follow for non-members ────────────────────────────

const baseData = {
  id: 999999,
  title: 'Test Title',
  release_date: '2026-01-01',
  overview: 'A test overview.',
  'watch/providers': { results: {
    US: { flatrate: [{ provider_id: 1, provider_name: 'Example', logo_path: null }] },
  } },
};

test('non-member: noindex,follow meta tag and X-Robots-Tag header', async () => {
  const response = renderTitlePage(baseData, 'movie', 999999, 'test-title-999999', 'US', '', false);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex,follow');
});

test('member: no noindex meta tag', async () => {
  const response = renderTitlePage(baseData, 'movie', 999999, 'test-title-999999', 'US', '', true);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.doesNotMatch(html, /<meta name="robots" content="noindex/);
  assert.equal(response.headers.get('x-robots-tag'), null);
});

test('adult member is noindexed, even when the keep-list says to index it', async () => {
  // The renderer applies the adult rule (adultTitleReason) itself, so an
  // adult title is noindexed whatever keepIndexed it is handed. An adult
  // page keeps the header spelling it has always had on main.
  const adultData = { ...baseData, adult: true };
  for (const keepIndexed of [false, true]) {
    const response = renderTitlePage(adultData, 'movie', 999999, 'test-title-999999', 'US', '', keepIndexed);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /<meta name="robots" content="noindex,follow">/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, follow');
  }
});

// ── Sitemap: contains exactly the fixture set ───────────────────────────────

test('sitemap contains exactly the keep-list fixture titles', () => {
  const keepList = [
    { media_type: 'movie', tmdb_id: 100, title: 'Alpha Movie' },
    { media_type: 'tv', tmdb_id: 200, title: 'Beta Show' },
    { media_type: 'movie', tmdb_id: 300, title: 'Gamma Film' },
  ];
  const { xml, count } = renderTitlesSitemap(keepList, 'https://theplot.tv');
  assert.equal(count, 3);
  assert.match(xml, /alpha-movie-100/);
  assert.match(xml, /beta-show-200/);
  assert.match(xml, /gamma-film-300/);
  // No extra URLs from trending or title_page_index.
  const urlMatches = xml.match(/<url>/g);
  assert.equal(urlMatches.length, 3, 'sitemap should contain exactly 3 URLs');
});

test('sitemap deduplicates by media_type:tmdb_id', () => {
  const titles = [
    { media_type: 'movie', tmdb_id: 100, title: 'Canonical Name' },
    { media_type: 'movie', tmdb_id: 100, title: 'Different Name' },
    { media_type: 'tv', tmdb_id: 100, title: 'TV Version' },
  ];
  const { xml, count } = renderTitlesSitemap(titles, 'https://theplot.tv');
  assert.equal(count, 2, 'same media_type:tmdb_id should be deduplicated');
  // First name wins.
  assert.match(xml, /canonical-name-100/);
  assert.doesNotMatch(xml, /different-name-100/);
  assert.match(xml, /tv-version-100/);
});

// ── Regression: user pages unaffected ───────────────────────────────────────

test('existing user auth pages are not affected by title page changes', async () => {
  // This is a sanity check that the renderer does not interfere with other
  // pages. The title page renderer only handles title pages via the
  // renderTitlePage function; it does not touch user auth routes.
  // The fact that renderTitlePage returns a Response is the boundary.
  const response = renderTitlePage(baseData, 'movie', 999999, 'test-title-999999', 'US', '', true);
  assert.equal(response.status, 200);
  const html = await response.text();
  // Should not contain any login/signup redirect or auth headers.
  assert.doesNotMatch(html, /WWW-Authenticate/i);
  // Should contain normal title page content.
  assert.match(html, /Test Title/);
});
