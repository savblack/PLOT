#!/usr/bin/env node
/**
 * Adult title health check.
 *
 * --offline  (CI, no network): asserts denylist entries render noindex in both
 *            HTML and X-Robots-Tag header, and are absent from a rendered sitemap.
 *
 * --live     (scheduled): fetches the production sitemap, looks up every title
 *            in TMDB (adult flag + keywords), and fails if any adult title is still in the sitemap or
 *            missing noindex on a sample of flagged pages.
 *
 * --live ends in one of three states, and they must not be confused:
 *   clean       exit 0  the sitemap was read and no title is flagged
 *   found       exit 1  the sitemap was read and flagged titles are listed
 *   unreadable  exit 2  the check could not do its job (sitemap not readable,
 *                       or too many TMDB lookups failed). It says nothing about
 *                       the sitemap either way.
 * WHY: from 4 to 13 Dec 2026 every scheduled run got HTTP 403 from Cloudflare
 * (it challenges GitHub's runners, as scripts/lib/whatsOnHealth.mjs already knew),
 * exited 1, and the workflow reported "adult-flagged titles found" ten times
 * (#1868) without ever having read the sitemap. The state is written to
 * GITHUB_OUTPUT so the workflow raises that issue for `found` only.
 */
import { appendFileSync } from 'node:fs';
import { adultTitleReason, tmdbKeywordNames, ADULT_TITLE_DENYLIST, ADULT_TITLE_ALLOW } from '../supabase/functions/_shared/adultTitles.js';
import { renderTitlesSitemap } from '../supabase/functions/_shared/titleSitemap.js';
import { SUPABASE_FN, AUTH_HEADERS } from '../apps/website/functions/_lib/proxy.js';

// ── Pure helpers (exported for testing) ──────────────────────────────────

/**
 * Parse sitemap XML into an array of { url, type, tmdb_id }.
 * @param {string} xml
 * @returns {{ url: string, type: string, tmdb_id: number }[]}
 */
export function parseSitemap(xml) {
  const entries = [];
  const locRe = /<loc>(.*?)<\/loc>/g;
  let m;
  while ((m = locRe.exec(xml)) !== null) {
    const url = m[1];
    const pathMatch = url.match(/\/(movie|tv)\/[^/]*?(\d+)$/);
    if (!pathMatch) continue;
    entries.push({ url, type: pathMatch[1], tmdb_id: Number(pathMatch[2]) });
  }
  return entries;
}

/**
 * Check if HTML contains a noindex robots meta tag.
 * @param {string} html
 * @returns {boolean}
 */
