#!/usr/bin/env node
// Seed public.title_keep_list from the committed CSV.
//
// Default is DRY-RUN: reads the CSV, prints counts, writes nothing.
// Pass --apply to write via the service-role RPC (needs SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in .env or environment). Pass --check-adult to
// look up each title in TMDB and mark is_adult (read-only TMDB, never run
// --apply yourself).
//
// Optional: --min-tier-b-impressions <N> drops Tier B rows with fewer than N
// google_impressions_aug1_nov14 from the import (default: off, all Tier B kept).
//
// Usage:
//   node scripts/seed-title-keep-list.mjs
//   node scripts/seed-title-keep-list.mjs --min-tier-b-impressions 20
//   node scripts/seed-title-keep-list.mjs --check-adult
//   node scripts/seed-title-keep-list.mjs --apply

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSV_PATH = join(root, 'marketing/seo/title-keep-list.seed.csv');

const APPLY = process.argv.includes('--apply');
const CHECK_ADULT = process.argv.includes('--check-adult');
const minTierBIdx = process.argv.indexOf('--min-tier-b-impressions');
const MIN_TIER_B_IMPRESSIONS = minTierBIdx !== -1 ? Number(process.argv[minTierBIdx + 1]) : null;

if (APPLY) {
  console.log('APPLY mode: will write to title_keep_list via import_title_keep_signals RPC.');
} else {
  console.log('DRY-RUN: no database writes. Pass --apply to write.');
}

if (MIN_TIER_B_IMPRESSIONS !== null) {
  console.log(`Tier B filter: dropping rows with < ${MIN_TIER_B_IMPRESSIONS} impressions.`);
}

// ── Parse CSV ──────────────────────────────────────────────────────────────

const csv = readFileSync(CSV_PATH, 'utf8').trim().split('\n');
const header = csv[0].split(',');
const col = (name) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`Column ${name} not found in CSV header: ${header.join(',')}`);
  return i;
};

const rows = [];
for (let i = 1; i < csv.length; i++) {
  const fields = csv[i].split(',');
  const mediaType = fields[col('media_type')];
  const tmdbId = Number(fields[col('tmdb_id')]);
  const tier = fields[col('tier')] || 'B';
  const reasons = (fields[col('reasons')] || '').split(';').filter(Boolean);
  const googleClicks = Number(fields[col('google_clicks_aug1_nov14')] || 0);
  const googleImpressions = Number(fields[col('google_impressions_aug1_nov14')] || 0);
  const plotSessions = Number(fields[col('plot_sessions_aug1_nov30')] || 0);
  const plotUsers = Number(fields[col('plot_users_saved_or_watched')] || 0);
  const usTop10Weeks = Number(fields[col('us_top10_weeks_since_jun1')] || 0);
  const releaseDate = fields[col('release_date')] || null;
  const digitalDate = fields[col('digital_date')] || null;

  if (!mediaType || !tmdbId || tmdbId <= 0) continue;

  rows.push({
    media_type: mediaType === 'tv' ? 'tv' : 'movie',
    tmdb_id: tmdbId,
    tier,
    reasons,
    signals: {
      google_clicks: googleClicks,
      google_impressions: googleImpressions,
      plot_sessions: plotSessions,
      plot_users: plotUsers,
      us_top10_weeks: usTop10Weeks,
      ...(releaseDate ? { release_date: releaseDate } : {}),
      ...(digitalDate ? { digital_date: digitalDate } : {}),
    },
  });
}

// ── Filter Tier B by impressions if requested ──────────────────────────────

let filtered = rows;
let tierBDropped = 0;
if (MIN_TIER_B_IMPRESSIONS !== null) {
  filtered = rows.filter((r) => {
    if (r.tier === 'B' && (r.signals.google_impressions || 0) < MIN_TIER_B_IMPRESSIONS) {
      tierBDropped++;
      return false;
    }
    return true;
  });
}

// ── Counts ─────────────────────────────────────────────────────────────────

const total = filtered.length;
const movies = filtered.filter((r) => r.media_type === 'movie').length;
const tv = filtered.filter((r) => r.media_type === 'tv').length;
const tierA = filtered.filter((r) => r.tier === 'A').length;
const tierB = filtered.filter((r) => r.tier === 'B').length;

const reasonCounts = {};
for (const r of filtered) {
  for (const reason of r.reasons) {
    reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
  }
}

console.log('');
console.log('=== Seed CSV counts ===');
console.log(`Total: ${total}`);
console.log(`Movies: ${movies}`);
console.log(`TV: ${tv}`);
console.log(`Tier A: ${tierA}`);
console.log(`Tier B: ${tierB}`);
if (tierBDropped > 0) {
  console.log(`Tier B dropped (< ${MIN_TIER_B_IMPRESSIONS} impressions): ${tierBDropped}`);
}
console.log('');
console.log('Per-reason counts:');
for (const [reason, count] of Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${reason}: ${count}`);
}

// ── Check adult (optional) ─────────────────────────────────────────────────

if (CHECK_ADULT) {
  const PROXY = 'https://tmdb-proxy.sav-black.workers.dev/';
  let adultCount = 0;
  let checked = 0;

  for (const r of filtered) {
    const url = new URL(PROXY);
    url.searchParams.set('path', `${r.media_type}/${r.tmdb_id}`);
    url.searchParams.set('language', 'en-US');
    try {
      const res = await fetch(url, { headers: { Origin: 'https://theplot.tv', Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        if (data.adult === true) {
          r.is_adult = true;
          adultCount++;
          console.log(`  ADULT: ${r.media_type}/${r.tmdb_id} "${data.title || data.name}"`);
        }
      }
    } catch { /* skip */ }
    checked++;
    if (checked % 100 === 0) console.log(`  checked ${checked}/${filtered.length}...`);
    // Rate limit: 200ms between requests.
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.log(`\nAdult titles found: ${adultCount} of ${checked} checked.`);
}

// ── Apply ──────────────────────────────────────────────────────────────────

if (APPLY) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
    process.exit(1);
  }

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key);

  // Batch in groups of 500 for the RPC.
  const BATCH = 500;
  let written = 0;
  for (let i = 0; i < filtered.length; i += BATCH) {
    const batch = filtered.slice(i, i + BATCH).map((r) => ({
      media_type: r.media_type,
      tmdb_id: r.tmdb_id,
      tier: r.tier,
      reasons: r.reasons,
      signals: r.signals,
      is_adult: r.is_adult || false,
    }));
    const { data, error } = await supabase.rpc('import_title_keep_signals', { p_rows: batch });
    if (error) {
      console.error(`Batch ${i}-${i + batch.length} failed:`, error.message);
      process.exit(1);
    }
    written += data || batch.length;
    console.log(`  wrote ${written}/${filtered.length}...`);
  }
  console.log(`\nDone. ${written} rows written.`);
} else {
  console.log('\nDry-run complete. Pass --apply to write to the database.');
}
