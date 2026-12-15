// The tiers behind a title page (titleCachePolicy.js): what is cached for how
// long, that the weekly and 30-day tiers cut Edge Function and database
// traffic, and that availability, adult titles, user state and outages stay safe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { titlePage, TITLE_CACHE_VERSION, _resetAllowlistForTest } from './title.js';
import { ADULT_RULES_VERSION } from './titleRenderer.generated.js';
import { TIERS, isSettled, DAY } from './titleCachePolicy.js';
import { tierKey } from './sharedCache.js';

const T0 = 1_800_000_000_000;
const WORKER = 'tmdb-proxy.sav-black.workers.dev';
const PRIVATE_HOST = 'title-cache.plot.invalid';

function fakeCache({ ignorePrivate = false } = {}) {
  const store = new Map();
  return {
    store,
    async match(req) { if (ignorePrivate && req.url.includes(PRIVATE_HOST)) return undefined; const hit = store.get(req.url); return hit ? hit.clone() : undefined; },
    async put(req, res) { store.set(req.url, res); },
  };
}

const movie = (id, extra = {}) => ({
  id, title: 'Tier Title', status: 'Released', release_date: '2010-01-01', overview: 'A story.',
  genres: [{ id: 18, name: 'Drama' }], credits: { cast: [], crew: [] }, videos: { results: [] },
  release_dates: { results: [] }, recommendations: { results: [] }, keywords: { keywords: [] },
  'watch/providers': { results: { US: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] } } },
  ...extra,
});
const tv = (id, extra = {}) => ({
  id, name: 'Tier Show', status: 'Returning Series', first_air_date: '2020-01-01', last_air_date: '2026-01-01',
  number_of_episodes: 10, number_of_seasons: 1, overview: 'A show.', genres: [{ id: 18, name: 'Drama' }],
  credits: { cast: [], crew: [] }, videos: { results: [] }, recommendations: { results: [] }, keywords: { results: [] },
  'watch/providers': { results: { US: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] } } },
  ...extra,
});

/**
 * One world: a clock, a cache, a TMDB Worker and an Edge Function, all counted.
 * kept: tmdb ids on the keep-list (as "type:id").
 */
function world({ records, kept, cache = fakeCache(), summary = 'Editor summary.' }) {
  let now = T0;
  const counts = { tmdb: {}, allowlist: 0, content: 0, edgeRender: 0, edgeKeep: [], contentKeep: [] };
  const state = { providerName: 'Netflix', contentDown: false, dbDown: false };
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realNow = Date.now;
  Date.now = () => now;
  globalThis.caches = { default: cache };
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.host === WORKER) {
      const path = u.searchParams.get('path');
      const kind = u.searchParams.get('append_to_response') ? 'full' : path.split('/').slice(2).join('/') || 'base';
      counts.tmdb[kind] = (counts.tmdb[kind] || 0) + 1;
      const [type, id] = path.split('/');
      const record = records[type + ':' + id];
      if (!record) return new Response('{}', { status: 404, headers: { 'x-plot-backend': 'tmdb' } });
      const providers = { id: Number(id), results: { US: { flatrate: [{ provider_id: 8, provider_name: state.providerName, logo_path: null }] } } };
      const body = kind === 'full' ? { ...record, 'watch/providers': providers }
        : kind === 'watch/providers' ? providers
        : kind === 'keywords' ? record.keywords
        : kind === 'recommendations' ? record.recommendations
        : record;
      return new Response(JSON.stringify(body), { status: 200, headers: { 'x-plot-backend': 'tmdb', 'content-type': 'application/json' } });
    }
    if (state.dbDown) throw new Error('database unreachable');
    if (u.searchParams.get('index-allowlist') === '1') {
      counts.allowlist += 1;
      return new Response(JSON.stringify({ keys: kept }), { status: 200 });
    }
    if (u.searchParams.get('plot-content') === '1') {
      counts.content += 1;
      counts.contentKeep.push(u.searchParams.get('keep'));
      if (state.contentDown) return new Response(null, { status: 503 });
      return new Response(JSON.stringify({ articles: [{ slug: 'a-story', title: 'A story about it' }], similar: [], editorSummary: summary }), { status: 200 });
    }
    counts.edgeRender += 1;
    counts.edgeKeep.push(u.searchParams.get('keep'));
    return new Response('<!doctype html>edge render', { status: 200, headers: { 'cache-control': 'public, s-maxage=86400, stale-while-revalidate=86400' } });
  };
  const pending = [];
  return {
    cache, counts, state,
    at: (days) => { now = T0 + days * DAY * 1000; },
    async get(type, id, headers = {}, region = 'US') {
      const record = records[type + ':' + id];
      const slug = String(record.title || record.name).toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + id;
      const request = Object.assign(new Request('https://theplot.tv/' + type + '/' + slug + '?r=' + region, { headers }), { cf: { country: 'US' } });
      const response = await titlePage(request, type, slug, (p) => pending.push(p));
      await Promise.all(pending.splice(0));
      return response;
    },
    reset: () => { for (const k of Object.keys(counts.tmdb)) delete counts.tmdb[k]; counts.allowlist = 0; counts.content = 0; counts.edgeRender = 0; counts.edgeKeep = []; counts.contentKeep = []; },
    done() { globalThis.fetch = realFetch; Date.now = realNow; if (realCaches === undefined) delete globalThis.caches; else globalThis.caches = realCaches; },
  };
}