export function hasNoindexMeta(html) {
  return /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex[^"']*["']/i.test(html);
}

/**
 * Check if a header value contains noindex.
 * @param {string | null} headerValue
 * @returns {boolean}
 */
export function hasNoindexHeader(headerValue) {
  return headerValue != null && /noindex/i.test(headerValue);
}

// ── Reading the sitemap (exported for testing) ───────────────────────────

export const SITEMAP_URL = 'https://theplot.tv/sitemap-titles.xml';
// The Edge Function theplot.tv proxies for that URL (apps/website/functions/sitemap-titles.xml.js).
export const UPSTREAM_SITEMAP_URL = `${SUPABASE_FN}/title-page?sitemap=1`;
const CHECKER_UA = 'plot-adult-title-health-check';

// Statuses Cloudflare uses when it turns a client away. Every response Plot's
// own Pages Functions send carries X-Plot-Cache (apps/website/functions/_lib/edgeCache.js),
// so one of these without that header, or any response with cf-mitigated, is
// Cloudflare refusing the checker. Same rule as scripts/lib/whatsOnHealth.mjs.
const EDGE_REFUSALS = new Set([403, 429]);

/**
 * Whether a response is Cloudflare refusing the checker rather than Plot answering.
 * @param {number} status
 * @param {{ fromPlot?: boolean, mitigated?: string | null }} [edge]
 */
export function refusedByEdge(status, edge = { fromPlot: true }) {
  return Boolean(edge.mitigated) || (EDGE_REFUSALS.has(status) && !edge.fromPlot);
}

/**
 * Reduce a sitemap response to a verdict. An empty sitemap is never "clean":
 * the Pages proxy answers an empty 200 urlset when its upstream fetch fails
 * (apps/website/functions/_lib/sitemap.js), and zero URLs would otherwise pass
 * as "all 0 titles clean" and close the alarm.
 *
 * @param {number} status
 * @param {string} body
 * @param {{ fromPlot?: boolean, mitigated?: string | null }} [edge]
 * @returns {{ ok: true, entries: { url: string, type: string, tmdb_id: number }[] } | { ok: false, blocked: boolean, reason: string }}
 */
export function classifySitemapResponse(status, body, edge = { fromPlot: true }) {
  if (refusedByEdge(status, edge)) {
    const how = edge.mitigated ? `cf-mitigated: ${edge.mitigated}` : 'no X-Plot-Cache';
    return { ok: false, blocked: true, reason: `Cloudflare turned the checker away (HTTP ${status}, ${how})` };
  }
  if (status !== 200) return { ok: false, blocked: false, reason: `HTTP ${status}` };
  const entries = parseSitemap(String(body || ''));
  if (entries.length === 0) return { ok: false, blocked: false, reason: 'HTTP 200 but no title URLs in the response' };
  return { ok: true, entries };
}

/**
 * Read the title sitemap the way a crawler does, retrying a refusal. If
 * theplot.tv never yields a readable sitemap, read the same document from the
 * Edge Function behind it, so a Cloudflare block cannot leave the check blind.
 * Never throws.
 *
 * @param {{ fetchImpl?: typeof fetch, attempts?: number, waitMs?: number, sleep?: (ms: number) => Promise<unknown>, log?: (line: string) => void }} [options]
 * @returns {Promise<{ entries: { url: string, type: string, tmdb_id: number }[], source: string } | { entries: null, reason: string }>}
 */
export async function readSitemap(options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const attempts = Math.max(1, options.attempts ?? 4);
  const waitMs = Math.max(0, options.waitMs ?? 60_000);
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const log = options.log || (() => {});

  const attempt = async (url, headers, viaEdge) => {
    try {
      const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(60_000) });
      const edge = viaEdge
        ? { fromPlot: res.headers.get('x-plot-cache') !== null, mitigated: res.headers.get('cf-mitigated') }
        : { fromPlot: true };
      return classifySitemapResponse(res.status, await res.text(), edge);
    } catch (err) {
      return { ok: false, blocked: false, reason: `request failed: ${err?.message || err}` };
    }
  };

  let last;
  for (let i = 1; i <= attempts; i++) {
    last = await attempt(SITEMAP_URL, { 'user-agent': CHECKER_UA }, true);
    log(`sitemap attempt ${i}/${attempts}: ${last.ok ? `ok, ${last.entries.length} titles` : last.reason}`);
    if (last.ok) return { entries: last.entries, source: SITEMAP_URL };
    if (i < attempts) await sleep(waitMs);
  }

  const upstream = await attempt(UPSTREAM_SITEMAP_URL, { 'user-agent': CHECKER_UA, accept: 'application/xml', ...AUTH_HEADERS }, false);
  log(`sitemap from the Edge Function: ${upstream.ok ? `ok, ${upstream.entries.length} titles` : upstream.reason}`);
  if (upstream.ok) return { entries: upstream.entries, source: 'the title-page Edge Function (theplot.tv was not readable)' };
  return { entries: null, reason: `theplot.tv: ${last.reason}; Edge Function: ${upstream.reason}` };
}

// ── Offline mode ─────────────────────────────────────────────────────────

