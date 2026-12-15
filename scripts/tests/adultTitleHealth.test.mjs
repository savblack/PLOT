import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseSitemap, hasNoindexMeta, hasNoindexHeader,
  classifySitemapResponse, refusedByEdge, readSitemap, SITEMAP_URL, UPSTREAM_SITEMAP_URL,
} from '../adult-title-health.mjs';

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

// ── Reading the sitemap: "could not read it" is never "adult titles found" ──
// #1868: ten scheduled runs got HTTP 403 from Cloudflare, read nothing, and
// were each reported as adult-flagged titles in the sitemap.

const SITEMAP_XML = '<urlset><url><loc>https://theplot.tv/movie/a-normal-film-123</loc></url></urlset>';
const EMPTY_XML = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';

const reply = (status, body, headers = {}) => new Response(body, { status, headers });
const challenge = () => reply(403, '<html>Just a moment...</html>', { 'cf-mitigated': 'challenge' });

/** A fetch that answers from a queue per URL and records what was asked. */
function fakeFetch(answers) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers || {} });
    const queue = answers[String(url)] || [];
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (!next) throw new Error('unexpected fetch');
    if (next instanceof Error) throw next;
    return next.clone();
  };
  return { fetchImpl, calls };
}

test('a Cloudflare challenge is a refusal, with or without the cf-mitigated header', () => {
  assert.equal(refusedByEdge(403, { fromPlot: false, mitigated: 'challenge' }), true);
  assert.equal(refusedByEdge(403, { fromPlot: false, mitigated: null }), true);
  assert.equal(refusedByEdge(429, { fromPlot: false, mitigated: null }), true);
  // A 403 that Plot itself sent (it carries X-Plot-Cache) is a real answer.
  assert.equal(refusedByEdge(403, { fromPlot: true, mitigated: null }), false);
  assert.equal(refusedByEdge(200, { fromPlot: true, mitigated: null }), false);
});

test('classifySitemapResponse reads a good sitemap', () => {
  const verdict = classifySitemapResponse(200, SITEMAP_XML, { fromPlot: true, mitigated: null });
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.entries.map((entry) => entry.tmdb_id), [123]);
});

test('classifySitemapResponse marks a 403 challenge as blocked, not as a result', () => {
  const verdict = classifySitemapResponse(403, 'Just a moment...', { fromPlot: false, mitigated: 'challenge' });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.blocked, true);
  assert.match(verdict.reason, /Cloudflare turned the checker away \(HTTP 403/);
});

test('an empty sitemap is unreadable, never "all 0 titles clean"', () => {
  const verdict = classifySitemapResponse(200, EMPTY_XML, { fromPlot: true, mitigated: null });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.blocked, false);
  assert.match(verdict.reason, /no title URLs/);
});

test('readSitemap retries a refusal and reads the page once it is let through', async () => {
  const { fetchImpl, calls } = fakeFetch({
    [SITEMAP_URL]: [challenge(), challenge(), reply(200, SITEMAP_XML, { 'x-plot-cache': 'hit' })],
  });
  const waits = [];
  const result = await readSitemap({ fetchImpl, attempts: 4, waitMs: 60_000, sleep: async (ms) => { waits.push(ms); } });
  assert.equal(result.source, SITEMAP_URL);
  assert.deepEqual(result.entries.map((entry) => entry.tmdb_id), [123]);
  assert.equal(calls.length, 3);
  assert.deepEqual(waits, [60_000, 60_000]);
  assert.ok(calls.every((call) => call.headers['user-agent']), 'every request names the checker');
});

test('readSitemap falls back to the Edge Function when theplot.tv refuses every attempt', async () => {
  const { fetchImpl, calls } = fakeFetch({
    [SITEMAP_URL]: [challenge()],
    [UPSTREAM_SITEMAP_URL]: [reply(200, SITEMAP_XML)],
  });
  const result = await readSitemap({ fetchImpl, attempts: 3, waitMs: 0, sleep: async () => {} });
  assert.deepEqual(result.entries.map((entry) => entry.tmdb_id), [123]);
  assert.match(result.source, /Edge Function/);
  assert.deepEqual(calls.map((call) => call.url), [SITEMAP_URL, SITEMAP_URL, SITEMAP_URL, UPSTREAM_SITEMAP_URL]);
  assert.ok(calls[3].headers.apikey, 'the Edge Function is asked with the publishable key');
});

