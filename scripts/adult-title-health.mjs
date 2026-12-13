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
 */
import { adultTitleReason, tmdbKeywordNames, ADULT_TITLE_DENYLIST, ADULT_TITLE_ALLOW } from '../supabase/functions/_shared/adultTitles.js';
import { renderTitlesSitemap } from '../supabase/functions/_shared/titleSitemap.js';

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

async function runLive() {
  const key = process.env.TMDB_API_KEY;
  if (!key) {
    console.error('TMDB_API_KEY is required for --live mode.');
    process.exit(1);
  }

  // 1. Fetch the production sitemap
  console.log('Fetching sitemap...');
  const sitemapRes = await fetch('https://theplot.tv/sitemap-titles.xml');
  if (!sitemapRes.ok) {
    console.error(`Failed to fetch sitemap: ${sitemapRes.status}`);
    process.exit(1);
  }
  const xml = await sitemapRes.text();
  const entries = parseSitemap(xml);
  console.log(`Parsed ${entries.length} titles from sitemap.`);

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
    console.error(`Too many TMDB lookup errors: ${errorCount}/${entries.length} (${(errorPct * 100).toFixed(1)}%)`);
    process.exit(1);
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
        const pageRes = await fetch(t.url, { redirect: 'follow' });
        const html = await pageRes.text();
        const hasMetaTag = hasNoindexMeta(html);
        const hasHeader = hasNoindexHeader(pageRes.headers.get('x-robots-tag'));
        if (!hasMetaTag) console.error(`  MISSING noindex meta: ${t.url}`);
        if (!hasHeader) console.error(`  MISSING X-Robots-Tag: ${t.url}`);
        if (hasMetaTag && hasHeader) console.log(`  OK (noindex present): ${t.url}`);
      } catch (err) {
        console.error(`  Could not fetch ${t.url}: ${err.message}`);
      }
    }

    console.error(`\nFAILED: ${offending.length} adult title(s) in sitemap.`);
    process.exit(1);
  }

  console.log(`All ${entries.length} titles clean. ${errorCount} lookup error(s) within threshold.`);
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
