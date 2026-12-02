#!/usr/bin/env node
// Populate public.title_au_providers from TMDB AU watch providers.
//
// DO NOT run --apply against production until Savannah gives a final merge OK
// after the Nov 2026 Google core update is complete, and the indexability
// migration has been applied. Until this backfill finishes, the sitemap view
// under-counts titles that only qualify because they stream in Australia.
//
// Default is --dry-run: fetch and print counts, write nothing.
//
// Usage:
//   node scripts/backfill-title-au-providers.mjs --dry-run
//   node scripts/backfill-title-au-providers.mjs --apply --yes
//
// Reads title keys from public.title_page_index (service role). If
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are unset, pass --from-json
// <file> with { "movie": [ids], "tv": [ids] } for a dry-run count only.
//
// Never prints secret values.

const APPLY = process.argv.includes('--apply');
const YES = process.argv.includes('--yes');
const DRY = !APPLY || process.argv.includes('--dry-run');

if (APPLY && DRY) {
  console.error('Pass either --apply or --dry-run, not both.');
  process.exit(2);
}
if (APPLY && !YES) {
  console.error('Refusing to write without --yes. This script upserts title_au_providers.');
  process.exit(2);
}

const PROXY = 'https://tmdb-proxy.sav-black.workers.dev/';

function hasAuStreaming(providers) {
  const au = (providers && providers.results && providers.results.AU) || {};
  return Boolean((au.flatrate && au.flatrate.length) || (au.free && au.free.length) || (au.ads && au.ads.length));
}

function hasAuRentBuy(providers) {
  const au = (providers && providers.results && providers.results.AU) || {};
  return Boolean((au.rent && au.rent.length) || (au.buy && au.buy.length));
}

async function fetchProviders(type, id, tries = 5) {
  const url = new URL(PROXY);
  url.searchParams.set('path', `${type}/${id}`);
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('append_to_response', 'watch/providers');
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url, { headers: { Origin: 'https://theplot.tv', Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}

const counts = { stream: 0, rentbuy_only: 0, no_au: 0, error: 0 };

async function classify(type, id) {
  try {
    const data = await fetchProviders(type, id);
    const stream = hasAuStreaming(data['watch/providers']);
    const rent = hasAuRentBuy(data['watch/providers']);
    if (stream) counts.stream += 1;
    else if (rent) counts.rentbuy_only += 1;
    else counts.no_au += 1;
    return { media_type: type, tmdb_id: id, has_au_streaming: stream, has_au_rent_buy: rent };
  } catch (err) {
    counts.error += 1;
    return { media_type: type, tmdb_id: id, error: String(err) };
  }
}

console.log(DRY ? 'dry-run: no database writes' : 'APPLY: will upsert title_au_providers');
// The live apply path is intentionally unfinished in this helper until ship
// time: a service-role upsert belongs in the runbook, not a default CLI.
if (APPLY) {
  console.error('This checkout will not apply to a live database from here. Use --dry-run for counts, and run the apply path at ship time after the migration.');
  process.exit(2);
}

const jsonFlag = process.argv.indexOf('--from-json');
if (jsonFlag !== -1 && process.argv[jsonFlag + 1]) {
  const { readFile } = await import('node:fs/promises');
  const payload = JSON.parse(await readFile(process.argv[jsonFlag + 1], 'utf8'));
  const jobs = [
    ...(payload.movie || []).map((id) => ['movie', id]),
    ...(payload.tv || []).map((id) => ['tv', id]),
  ];
  const concurrency = 8;
  let i = 0;
  async function worker() {
    while (i < jobs.length) {
      const [type, id] = jobs[i];
      i += 1;
      await classify(type, id);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  console.log(JSON.stringify({ total: jobs.length, ...counts }));
  process.exit(counts.error ? 1 : 0);
}

console.log('No --from-json given; nothing fetched. Re-run with --from-json <ids.json> for a dry-run count.');