test('readSitemap reports no entries when nothing could be read, and never throws', async () => {
  const { fetchImpl } = fakeFetch({
    [SITEMAP_URL]: [challenge()],
    [UPSTREAM_SITEMAP_URL]: [new Error('connect ETIMEDOUT')],
  });
  const result = await readSitemap({ fetchImpl, attempts: 2, waitMs: 0, sleep: async () => {} });
  assert.equal(result.entries, null);
  assert.match(result.reason, /Cloudflare turned the checker away/);
  assert.match(result.reason, /ETIMEDOUT/);
});

// The whole script, end to end, with fetch replaced through --import: the
// exit code and the `state` output are what the workflow branches on.
const SCRIPT = fileURLToPath(new URL('../adult-title-health.mjs', import.meta.url));

function runLive(mockSource) {
  const dir = mkdtempSync(join(tmpdir(), 'adult-health-'));
  const mock = join(dir, 'mock-fetch.mjs');
  const output = join(dir, 'github-output');
  writeFileSync(mock, mockSource);
  writeFileSync(output, '');
  const run = spawnSync(process.execPath, ['--import', mock, SCRIPT, '--live'], {
    encoding: 'utf8',
    env: { ...process.env, TMDB_API_KEY: 'test-key', GITHUB_OUTPUT: output, ADULT_HEALTH_ATTEMPTS: '2', ADULT_HEALTH_WAIT_MS: '0' },
  });
  return { status: run.status, log: run.stdout + run.stderr, output: readFileSync(output, 'utf8') };
}

const MOCK_HEAD = `
const sitemap = ${JSON.stringify(SITEMAP_XML)};
const tmdb = (keywords) => new Response(JSON.stringify({ id: 123, title: 'A Normal Film', adult: false, keywords: { keywords } }), { status: 200 });
`;

test('--live exits 2 with state=unreadable when the sitemap cannot be read (the #1868 false alarm)', () => {
  const run = runLive(`${MOCK_HEAD}
globalThis.fetch = async () => new Response('Just a moment...', { status: 403, headers: { 'cf-mitigated': 'challenge' } });
`);
  assert.equal(run.status, 2, run.log);
  assert.equal(run.output, 'state=unreadable\n');
  assert.match(run.log, /This is not a finding/);
  assert.doesNotMatch(run.log, /adult title\(s\) found/);
});

test('--live exits 1 with state=found when a listed title is flagged', () => {
  const run = runLive(`${MOCK_HEAD}
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('sitemap')) return new Response(sitemap, { status: 200, headers: { 'x-plot-cache': 'hit' } });
  if (u.includes('api.themoviedb.org')) return tmdb([{ id: 1, name: 'hentai' }]);
  return new Response('<meta name="robots" content="noindex,follow">', { status: 200, headers: { 'x-plot-cache': 'hit', 'x-robots-tag': 'noindex, follow' } });
};
`);
  assert.equal(run.status, 1, run.log);
  assert.equal(run.output, 'state=found\n');
  assert.match(run.log, /1 adult title\(s\) found in sitemap/);
  assert.match(run.log, /\[tmdb_keyword\]/);
});

test('--live exits 0 with state=clean when no listed title is flagged', () => {
  const run = runLive(`${MOCK_HEAD}
globalThis.fetch = async (url) => String(url).includes('sitemap')
  ? new Response(sitemap, { status: 200, headers: { 'x-plot-cache': 'hit' } })
  : tmdb([]);
`);
  assert.equal(run.status, 0, run.log);
  assert.equal(run.output, 'state=clean\n');
  assert.match(run.log, /All 1 titles clean/);
});

test('--live is unreadable, not found, when TMDB lookups mostly fail', () => {
  const run = runLive(`${MOCK_HEAD}
globalThis.fetch = async (url) => String(url).includes('sitemap')
  ? new Response(sitemap, { status: 200, headers: { 'x-plot-cache': 'hit' } })
  : new Response('{}', { status: 401 });
`);
  assert.equal(run.status, 2, run.log);
  assert.equal(run.output, 'state=unreadable\n');
});