async function runOffline() {
  const { renderTitlePage } = await import('../apps/website/functions/_lib/titleRenderer.generated.js');
  let failures = 0;

  // Check each denylist entry renders with noindex
  for (const key of ADULT_TITLE_DENYLIST) {
    const [type, idStr] = key.split(':');
    const id = Number(idStr);
    const data = { id, title: 'Denylisted Title', name: 'Denylisted Title', adult: false };
    const response = renderTitlePage(data, type, id, `denylisted-title-${id}`, 'US', '');
    const html = await response.text();

    if (!hasNoindexMeta(html)) {
      console.error(`FAIL: denylist entry ${key} missing noindex meta in HTML`);
      failures++;
    }
    if (!hasNoindexHeader(response.headers.get('x-robots-tag'))) {
      console.error(`FAIL: denylist entry ${key} missing X-Robots-Tag header`);
      failures++;
    }
  }

  // Check TMDB adult=true renders noindex
  const adultData = { id: 999999, title: 'Adult Movie', name: 'Adult Movie', adult: true };
  const adultResponse = renderTitlePage(adultData, 'movie', 999999, 'adult-movie-999999', 'US', '');
  const adultHtml = await adultResponse.text();
  if (!hasNoindexMeta(adultHtml)) {
    console.error('FAIL: TMDB adult=true fixture missing noindex meta');
    failures++;
  }
  if (!hasNoindexHeader(adultResponse.headers.get('x-robots-tag'))) {
    console.error('FAIL: TMDB adult=true fixture missing X-Robots-Tag');
    failures++;
  }

  // Check a TMDB explicit keyword renders noindex (no title words involved)
  const keywordData = { id: 888888, title: 'Plain Title', name: 'Plain Title', adult: false, keywords: { keywords: [{ id: 1, name: 'hentai' }] } };
  const keywordResponse = renderTitlePage(keywordData, 'movie', 888888, 'plain-title-888888', 'US', '');
  const keywordHtml = await keywordResponse.text();
  if (!hasNoindexMeta(keywordHtml)) {
    console.error('FAIL: TMDB-keyword fixture missing noindex meta');
    failures++;
  }
  if (!hasNoindexHeader(keywordResponse.headers.get('x-robots-tag'))) {
    console.error('FAIL: TMDB-keyword fixture missing X-Robots-Tag');
    failures++;
  }

  // Title words alone never hide a page; an allow-listed title with an explicit keyword stays indexable
  const wordsData = { id: 777777, title: 'Zack and Miri Make a Porno', name: 'Zack and Miri Make a Porno', adult: false, keywords: { keywords: [] } };
  // `true` puts the fixture on the keep-list, so only the adult rule can make it noindex.
  const wordsResponse = renderTitlePage(wordsData, 'movie', 777777, 'zack-and-miri-make-a-porno-777777', 'US', '', true);
  if (hasNoindexMeta(await wordsResponse.text()) || hasNoindexHeader(wordsResponse.headers.get('x-robots-tag'))) {
    console.error('FAIL: title words alone made a page noindex');
    failures++;
  }
  for (const key of ADULT_TITLE_ALLOW) {
    const [type, idStr] = key.split(':');
    const id = Number(idStr);
    const data = { id, title: 'Allowed Title', name: 'Allowed Title', adult: false, keywords: { keywords: [{ id: 1, name: 'softcore' }] } };
    const response = renderTitlePage(data, type, id, `allowed-title-${id}`, 'US', '', true);
    if (hasNoindexMeta(await response.text()) || hasNoindexHeader(response.headers.get('x-robots-tag'))) {
      console.error(`FAIL: allow-listed ${key} rendered noindex`);
      failures++;
    }
  }

  // Check denylist entries are absent from a rendered sitemap
  if (ADULT_TITLE_DENYLIST.size > 0) {
    const titles = [...ADULT_TITLE_DENYLIST].map((key) => {
      const [type, idStr] = key.split(':');
      return { media_type: type, tmdb_id: Number(idStr), title: 'Denylisted Title' };
    });
    // Add a normal title so the sitemap is not empty
    titles.push({ media_type: 'movie', tmdb_id: 1, title: 'Normal Movie' });
    const { xml, count } = renderTitlesSitemap(titles);
    for (const key of ADULT_TITLE_DENYLIST) {
      const [, idStr] = key.split(':');
      if (xml.includes(`-${idStr}</loc>`)) {
        console.error(`FAIL: denylist entry ${key} still appears in sitemap`);
        failures++;
      }
    }
    // Count should exclude denylist entries
    if (count !== 1) {
      console.error(`FAIL: sitemap count is ${count}, expected 1 (only the normal title)`);
      failures++;
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} offline check(s) failed.`);
    process.exit(1);
  }
  console.log('Offline checks passed.');
}

// ── Live mode ────────────────────────────────────────────────────────────

/**
 * Record the verdict for the workflow, say why, and exit.
 * @param {'clean' | 'found' | 'unreadable'} state
 * @param {string} message
 * @returns {never}
 */
function finish(state, message) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `state=${state}\n`);
  if (state === 'unreadable') {
    console.error(`UNREADABLE: ${message}`);
    console.error('The check could not run. This is not a finding: no adult title was found, and none was ruled out.');
    console.log(`::error title=Adult title check could not run::${message}`);
    process.exit(2);
  }
  if (state === 'found') {
    console.error(`\nFAILED: ${message}`);
    process.exit(1);
  }
  console.log(message);
  process.exit(0);
}

async function runLive() {
  const key = process.env.TMDB_API_KEY;
  if (!key) finish('unreadable', 'TMDB_API_KEY is required for --live mode.');

  // 1. Fetch the production sitemap
  console.log('Fetching sitemap...');
  const sitemap = await readSitemap({
    attempts: Number(process.env.ADULT_HEALTH_ATTEMPTS) || undefined,
    waitMs: process.env.ADULT_HEALTH_WAIT_MS != null ? Number(process.env.ADULT_HEALTH_WAIT_MS) : undefined,
    log: (line) => console.log(line),
  });
  if (!sitemap.entries) finish('unreadable', `could not read the title sitemap (${sitemap.reason})`);
  const entries = sitemap.entries;
  console.log(`Parsed ${entries.length} titles from sitemap (read from ${sitemap.source}).`);

  // 2. Look up every title in TMDB with concurrency and retry
  const CONCURRENCY = 16;
  let errorCount = 0;
  const offending = [];

  const queue = [...entries];
  let idx = 0;

  async function worker() {
    while (idx < queue.length) {
      const i = idx++;
      const entry = queue[i];
      let data;
      let retries = 0;
      while (retries < 3) {
        try {
          const url = `https://api.themoviedb.org/3/${entry.type}/${entry.tmdb_id}?api_key=${key}&language=en-US&append_to_response=keywords`;
          const res = await fetch(url);
          if (res.status === 429) {
            const wait = Number(res.headers.get('retry-after') || '2') * 1000;
            await new Promise((r) => setTimeout(r, wait));
            retries++;
            continue;
          }
          if (res.status >= 500) {
            await new Promise((r) => setTimeout(r, 1000 * (retries + 1)));
            retries++;
            continue;
          }
          if (res.status === 404) {
            // Title removed from TMDB; not an adult issue
            break;
          }
          if (!res.ok) {
            errorCount++;
            break;
          }
          data = await res.json();
          break;
        } catch {
          retries++;
          await new Promise((r) => setTimeout(r, 1000 * retries));
        }
      }
      if (!data && retries >= 3) {
        errorCount++;
        continue;
      }
      if (!data) continue;

      const title = data.title || data.name || '';
      const reason = adultTitleReason({ type: entry.type, id: entry.tmdb_id, adult: data.adult, keywords: tmdbKeywordNames(data) });
      if (reason) {
        offending.push({ url: entry.url, type: entry.type, id: entry.tmdb_id, title, reason });
      }
    }
  }

  const workers = Array.from({ length: CONCURRENCY }, () => worker());
  await Promise.all(workers);

  // 3. Check error threshold
  const errorPct = entries.length > 0 ? errorCount / entries.length : 0;
  if (errorPct > 0.01) {
    finish('unreadable', `too many TMDB lookup errors: ${errorCount}/${entries.length} (${(errorPct * 100).toFixed(1)}%)`);
  }

  // 4. Report offending titles
  if (offending.length > 0) {
    console.error(`\n${offending.length} adult title(s) found in sitemap:\n`);
    for (const t of offending) {
      console.error(`  ${t.url}  [${t.reason}] "${t.title}"`);
    }

    // 5. Sample up to 20 flagged URLs to confirm noindex
    const sample = offending.slice(0, 20);
    console.log(`\nChecking noindex on ${sample.length} flagged page(s)...`);
    for (const t of sample) {
      try {
        const pageRes = await fetch(t.url, { redirect: 'follow', headers: { 'user-agent': CHECKER_UA } });
        const html = await pageRes.text();
        // A refused request carries no page, so it cannot show a missing noindex.
        if (refusedByEdge(pageRes.status, { fromPlot: pageRes.headers.get('x-plot-cache') !== null, mitigated: pageRes.headers.get('cf-mitigated') })) {
          console.log(`  Not checked (Cloudflare turned the checker away, HTTP ${pageRes.status}): ${t.url}`);
          continue;
        }
        const hasMetaTag = hasNoindexMeta(html);
        const hasHeader = hasNoindexHeader(pageRes.headers.get('x-robots-tag'));
        if (!hasMetaTag) console.error(`  MISSING noindex meta: ${t.url}`);
        if (!hasHeader) console.error(`  MISSING X-Robots-Tag: ${t.url}`);
        if (hasMetaTag && hasHeader) console.log(`  OK (noindex present): ${t.url}`);
      } catch (err) {
        console.error(`  Could not fetch ${t.url}: ${err.message}`);
      }
    }

    finish('found', `${offending.length} adult title(s) in sitemap.`);
  }

  finish('clean', `All ${entries.length} titles clean. ${errorCount} lookup error(s) within threshold.`);
}

// ── Entry point (skipped when imported for testing) ──────────────────────

import { fileURLToPath } from 'node:url';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv.includes('--live') ? 'live' : process.argv.includes('--offline') ? 'offline' : null;
  if (!mode) {
    console.error('Usage: node scripts/adult-title-health.mjs --offline | --live');
    process.exit(1);
  }

  if (mode === 'offline') {
    await runOffline();
  } else {
    await runLive();
  }
}