test('the tier table: stable data is longest, where-to-watch is never longer than the page, user state is never shared', () => {
  assert.equal(TIERS.meta.fresh, 30 * DAY);
  assert.equal(TIERS.keep.fresh, 7 * DAY);
  assert.equal(TIERS.content.fresh, 7 * DAY);
  assert.equal(TIERS.recommendations.fresh, 7 * DAY);
  assert.ok(TIERS.metaOpen.fresh <= DAY);
  assert.ok(TIERS.html.fresh + TIERS.html.stale <= 2 * DAY, 'a page is never served from more than two days ago');
  assert.equal(TIERS.live.fresh, 0);
  assert.equal(TIERS.never.fresh, 0);
  for (const [name, tier] of Object.entries(TIERS)) assert.ok(tier.reason && tier.data, name + ' says what and why');
});

test('a title is settled only when it is no longer changing', () => {
  const now = T0;
  assert.equal(isSettled('movie', { status: 'Released', release_date: '2010-01-01' }, now), true);
  assert.equal(isSettled('movie', { status: 'Released', release_date: '2026-12-01' }, now), false, 'a new release is still open');
  assert.equal(isSettled('movie', { status: 'Post Production', release_date: '2010-01-01' }, now), false);
  assert.equal(isSettled('tv', { status: 'Ended' }, now), true);
  assert.equal(isSettled('tv', { status: 'Canceled' }, now), true);
  assert.equal(isSettled('tv', { status: 'Returning Series' }, now), false, 'a show still airing is open');
});

test('a cold title costs one TMDB call, one list read and one content read, then the page is cached', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5001': movie(5001) }, kept: ['movie:5001'] });
  try {
    const first = await w.get('movie', 5001);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-plot-backend'), 'tmdb');
    assert.deepEqual(w.counts.tmdb, { full: 1 });
    assert.equal(w.counts.allowlist, 1);
    assert.equal(w.counts.content, 1);
    assert.match(await first.text(), /Editor summary\./);
  } finally { w.done(); }
});

test('a rebuild after the page expires reuses the weekly and 30-day tiers: no database-backed call, fresh availability only', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5002': movie(5002) }, kept: ['movie:5002'] });
  try {
    await w.get('movie', 5002);
    w.reset();
    w.at(3); // the page (1 day + 1 day stale) is gone; everything else is inside its tier
    w.state.providerName = 'Disney Plus';
    const html = await (await w.get('movie', 5002)).text();
    assert.match(html, /Disney Plus/, 'where to watch is read live on the rebuild');
    assert.doesNotMatch(html, /Netflix/);
    assert.deepEqual(w.counts.tmdb, { 'watch/providers': 1, keywords: 1 }, 'no base record, no recommendations');
    assert.equal(w.counts.allowlist, 0);
    assert.equal(w.counts.content, 0);
    assert.match(html, /Editor summary\./, 'the summary still renders, from the weekly tier');
  } finally { w.done(); }
});

test('after a week the database-backed tiers refresh once, and the 30-day record does not', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5003': movie(5003) }, kept: ['movie:5003'] });
  try {
    await w.get('movie', 5003);
    w.reset();
    w.at(9); // past the weekly tier (7 days, up to 10% longer, plus its stale window)
    _resetAllowlistForTest();
    await w.get('movie', 5003);
    assert.equal(w.counts.allowlist, 1);
    assert.equal(w.counts.content, 1);
    assert.equal(w.counts.tmdb.recommendations, 1);
    assert.equal(w.counts.tmdb.full, undefined, 'the stable record was not fetched again');
    w.reset();
    w.at(12);
    _resetAllowlistForTest();
    await w.get('movie', 5003);
    assert.equal(w.counts.tmdb.full, undefined, 'still inside 30 days');
  } finally { w.done(); }
});

test('after 30+ days a settled title reloads its stable record', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5013': movie(5013) }, kept: ['movie:5013'] });
  try {
    await w.get('movie', 5013);
    w.reset();
    w.at(45);
    _resetAllowlistForTest();
    await w.get('movie', 5013);
    assert.equal(w.counts.tmdb.full, 1);
  } finally { w.done(); }
});

