// Server-side work for features hidden by the pivot switches
// (packages/core/features.js). The apps hide the feature; these check that the
// server stops serving or scheduling it too, and that it comes back with the
// switch. See docs/ops/pivot-cut-flags.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { onRequest as profilePage, handleProfilePage } from '../../../../functions/u/[username].js';
import { onRequest as profileSitemap, handleProfileSitemap } from '../../../../functions/sitemap-profiles.xml.js';
import { PUBLIC_PROFILES_ENABLED } from '../../../../packages/core/features.js';

const SHELL = '<html><head><title>plot</title></head><body><div id="root"></div></body></html>';

async function withFetch(handler, run) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  };
  try { await run(calls); } finally { globalThis.fetch = realFetch; }
}

const publicCard = { id: 'test-owner', username: 'sam', display_name: 'Sam', is_public: true, profile_sections: null };
const profileRequest = () => ({ request: new Request('https://app.theplot.tv/u/sam'), params: { username: 'sam' } });
const sitemapRequest = () => ({ request: new Request('https://app.theplot.tv/sitemap-profiles.xml') });

function supabase(url) {
  if (url.endsWith('/index.html')) return new Response(SHELL);
  if (url.includes('/rpc/get_profile_card')) return Response.json([publicCard]);
  if (url.includes('/rpc/get_follow_counts')) return Response.json([{ followers: 1 }]);
  if (url.includes('/public_profiles?')) return Response.json([{ username: 'sam' }]);
  return Response.json([]);
}

test('public profiles are back on (28 Dec 2026), so the server follows the switch', () => {
  assert.equal(PUBLIC_PROFILES_ENABLED, true);
});

test('by default the profile page renders its snapshot and the sitemap lists public profiles', async () => {
  await withFetch(supabase, async () => {
    const html = await (await profilePage(profileRequest())).text();
    assert.match(html, /seo-snapshot/);
    assert.doesNotMatch(html, /noindex/);
    const xml = await (await profileSitemap(sitemapRequest())).text();
    assert.match(xml, /<loc>https:\/\/app\.theplot\.tv\/u\/sam<\/loc>/);
  });
});

test('hidden: a public profile is served as the plain noindex shell and Supabase is not asked', async () => {
  await withFetch(supabase, async (calls) => {
    const response = await handleProfilePage(profileRequest(), { profilesEnabled: false });
    const html = await response.text();
    assert.equal(response.status, 200, 'an old shared link still opens Plot');
    assert.match(html, /<meta name="robots" content="noindex"\/>/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(html, /seo-snapshot|ProfilePage|Sam/);
    assert.deepEqual(calls.filter(url => url.includes('supabase.co')), []);
  });
});

test('shown: the same profile renders its snapshot again', async () => {
  await withFetch(supabase, async () => {
    const response = await handleProfilePage(profileRequest(), { profilesEnabled: true });
    const html = await response.text();
    assert.match(html, /seo-snapshot/);
    assert.doesNotMatch(html, /noindex/);
    assert.equal(response.headers.get('x-robots-tag'), null);
  });
});

test('hidden: the profile sitemap lists nobody and Supabase is not asked', async () => {
  await withFetch(supabase, async (calls) => {
    const response = await handleProfileSitemap(sitemapRequest(), { profilesEnabled: false });
    const xml = await response.text();
    assert.equal(response.status, 200, 'robots.txt and sitemap.xml still point here');
    assert.match(xml, /<urlset[^>]*>\s*<\/urlset>/);
    assert.doesNotMatch(xml, /<loc>/);
    assert.deepEqual(calls, []);
  });
});

test('shown: the profile sitemap lists public profiles again', async () => {
  await withFetch(supabase, async () => {
    const xml = await (await handleProfileSitemap(sitemapRequest(), { profilesEnabled: true })).text();
    assert.match(xml, /<loc>https:\/\/app\.theplot\.tv\/u\/sam<\/loc>/);
  });
});

// The three pg_cron jobs for hidden features are paused, never removed, so a
// switch can bring each one back. A later edit that unschedules or drops
// instead would not be reversible the same way. (alert-email-delivery was
// removed for good on 22 Dec 2026, by 20261222100200, after its option was
// deleted from the apps. The two premium-alerts jobs are still only paused.)
test('the hidden-feature jobs are paused, not removed', () => {
  const sql = readFileSync(join(import.meta.dirname, '../../../../supabase/migrations/20261204140000_pause_hidden_feature_jobs.sql'), 'utf8');
  const code = sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
  for (const job of ['premium-alerts-people', 'premium-alerts-seasons', 'alert-email-delivery']) {
    assert.ok(code.includes(`'${job}'`), `${job} is paused`);
  }
  assert.match(code, /cron\.alter_job\(job_id := job\.jobid, active := false\)/);
  assert.doesNotMatch(code, /cron\.unschedule|cron\.schedule|\bdrop\b|\bdelete\b/i);
  // The free alerts people still see must not be in the list.
  for (const kept of ['new-episode-notifications', 'movie-release-notifications', 'streaming-arrival-alerts', 'episode-drop-alerts', 'send-push', 'push-receipts', 'smart-list-digest', 'refresh-premium-badges', 'plot-import-worker']) {
    assert.ok(!code.includes(`'${kept}'`), `${kept} keeps running`);
  }
});