test('a show still airing is not on the 30-day tier: its record reloads daily', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'tv:5005': tv(5005) }, kept: ['tv:5005'] });
  try {
    await w.get('tv', 5005);
    w.reset();
    w.at(3);
    await w.get('tv', 5005);
    assert.equal(w.counts.tmdb.full, 1, 'episode counts and air dates are not held for a month');
  } finally { w.done(); }
});

test('a failed or unknown content read is never stored, and the page is not shared-cached', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5006': movie(5006) }, kept: ['movie:5006'] });
  try {
    w.state.contentDown = true;
    const first = await w.get('movie', 5006);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal([...w.cache.store.keys()].some((k) => k.includes('/content/')), false);
    w.state.contentDown = false;
    const second = await w.get('movie', 5006);
    assert.match(await second.text(), /Editor summary\./);
  } finally { w.done(); }
});

test('a page still renders from the cached tiers while the database is down', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5007': movie(5007) }, kept: ['movie:5007'] });
  try {
    await w.get('movie', 5007);
    w.state.dbDown = true;
    w.at(3);
    _resetAllowlistForTest();
    const res = await w.get('movie', 5007);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-plot-backend'), 'tmdb');
    assert.match(await res.text(), /Editor summary\./);
  } finally { w.done(); }
});

test('adult rules: the page key carries a hash of adultTitles.js, so a page cached before a list change is never served after it', async () => {
  const hash = createHash('sha256').update(readFileSync(new URL('../../../../supabase/functions/_shared/adultTitles.js', import.meta.url), 'utf8')).digest('hex').slice(0, 12);
  assert.equal(ADULT_RULES_VERSION, hash, 'run pnpm run title-renderer');
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5011': movie(5011) }, kept: ['movie:5011'] });
  try {
    await w.get('movie', 5011);
    const pageKeys = [...w.cache.store.keys()].filter((k) => !k.includes(PRIVATE_HOST));
    assert.equal(pageKeys.length, 1);
    assert.match(pageKeys[0], new RegExp('&a=' + ADULT_RULES_VERSION + '$'));
    // The same page stored under another version of the rules is not found.
    const old = pageKeys[0].replace('&a=' + ADULT_RULES_VERSION, '&a=000000000000');
    w.cache.store.set(old, new Response('OLD INDEXABLE PAGE', { status: 200, headers: { 'cache-control': 'public, max-age=999999' } }));
    w.cache.store.delete(pageKeys[0]);
    const res = await w.get('movie', 5011);
    assert.doesNotMatch(await res.text(), /OLD INDEXABLE PAGE/);
  } finally { w.done(); }
});

test('adult rules still apply on every build: a deny-listed title that is on the keep-list is noindex with no Plot content, even with its content cached', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'tv:95897': tv(95897, { name: 'Overflow', status: 'Ended' }) }, kept: ['tv:95897'] });
  try {
    for (const day of [0, 3]) {
      w.at(day);
      const res = await w.get('tv', 95897);
      const html = await res.text();
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, follow', 'day ' + day);
      assert.doesNotMatch(html, /Editor summary|From Plot/, 'day ' + day);
    }
    assert.ok([...w.cache.store.keys()].some((k) => k.includes('/content/')), 'the content tier is populated, and still never shown');
  } finally { w.done(); }
});

test('nothing user-specific is in a shared entry: signed-in and anonymous readers share one page, and cookies reach neither key nor store', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5009': movie(5009) }, kept: ['movie:5009'] });
  try {
    const anon = await w.get('movie', 5009);
    const anonHtml = await anon.text();
    w.reset();
    const signedIn = await w.get('movie', 5009, { cookie: 'sb-access-token=SECRET123', authorization: 'Bearer USERTOKEN' });
    assert.equal(signedIn.headers.get('x-plot-cache'), 'hit', 'the signed-in reader is served the shared page');
    assert.equal(await signedIn.text(), anonHtml);
    assert.equal(signedIn.headers.get('set-cookie'), null);
    assert.deepEqual(w.counts.tmdb, {});
    for (const [url, res] of w.cache.store) {
      assert.doesNotMatch(url, /SECRET123|USERTOKEN/);
      assert.doesNotMatch(await res.clone().text(), /SECRET123|USERTOKEN/);
    }
  } finally { w.done(); }
});

test('every tier key carries TITLE_CACHE_VERSION, so one bump refreshes everything', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5010': movie(5010) }, kept: ['movie:5010'] });
  try {
    await w.get('movie', 5010);
    const keys = [...w.cache.store.keys()];
    assert.ok(keys.length >= 5, 'page, keep-list, meta, recommendations, content');
    for (const k of keys) assert.match(k, new RegExp('[?&]v=' + TITLE_CACHE_VERSION + '(&|$)'), k);
    assert.notEqual(tierKey('meta', 'movie:1', 13).url, tierKey('meta', 'movie:1', 14).url);
    assert.equal(new URL(tierKey('meta', 'movie:1', 13).url).host, PRIVATE_HOST, 'not a routable host');
  } finally { w.done(); }
});

test('a sampled title goes through the Supabase renderer once a week, not on every rebuild', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5012': movie(5012) }, kept: ['movie:5012'] });
  try {
    await w.get('movie', 5012);
    assert.equal(w.counts.edgeRender, 1);
    w.at(3);
    await w.get('movie', 5012);
    assert.equal(w.counts.edgeRender, 1, 'inside the week it renders direct');
    w.at(9);
    await w.get('movie', 5012);
    assert.equal(w.counts.edgeRender, 2, 'a week on, it is recorded again');
  } finally { w.done(); }
});

// Before/after for the Cloudflare layer. "Before" is the same code with the
// shared tiers switched off (their entries never found), which is what every
// page rebuild did: ask the Edge Function for the keep-list and the content.
test('database-backed Edge Function calls over 30 days of daily visits: tiers vs none', async () => {
  const titles = Array.from({ length: 40 }, (_, i) => 6001 + i * 4 + 1); // 6002, 6006...: not sampled
  const records = Object.fromEntries(titles.map((id) => [`movie:${id}`, movie(id)]));
  const kept = titles.map((id) => `movie:${id}`);
  const run = async (ignorePrivate) => {
    _resetAllowlistForTest();
    const w = world({ records, kept, cache: fakeCache({ ignorePrivate }) });
    try {
      let tmdbBase = 0;
      for (let day = 0; day < 30; day += 1) { // a title that is visited every day
        w.at(day);
        for (const id of titles) await w.get('movie', id);
      }
      for (const [k, n] of Object.entries(w.counts.tmdb)) if (k === 'full') tmdbBase += n;
      return { db: w.counts.allowlist + w.counts.content, tmdbBase, tmdb: Object.values(w.counts.tmdb).reduce((a, b) => a + b, 0) };
    } finally { w.done(); }
  };
  const before = await run(true);
  const after = await run(false);
  console.log(JSON.stringify({ before, after }));
  assert.ok(after.db * 4 <= before.db, `database-backed calls fell from ${before.db} to ${after.db}`);
  assert.ok(after.tmdbBase * 5 <= before.tmdbBase, 'the big TMDB record is fetched far less often');
});

// The Edge Function re-read the whole keep-list on every cold isolate to answer a
// question the Cloudflare layer already holds the answer to. It now passes it on.
test('a title sent to the Supabase renderer carries the keep state this data centre already holds', async () => {
  _resetAllowlistForTest();
  // 5001 renders direct and loads the list; 5012 and 5016 are sampled (id divisible by 4).
  const w = world({ records: { 'movie:5001': movie(5001), 'movie:5012': movie(5012), 'movie:5016': movie(5016) }, kept: ['movie:5001', 'movie:5012'] });
  try {
    await w.get('movie', 5001);
    assert.equal(w.counts.allowlist, 1);
    await w.get('movie', 5012);
    await w.get('movie', 5016);
    assert.deepEqual(w.counts.edgeKeep, ['member', 'not-member']);
    assert.equal(w.counts.allowlist, 1, 'passing the state on makes no extra list read');
  } finally { w.done(); }
});

test('with no list held yet, nothing is guessed and no list read is started for the hint', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5020': movie(5020) }, kept: ['movie:5020'] });
  try {
    await w.get('movie', 5020);
    assert.deepEqual(w.counts.edgeKeep, [null]);
    assert.equal(w.counts.allowlist, 0);
  } finally { w.done(); }
});

test('a list past its week is not passed on as the answer', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5001': movie(5001), 'movie:5024': movie(5024) }, kept: ['movie:5001', 'movie:5024'] });
  try {
    await w.get('movie', 5001);
    w.reset();
    w.at(9);
    _resetAllowlistForTest();
    await w.get('movie', 5024);
    assert.deepEqual(w.counts.edgeKeep, [null], 'the week-old list is not claimed as an answer');
    assert.equal(w.counts.allowlist, 0, 'and no list read is started for the hint');
  } finally { w.done(); }
});

test('Plot content is asked for as a kept title, so the function need not look the title up again', async () => {
  _resetAllowlistForTest();
  const w = world({ records: { 'movie:5030': movie(5030) }, kept: ['movie:5030'] });
  try {
    await w.get('movie', 5030);
    assert.deepEqual(w.counts.contentKeep, ['member']);
  } finally { w.done(); }
});
