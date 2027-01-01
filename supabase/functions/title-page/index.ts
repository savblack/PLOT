/**
 * title-page — Plot's public, indexable title pages at theplot.tv/movie|tv/<slug>.
 *
 * The "where to watch X" SEO surface (think JustWatch/Reelgood): a server-rendered
 * page per movie / show with regional streaming availability, cast, related titles,
 * rich OG + JSON-LD, and a "Save to your Plot" CTA that deep-links into the app.
 *
 * Served via a Cloudflare Pages Function on the static site, which proxies
 * straight through to this Edge Function (apps/website/functions/_lib/title.js):
 *   /movie/<slug>  -> apps/website/functions/movie/[slug].js -> GET <fn>?type=movie&slug=<slug>
 *   /tv/<slug>     -> apps/website/functions/tv/[slug].js    -> GET <fn>?type=tv&slug=<slug>
 *
 * slug = "<slugified-title>-<tmdb_id>" (e.g. dune-part-two-693134). The trailing
 * integer is the source of truth; the title segment is decorative. A bare numeric
 * slug or a mismatched title segment 301s to the canonical URL.
 *
 * Public function: verify_jwt = false in supabase/config.toml.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from '../_shared/database.types.ts';
import { FOOTER_HTML } from './footer.generated.ts';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceKeyBearer } from '../_shared/serviceBearer.ts';
import { clampDescription, fitTitle } from '../_shared/seoText.ts';
import { createTitleIndexThrottle, scheduleTitleIndexWrite, shouldRecordTitles, type IndexedTitle } from '../_shared/titlePageIndex.ts';
import { createTitlePageData } from '../_shared/titlePageData.ts';
import type { CacheEvent } from '../_shared/ttlCache.ts';
import { parseKeepHint } from '../_shared/titleKeepList.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { renderTitlesSitemap, stripAdultFromSitemapXml } from '../_shared/titleSitemap.js';
import { adultTitleReason, tmdbKeywordNames } from '../_shared/adultTitles.js';
import { AFFILIATE_LEAVE, COMMON, HIDDEN_PROVIDER_IDS, signupLinkFor } from '../_shared/signupLinks.generated.js';
import type { PlotContent } from '../_shared/titlePlotContent.ts';
import { callerAllowed, callerRefused } from './callerSecret.ts';

// No TMDB request may hang a render. A timeout rejects like any other network
// failure, so it takes the same path: a 502 no-store page, nothing cached.
const TMDB_TIMEOUT_MS = 10_000;

const SITE = 'https://theplot.tv';
const APP = 'https://app.theplot.tv';
const TMDB = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

// JSON-LD: escape `<` so the script block can't be broken out of.
const ldjson = (obj: unknown) => JSON.stringify(obj).replace(/</g, '\\u003c');

const slugify = (s: string) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '') // strip accent marks
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'title';

const img = (path: string | null | undefined, size: string) =>
  path ? `${IMG}/${size}${path}` : null;

const year = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 4) : '');

const REGION_NAMES: Record<string, string> = {
  US: 'the US', GB: 'the UK', AU: 'Australia', CA: 'Canada', NZ: 'New Zealand',
  IE: 'Ireland', IN: 'India', DE: 'Germany', FR: 'France', ES: 'Spain', IT: 'Italy',
  NL: 'the Netherlands', SE: 'Sweden', BR: 'Brazil', MX: 'Mexico', JP: 'Japan',
  KR: 'South Korea', SG: 'Singapore',
};
const regionName = (code: string) => REGION_NAMES[code] || code;







function page(title: string, head: string, body: string, status = 200, cache = true, extraHeaders: Record<string, string> = {}) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${head}
<link rel="preload" href="${SITE}/fonts/DMSans-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${SITE}/fonts/Gabarito-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${SITE}/_partials/footer.css">
<link rel="stylesheet" href="${SITE}/title-page.css?v=39b422391307">
<script defer src="${SITE}/title-page.js?v=8699f8f378e7"></script>
</head>
<body>
<nav class="topnav" id="topnav">
  <a href="${SITE}" class="nav-logo" aria-label="Plot"><svg style="display:inline-block;height:.871em;width:1.568em;vertical-align:-.19em;overflow:visible" viewBox="52 -681 1568 871" aria-hidden="true" focusable="false" fill="currentColor"><path d="M52 190V-489H161L176 -440Q233 -501 323 -501Q389 -501 440.0 -468.5Q491 -436 519.5 -378.0Q548 -320 548 -244Q548 -169 519.0 -111.0Q490 -53 439.0 -20.5Q388 12 322 12Q249 12 198 -25V190ZM295 -125Q341 -125 370.0 -158.5Q399 -192 399 -244Q399 -297 370.0 -330.5Q341 -364 295 -364Q251 -364 221.0 -330.5Q191 -297 191 -245Q191 -192 221.0 -158.5Q251 -125 295 -125ZM715.0 5Q678.0 5 647.0 -9.5Q616.0 -24 597.0 -56.0Q578.0 -88 578.0 -141V-681H723.0V-193Q723 -132 768 -134Q796 -137 801 -175L880 -80L910 -18Q850 7 715 5ZM1032.0 12Q955.0 12 897.0 -20.5Q839.0 -53 807.0 -111.0Q775.0 -169 775.0 -244Q775.0 -320 807.0 -378.0Q839.0 -436 897.0 -468.5Q955.0 -501 1032.0 -501Q1108.0 -501 1166.0 -468.5Q1224.0 -436 1256.5 -378.0Q1289.0 -320 1289.0 -244Q1289.0 -169 1256.5 -111.0Q1224.0 -53 1166.0 -20.5Q1108.0 12 1032.0 12ZM1032.0 -130Q1080.0 -130 1110.5 -161.5Q1141.0 -193 1141.0 -245Q1141.0 -296 1110.5 -328.0Q1080.0 -360 1032.0 -360Q983.0 -360 953.0 -328.5Q923.0 -297 923.0 -245Q923.0 -193 953.0 -161.5Q983.0 -130 1032.0 -130ZM1539.0 8Q1457.0 8 1411.0 -32.0Q1365.0 -72 1365.0 -163V-355H1289.0V-489H1363.0L1393.0 -607H1511.0V-489H1620.0V-355H1511.0V-195Q1511.0 -161 1527.0 -146.5Q1543.0 -132 1569.0 -132Q1584.0 -132 1597.5 -134.5Q1611.0 -137 1620.0 -140V-3Q1602.0 2 1583.0 5.0Q1564.0 8 1539.0 8Z"/></svg></a>
  <ul class="nav-links" id="navLinks">
    <li><a href="${SITE}/whats-on">What's On</a></li>
    <li><a href="${SITE}/pricing">Pricing</a></li>
    <li class="nav-more"><a href="${SITE}/about">About</a></li>
    <li class="nav-more"><a href="${SITE}/support">Support</a></li>
    <li><a href="${APP}/login?src=title_page_nav" data-cta="nav">Log in</a></li>
    <li><a href="${APP}/signup?src=title_page_nav" data-cta="nav" class="nav-cta">Sign up</a></li>
  </ul>
  <button class="nav-hamburger" id="hamburger" aria-label="Menu" aria-expanded="false" aria-controls="navLinks">
    <span></span><span></span><span></span>
  </button>
</nav>
<div class="wrap">
${body}
</div>
${FOOTER_HTML}
</body>
</html>`;
  const headers: Record<string, string> = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': cache
      // A day fresh, then at most one more day served at once while it rebuilds:
      // where-to-watch is the shortest-lived thing on the page (titleCachePolicy.js).
      ? 'public, s-maxage=86400, stale-while-revalidate=86400'
      : 'no-store',
    // Mirror the robots meta so cached HTML and non-HTML fetchers agree.
    ...(/<meta name="robots" content="noindex,follow/.test(head) ? { 'X-Robots-Tag': 'noindex,follow' } : {}),
    ...extraHeaders,
  };
  return new Response(html, { status, headers });
}

function notFound() {
  return page(
    'Not found · Plot',
    '<meta name="robots" content="noindex,follow">',
    `<div class="section"><h1 class="title">We couldn't find that title.</h1>
     <p class="overview" style="margin-top:16px">It may have moved or never existed. Try <a href="${SITE}/whats-on" style="color:var(--accent-2);font-weight:600">What's On</a>.</p></div>`,
    404,
    false,
  );
}

type Prov = { provider_id: number; provider_name: string; logo_path: string | null };
const dedupe = (arr: Prov[]) => {
  const seen = new Set<number>();
  return arr.filter((p) => p && !seen.has(p.provider_id) && seen.add(p.provider_id));
};
// TMDB names an ad tier as its own provider ("Netflix Standard with Ads").
// The pill shows the service's plain name and says "with ads" beside it, the
// same split as providerBaseName in packages/core/tonightPicker.js.
const AD_TIER = /\s+(?:free|standard|basic|premium)?\s*with\s+ads$/i;
// A viewing option: the service's logo and name, a plain label. Savannah's
// call on 2026-12-13: showing where a title is available is enough, and a pill
// must not send people to TMDB's where-to-watch page. The one exception is a
// service Plot has an approved affiliate sign-up link for in this region
// (packages/core/signupLinks.js, bundled into _shared): that pill is a link to
// it. Which services are listed, and their order, never changes.
// Clicking that pill opens a pop-up first (leaveDialog below, run by
// apps/website/title-page.js) that says Plot may earn a commission and that the
// price stays the same: the disclosure sits at the point of the click (Savannah,
// 24 Dec 2026; SUH-677 item 7; the Terms carry the full disclosure). No pill
// has an arrow, so every pill looks the same.
// `withAds` marks TMDB's ad-supported bucket; an ad tier's own name sets it too.
// The data-* attributes are read by the click event in apps/website/title-page.js.
// What a pill reads: the plain name, and whether "with ads" goes beside it.
const provLabel = (p: Prov, withAds = false) => {
  const fullName = String(p.provider_name || '');
  const name = fullName.replace(AD_TIER, '').trim() || fullName;
  return { name, ads: withAds || name !== fullName };
};
// One pill per label within a row. TMDB can list two providers that read the
// same once the ad tier is stripped: in the US it lists "Amazon Prime Video
// with Ads" and "Amazon Prime Video Free with Ads" as separate providers, and
// both became "Amazon Prime Video with ads" (seen twice on 2026-12-25). The
// first one stays, unless a later one has a sign-up link and it does not.
const dedupeByLabel = (arr: Prov[], region: string, adIds: Set<number> = new Set()) => {
  const out: Prov[] = [];
  const at = new Map<string, number>();
  for (const p of arr) {
    const { name, ads } = provLabel(p, adIds.has(p.provider_id));
    const key = `${name.toLowerCase()}|${ads}`;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, out.length);
      out.push(p);
    } else if (!signupLinkFor({ offer: out[i], region }) && signupLinkFor({ offer: p, region })) {
      out[i] = p;
    }
  }
  return out;
};
const provChip = (p: Prov, region: string, withAds = false) => {
  const { name, ads } = provLabel(p, withAds);
  const logo = img(p.logo_path, 'w45') ? `<img src="${esc(img(p.logo_path, 'w45'))}" alt="" loading="lazy">` : '';
  const tier = ads ? ' <span class="prov-tier">with ads</span>' : '';
  const signup = signupLinkFor({ offer: p, region });
  if (!signup) return `<span class="prov">${logo}<span>${esc(name)}${tier}</span></span>`;
  return `<a class="prov prov-link" href="${esc(signup.url)}" target="_blank" rel="noopener nofollow sponsored" aria-haspopup="dialog" data-leave-title="${esc(AFFILIATE_LEAVE.title(signup.opens))}" data-signup-service="${esc(signup.service)}" data-provider-id="${signup.providerId}" data-region="${esc(region)}">${logo}<span>${esc(name)}${tier}</span></a>`;
};

// The pop-up an affiliate pill opens before leaving Plot, once per page. The
// same words as the apps (copy/affiliateLeave.js, through the sign-up links
// bundle). title-page.js fills in the title and the Continue link from the
// pill that was clicked; without that script the pill is a plain link.
const leaveDialog = () => `<dialog class="leave" id="leave-dialog" aria-labelledby="leave-title" aria-describedby="leave-msg">
    <h2 class="leave-title" id="leave-title"></h2>
    <p class="leave-msg" id="leave-msg">${esc(AFFILIATE_LEAVE.message)}</p>
    <div class="leave-actions">
      <button type="button" class="leave-cancel">${esc(COMMON.cancel)}</button>
      <a class="cta leave-go" href="#" target="_blank" rel="noopener nofollow sponsored">${esc(COMMON.continue)}<span class="sr-only"> (opens in a new tab)</span></a>
    </div>
  </dialog>`;

// The sitemap lists keep-list pages only (active, non-adult). No live TMDB
// trending add-ons. Built once a day by pg_cron (run_title_sitemap_refresh,
// migration 20261014090200); `?sitemap=1` serves the stored copy.
const admin = () => createClient<Database>(Deno.env.get('SUPABASE_URL')!, serviceKey());

// A sitemap file may hold 50,000 URLs; leave room for the seeded sources.
const INDEX_LIMIT = 45000;
const INDEX_PAGE = 1000; // PostgREST's default max rows per request

const SITEMAP_CACHE = 'public, s-maxage=86400, stale-while-revalidate=604800';

type KeepRow = { media_type: 'movie' | 'tv'; tmdb_id: number; title: string };

// Every active, non-adult keep-list row. Pages until a page comes back empty
// rather than trusting a page size: PostgREST silently caps a request at its
// max-rows setting, and reading only the first page once hid 2,703 of 3,703
// kept titles. Throws on a query error so no caller mistakes it for "empty".
async function readKeepList(): Promise<KeepRow[]> {
  const supabase = admin();
  const rows: KeepRow[] = [];
  for (let from = 0; from < INDEX_LIMIT;) {
    const { data, error } = await supabase
      .from('title_indexable_titles')
      .select('media_type, tmdb_id, title')
      .order('media_type', { ascending: true })
      .order('tmdb_id', { ascending: true })
      .range(from, from + INDEX_PAGE - 1);
    if (error) throw new Error(`title_indexable_titles: ${error.message}`);
    if (!data?.length) break;
    for (const row of data) {
      const id = Number(row.tmdb_id);
      if ((row.media_type !== 'movie' && row.media_type !== 'tv') || !Number.isInteger(id) || id <= 0) continue;
      rows.push({ media_type: row.media_type, tmdb_id: id, title: String(row.title || '').trim() });
    }
    from += data.length;
  }
  return rows;
}

// A kept title whose page has not rendered since title_page_index began has no
// stored title, and a sitemap URL built without one only redirects. Look those
// up in TMDB, a few at a time, and remember them so the next build skips this.
const TITLE_FILL_LIMIT = 4000;
const TITLE_FILL_CONCURRENCY = 6;
const TITLE_FILL_CHUNK = 300;

async function fillMissingTitles(rows: KeepRow[]): Promise<void> {
  const key = Deno.env.get('TMDB_API_KEY');
  const missing = rows.filter((row) => !row.title).slice(0, TITLE_FILL_LIMIT);
  if (!key || missing.length === 0) return;
  // In chunks, each saved before the next starts, so a build that runs out of
  // time still leaves the titles it found for the next one.
  for (let start = 0; start < missing.length; start += TITLE_FILL_CHUNK) {
    const chunk = missing.slice(start, start + TITLE_FILL_CHUNK);
    const filled: IndexedTitle[] = [];
    let next = 0;
    await Promise.all(Array.from({ length: TITLE_FILL_CONCURRENCY }, async () => {
      while (next < chunk.length) {
        const row = chunk[next++];
        try {
          const r = await fetch(`${TMDB}/${row.media_type}/${row.tmdb_id}?api_key=${key}&language=en-US`, { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) });
          if (!r.ok) continue;
          const data = await r.json();
          // The id list and TMDB's own flag; keywords are checked when the page renders.
          if (adultTitleReason({ type: row.media_type, id: row.tmdb_id, adult: data.adult }) !== null) continue;
          const title = String(data.title || data.name || '').trim();
          if (!title) continue;
          row.title = title;
          filled.push({ media_type: row.media_type, tmdb_id: row.tmdb_id, title });
        } catch { /* Left untitled, so it is left out of this build. */ }
      }
    }));
    if (filled.length === 0) continue;
    const { error } = await admin().rpc('record_title_page_index', { p_rows: filled });
    if (error) reportError('title-page', 'title_page_index write failed:', error.message);
  }
}

// The sitemap lists keep-list pages only. No live TMDB trending add-ons.
async function buildTitlesSitemap(): Promise<{ xml: string; count: number }> {
  let rows: KeepRow[];
  try {
    rows = await readKeepList();
  } catch (err) {
    // Fail closed: never republish the unfiltered 25k catalogue if the
    // keep-list view is missing (migration not applied yet).
    reportError('title-page', 'title_indexable_titles read failed:', String(err));
    throw err;
  }
  await fillMissingTitles(rows);
  const built = renderTitlesSitemap(rows.filter((row) => row.title), SITE);
  // An empty keep-list means it has not loaded, not that Plot has no pages.
  // Throwing keeps the stored sitemap; storing this would blank it for a day.
  if (built.count === 0) throw new Error('titles sitemap would be empty; keeping the stored copy');
  return built;
}

async function storeTitlesSitemap(): Promise<{ xml: string; count: number }> {
  const built = await buildTitlesSitemap();
  const { error } = await admin()
    .from('title_sitemap_cache')
    .upsert({ id: 1, xml: built.xml, url_count: built.count, generated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) reportError('title-page', 'title_sitemap_cache write failed:', error.message);
  return built;
}

const sitemapResponse = (xml: string) =>
  new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': SITEMAP_CACHE },
  });

// Bump when the adult rule or its lists change what the sitemap should contain.
const ADULT_RULE_EFFECTIVE_MS = Date.parse('2026-12-04T08:10:00Z');

async function titlesSitemap(req: Request, mode: string): Promise<Response> {
  if (mode === 'refresh') {
    if (req.method !== 'POST' || !hasServiceKeyBearer(req)) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    try {
      const { count } = await storeTitlesSitemap();
      return new Response(JSON.stringify({ ok: true, url_count: count }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    } catch (err) {
      // The stored sitemap is untouched; say so instead of a bare 500.
      reportError('title-page', 'sitemap refresh failed, stored copy kept:', String(err));
      return new Response(JSON.stringify({ ok: false, error: 'sitemap not rebuilt; stored copy kept' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
  }

  const { data } = await admin().from('title_sitemap_cache').select('xml, generated_at').eq('id', 1).maybeSingle();
  if (data?.xml) {
    // A stored sitemap built before the current adult rule is rebuilt once on first serve, so
    // titles the rule now allows come back without waiting for the daily pg_cron refresh.
    if (!data.generated_at || Date.parse(data.generated_at) < ADULT_RULE_EFFECTIVE_MS) {
      try {
        return sitemapResponse((await storeTitlesSitemap()).xml);
      } catch (err) {
        reportError('title-page', 'sitemap rebuild after adult rule change failed:', String(err));
      }
    }
    return sitemapResponse(stripAdultFromSitemapXml(data.xml));
  }
  // Bootstrap: nothing stored yet. Build once, store, serve.
  return sitemapResponse((await storeTitlesSitemap()).xml);
}

// The per-title keep-list lookup. Used when there is no keep-list snapshot to
// answer from (see titleKeepList.ts): a cold isolate whose first load failed, or
// one checking a caller's 'member' hint without loading the whole list.
// When the keep-list was last seen holding a row. Without a recent sighting a
// miss may mean "the list is empty", which is not the same as "not kept".
const KEEP_LIST_SEEN_TTL_MS = 10 * 60 * 1000;
let keepListSeenAt = 0;

async function keepListIsEmpty(): Promise<boolean | null> {
  const { data, error } = await admin().from('title_indexable_titles').select('tmdb_id').limit(1);
  if (error) return null;
  return (data?.length ?? 0) === 0;
}

// Check whether this title is on the keep-list (active, non-adult).
// Returns 'member', 'not-member', or 'unknown'. 'unknown' covers a failed
// lookup and an empty keep-list: the caller must not cache a noindex page
// rendered under it, or an unloaded list would hide every page for a day.
async function titleIsKeepIndexedFromDb(type: 'movie' | 'tv', id: number): Promise<'member' | 'not-member' | 'unknown'> {
  const { data, error } = await admin()
    .from('title_indexable_titles')
    .select('media_type')
    .eq('media_type', type)
    .eq('tmdb_id', id)
    .maybeSingle();
  if (error) {
    reportError('title-page', 'title_indexable_titles lookup failed:', error.message);
    return 'unknown';
  }
  if (data !== null) {
    keepListSeenAt = Date.now();
    return 'member';
  }
  if (Date.now() - keepListSeenAt > KEEP_LIST_SEEN_TTL_MS) {
    const empty = await keepListIsEmpty();
    if (empty !== false) {
      reportError('title-page', 'keep-list is empty or unreadable; treating the lookup as unknown');
      return 'unknown';
    }
    keepListSeenAt = Date.now();
  }
  return 'not-member';
}

// Cache activity as one structured line per cache and event per minute: names
// and counts only, never a row, an id or a key.
const cacheLogAt = new Map<string, number>();
function logCacheEvent(event: CacheEvent) {
  const id = event.cache + ':' + event.event;
  const now = Date.now();
  if (now - (cacheLogAt.get(id) ?? 0) < 60_000) return;
  cacheLogAt.set(id, now);
  console.warn(JSON.stringify({ fn: 'title-page', ...event }));
}

// The keep-list is read once per 10 minutes per isolate, not once per render.
// Reads for articles, genre candidates and editor summaries are cached alike.
const pageData = createTitlePageData({
  db: admin,
  read: async () => {
    try {
      return await readKeepList();
    } catch (err) {
      reportError('title-page', 'title_indexable_titles read failed:', String(err));
      throw err;
    }
  },
  fallback: titleIsKeepIndexedFromDb,
  onEvent: logCacheEvent,
});
const titleIsKeepIndexed = pageData.keepStateFor;
const indexThrottle = createTitleIndexThrottle();

async function titleIndexAllowlist(): Promise<Response> {
  let keys: string[] = [];
  let stale = false;
  let failed = false;
  try {
    const snapshot = await pageData.keepKeys();
    if (snapshot) {
      keys = [...snapshot.keys];
      stale = snapshot.stale;
    } else {
      failed = true;
    }
  } catch (err) {
    reportError('title-page', 'keep-list allowlist read failed:', String(err));
    failed = true;
  }
  if (failed || keys.length === 0) {
    // 503 for an error and for an empty list alike. The Cloudflare layer then
    // keeps its last good copy or answers 'unknown'; a 200 with no keys would
    // have it noindex every title page for an hour.
    if (!failed) reportError('title-page', 'keep-list allowlist is empty; answering 503');
    return new Response(JSON.stringify({ keys: [], error: true }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  return new Response(JSON.stringify({ keys }), {
    headers: {
      'Content-Type': 'application/json',
      // Served from a stale snapshot (the refresh failed): let the edge ask again soon.
      'Cache-Control': stale ? 'public, s-maxage=300' : 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}

function recordTitles(rows: IndexedTitle[]) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  // Rows this isolate already recorded within the hour are not sent again.
  const fresh = indexThrottle.claim(rows);
  scheduleTitleIndexWrite(fresh, async (unique) => {
    try {
      const { error } = await admin().rpc('record_title_page_index', { p_rows: unique });
      if (!error) return;
      indexThrottle.release(unique);
      reportError('title-page', 'title_page_index write failed:', error.message);
    } catch (err) {
      indexThrottle.release(unique);
      throw err;
    }
  }, runtime ? (promise) => runtime.waitUntil(promise) : undefined);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // The daily sitemap rebuild is pg_cron calling with the service key, which
  // titlesSitemap checks itself. It is answered here, ahead of the caller
  // check and of every other branch, so adding sitemap=refresh to some other
  // request cannot carry that request past the check below.
  if (url.searchParams.get('sitemap') === 'refresh') return titlesSitemap(req, 'refresh');
  // Only the theplot.tv Pages Functions (apps/website/functions) should call
  // anything else. Off until the secret is set on the project: see
  // callerSecret.ts.
  if (!callerAllowed(req)) return callerRefused();
  // What the caller says it knows about this title's keep-list state, so a cold
  // isolate does not load the whole list to answer it again. Anyone can send
  // it, so 'member' is confirmed with one cached one-row read (titleKeepList.ts).
  const keepHint = parseKeepHint(url.searchParams.get('keep'));
  if (url.searchParams.get('plot-content') === '1') {
    const type = url.searchParams.get('type');
    const id = Number(url.searchParams.get('id'));
    const genres = (url.searchParams.get('genres') || '').split(',').map(Number)
      .filter((value) => Number.isInteger(value) && value > 0).slice(0, 10);
    if ((type !== 'movie' && type !== 'tv') || !Number.isInteger(id) || id <= 0) return new Response(null, { status: 400 });
    // The keep check runs inside, before any content read, and does not take a 'member' hint on trust.
    const kept = await pageData.keptPlotContent(type, id, genres, keepHint);
    if (!kept) return new Response(null, { status: 404 });
    // X-Plot-Content-State is 'partial' when an article or similar-titles read failed, so the
    // Cloudflare layer keeps the answer for an hour, not a week. A caller that does not know
    // the header treats the answer as it always did.
    return new Response(JSON.stringify(kept.content), { headers: { 'Content-Type': 'application/json', 'Cache-Control': kept.summaryState === 'unknown' ? 'no-store' : 'public, s-maxage=3600', 'X-Plot-Summary-State': kept.summaryState, 'X-Plot-Content-State': kept.contentState } });
  }
  const sitemapMode = url.searchParams.get('sitemap');
  if (sitemapMode === '1') return titlesSitemap(req, sitemapMode);
  if (url.searchParams.get('index-allowlist') === '1') return titleIndexAllowlist();
  const type = url.searchParams.get('type') === 'tv' ? 'tv' : url.searchParams.get('type') === 'movie' ? 'movie' : null;
  const slug = url.searchParams.get('slug') || '';
  const region = (url.searchParams.get('r') || 'US').toUpperCase().slice(0, 2) || 'US';

  if (!type) return notFound();

  // tmdb_id = trailing integer of the slug (source of truth).
  const m = slug.match(/(\d+)$/);
  const id = m ? Number(m[1]) : NaN;
  if (!Number.isInteger(id) || id <= 0) return notFound();

  const key = Deno.env.get('TMDB_API_KEY');
  if (!key) return page('Plot', '<meta name="robots" content="noindex,follow">', '<p>Temporarily unavailable.</p>', 503, false);

  let data: any;
  try {
    const r = await fetch(
      `${TMDB}/${type}/${id}?api_key=${key}&language=en-US&append_to_response=watch/providers,credits,videos,recommendations,keywords${type === 'movie' ? ',release_dates' : ''}`,
      { signal: AbortSignal.timeout(TMDB_TIMEOUT_MS) },
    );
    if (r.status === 404) return notFound();
    if (!r.ok) return page('Plot', '<meta name="robots" content="noindex,follow">', '<p>Temporarily unavailable.</p>', 502, false);
    data = await r.json();
  } catch {
    return page('Plot', '<meta name="robots" content="noindex,follow">', '<p>Temporarily unavailable.</p>', 502, false);
  }

  // Look up the keep-list before the shared renderer body (starts at `const isMovie`).
  // An adult title is never indexable, keep-list or not, so it skips the lookup.
  // The shared body below works out `isAdult` again for the Cloudflare renderer.
  const adultBeforeLookup = adultTitleReason({ type, id, adult: data.adult, keywords: tmdbKeywordNames(data) }) !== null;
  const keepState = adultBeforeLookup ? 'not-member' as const : await titleIsKeepIndexed(type, id, keepHint);
  const keepIndexed = keepState === 'member';
  let plotContent: PlotContent = { articles: [], similar: [] };
  let summaryState: 'loaded' | 'unknown' = 'loaded';
  if (keepIndexed) {
    try {
      plotContent = await pageData.plotContent(type, id,
        (data.genres || []).map((g: { id: number }) => g.id).filter(Number.isInteger));
    } catch { /* Optional content must not fail the page. */ }
    const editor = await pageData.editorSummary(type, id);
    plotContent.editorSummary = editor.summary;
    summaryState = editor.state;
  }

  const isMovie = type === 'movie';
  const title = (isMovie ? data.title : data.name) || 'Untitled';
  const date = isMovie ? data.release_date : data.first_air_date;
  const yr = year(date);
  const canonicalSlug = `${slugify(title)}-${id}`;

  // Canonicalise the URL (decorative title segment): 301 if it doesn't match.
  // ID-only slugs (/movie/123) used to 200 with a canonical tag; Google filed
  // those as "Alternate page with proper canonical". Redirect instead so only
  // one URL is crawlable.
  if (slug !== canonicalSlug) {
    return new Response(null, {
      status: 301,
      headers: { Location: `${SITE}/${type}/${canonicalSlug}`, 'Cache-Control': 'public, s-maxage=86400' },
    });
  }

  const isAdult = adultTitleReason({ type, id, adult: data.adult, keywords: tmdbKeywordNames(data) }) !== null;

  const canonicalUrl = `${SITE}/${type}/${canonicalSlug}`;
  const poster = img(data.poster_path, 'w342');
  const backdrop = img(data.backdrop_path, 'w1280');
  const posterImage = img(data.poster_path, 'w780') || '';
  // A 2:3 poster crops badly in a wide preview. Use the static brand card
  // when TMDB has no backdrop, without rendering a card through Supabase.
  const shareCard = backdrop || `${SITE}/og-image.png`;
  const [shareW, shareH] = backdrop ? [1280, 720] : [1200, 630];
  const genres = (data.genres || []).map((g: any) => g.name).filter(Boolean);
  const overview: string = data.overview || '';
  const rating = typeof data.vote_average === 'number' && data.vote_average > 0 ? data.vote_average.toFixed(1) : null;

  const runtime = isMovie
    ? (data.runtime ? `${Math.floor(data.runtime / 60)}h ${data.runtime % 60}m` : '')
    : (data.number_of_seasons ? `${data.number_of_seasons} season${data.number_of_seasons === 1 ? '' : 's'}` : '');

  // ── Where to watch (region) ──
  // The providers the apps' Where to watch leaves out (HIDDEN_PROVIDER_IDS in
  // packages/core/availability.js, e.g. Amazon MX Player) are left out here too.
  const regionRaw = data['watch/providers']?.results?.[region] || {};
  const regionData: Record<string, any> = Object.fromEntries(Object.entries(regionRaw).map(([key, list]) =>
    [key, Array.isArray(list) ? list.filter((p: Prov) => !HIDDEN_PROVIDER_IDS.has(p?.provider_id)) : list]));
  // Ad-supported only: a service also listed as a subscription keeps the plain pill.
  const paidIds = new Set([...(regionData.flatrate || []), ...(regionData.free || [])].map((p: Prov) => p?.provider_id));
  const adIds = new Set<number>((regionData.ads || []).map((p: Prov) => p?.provider_id).filter((pid: number) => !paidIds.has(pid)));
  const streaming = dedupeByLabel(dedupe([...(regionData.flatrate || []), ...(regionData.free || []), ...(regionData.ads || [])]), region, adIds);
  const rentBuy = dedupeByLabel(dedupe([...(regionData.rent || []), ...(regionData.buy || [])]), region);
  // Indexable only when the title is on the keep-list AND the adult rule
  // (adultTitleReason, above) clears it. Both renderers decide it here.
  const indexable = keepIndexed === true && !isAdult;
  let inCinemas = false;
  if (isMovie && data.status === 'Released' && date) {
    const days = (Date.now() - new Date(date).getTime()) / 86400000;
    inCinemas = days >= 0 && days <= 90 && streaming.length === 0 && rentBuy.length === 0;
  }
  const saveHref = `${APP}/save?media_type=${type}&tmdb_id=${id}&src=title_page`;
  const available = streaming.length > 0 || rentBuy.length > 0;
  const experimentCopy = available ? 'Save to your watchlist.' : 'Get notified when it streams.';
  const experimentKind = available ? 'save' : 'track';
  // The HTML is shared across cache entries. CSS hides both test placements
  // until the browser receives an explicit "test" flag value.
  const stickyHtml = `<div class="cta-sticky cta-test" role="region" aria-label="Save this title">
    <span>${esc(title)}</span><a class="cta" href="${esc(saveHref)}" data-cta="title_${experimentKind}_sticky">${experimentCopy}</a>
  </div>`;
  // A real control now that the Pages proxy forwards ?r= (it used to build the
  // region from Cloudflare geo alone, so this could only ever be a label).
  // <details> so it works with no JavaScript. The choices are submit buttons in
  // a GET form, not links: crawlers follow links, nofollow or not, and eighteen
  // ?r= links per title had audits counting thousands of near-duplicate,
  // nofollow-only pages. A form lands the reader on the same ?r= URL.
  const regionPill = `<span class="region-status">Showing ${esc(region === 'US' ? 'US' : regionName(region))} availability</span><details class="region">
    <summary><span class="sr-only">Change region: </span>${esc(regionName(region))}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></summary>
    <form class="region-menu" method="get" action="${esc(canonicalUrl)}">${Object.keys(REGION_NAMES).map((code) =>
      `<button type="submit" name="r" value="${code}"${code === region ? ' aria-current="true"' : ''}>${esc(regionName(code))}</button>`
    ).join('')}</form>
  </details>`;

  // The card answers the question the page was found for, so it comes first and
  // names the region in its own heading. The promise in the last shape is only
  // what the alert job does (streaming-arrival-alerts): films, in the app, for
  // the services the member has chosen. A show gets no alert, so it is not
  // offered one. Three shapes: availability, in cinemas,
  // and nothing — the last is the common case across the indexed long tail, so
  // it states the fact once and then gives a reason to act rather than repeating
  // the negative.
  let watchBody: string;
  if (streaming.length || rentBuy.length) {
    const rows = [
      streaming.length
        ? `<div class="watch-row"><span class="watch-label">Stream</span><div class="provs">${streaming.map((p) => provChip(p, region, adIds.has(p.provider_id))).join('')}</div><span class="avail">Included</span></div>`
        : '',
      rentBuy.length
        ? `<div class="watch-row"><span class="watch-label">Rent or buy</span><div class="provs">${rentBuy.map((p) => provChip(p, region)).join('')}</div></div>`
        : '',
    ].filter(Boolean).join('');
    const earns = [...streaming, ...rentBuy].some((p) => signupLinkFor({ offer: p, region }));
    watchBody = `<div class="watch">${rows}</div>
  <div class="card-foot">
    <span class="src">Availability from JustWatch via TMDB. Changes over time.</span>
    <a class="cta" href="${esc(saveHref)}" data-cta="title_save"><span class="cta-control-copy">Save to your Plot</span><span class="cta-test-copy">Save to your watchlist.</span></a>
  </div>${earns ? `\n  ${leaveDialog()}` : ''}`;
  } else if (inCinemas) {
    watchBody = `<div class="answer">
    <div class="answer-text" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span class="badge">In theaters</span>
      <span><span class="answer-hd">Showing in theaters now.</span><span class="answer-sub">Not yet on any streaming service.</span></span>
    </div>
    <div class="answer-act"><a class="cta" href="${esc(saveHref)}" data-cta="title_track">Tell me when it streams</a></div>
  </div>
  <div class="card-foot"><span class="src">Availability from JustWatch via TMDB. Changes over time.</span></div>`;
  } else {
    watchBody = `<div class="answer">
    <div class="answer-text">
      <div class="answer-hd">Not streaming in ${esc(regionName(region))}</div>
      <div class="answer-sub">${isMovie ? 'Save it and Plot tells you in the app when it lands on one of your services.' : 'Save it to your Plot so it’s waiting when it does.'}</div>
    </div>
    <div class="answer-act">
      <a class="cta" href="${esc(saveHref)}" data-cta="title_track">${isMovie ? 'Tell me when it lands' : 'Save to your Plot'}</a>
    </div>
  </div>
  <div class="card-foot"><span class="src">Availability from JustWatch via TMDB. Changes over time.</span></div>`;
  }

  const watchHtml = `<div class="card" id="watch">
  <div class="card-head"><h2>Where to watch in ${esc(regionName(region))}</h2>${regionPill}</div>
  ${watchBody}
</div>`;

  // ── The facts block, beside the synopsis ──
  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? ''
      // US order (Jul 15, 2026): Plot's marketing pages are written for a US reader.
      : `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
  };
  const director = isMovie
    ? (data.credits?.crew || []).find((c: any) => c.job === 'Director')?.name || ''
    : '';
  // The release in the visitor's region (their theatrical date, else the
  // earliest dated release there), falling back to TMDB's primary date, which
  // is often another country's. A date still ahead reads "Releases".
  const regionRelease = (() => {
    const list: { type?: number; release_date?: string }[] =
      data.release_dates?.results?.find((r: any) => r.iso_3166_1 === region)?.release_dates || [];
    const dated = list.filter((r) => r.release_date).sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)));
    const pick = dated.find((r) => r.type === 3) || dated[0];
    return pick?.release_date ? pick.release_date.slice(0, 10) : null;
  })();
  const releaseIso = (isMovie && regionRelease) || date || '';
  const releaseFuture = !!releaseIso && Date.parse(releaseIso) > Date.now();
  const releaseText = releaseIso
    ? `${fmtDate(releaseIso)}${isMovie && regionRelease ? ` · ${region}` : ''}`
    : '';
  const facts: [string, string][] = (isMovie
    ? [
      [releaseFuture ? 'Releases' : 'Released', releaseText],
      ['Runtime', runtime],
      ['Director', director],
      ['TMDB rating', rating ? `${rating} / 10` : ''],
    ]
    : [
      [releaseFuture ? 'Premieres' : 'First aired', date ? fmtDate(date) : ''],
      ['Network', (data.networks || [])[0]?.name || ''],
      ['Episodes', data.number_of_episodes ? String(data.number_of_episodes) : ''],
      ['TMDB rating', rating ? `${rating} / 10` : ''],
    ]).filter(([, v]) => v) as [string, string][];
  const factsHtml = facts.length
    ? `<div class="facts">${facts.map(([k, v]) => `<div class="fact"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('')}</div>`
    : '';

  // ── Cast (top 8) ──
  const cast = (data.credits?.cast || []).slice(0, 8);
  const castHtml = cast.length
    ? `<div class="section"><h2>Cast</h2><div class="cast">${cast.map((c: any) => {
        const face = img(c.profile_path, 'w185');
        return `<figure>${face ? `<img src="${esc(face)}" alt="" loading="lazy">` : '<div class="noface"></div>'}<figcaption><span class="cn">${esc(c.name)}</span>${c.character ? `<br><span class="cc">${esc(c.character)}</span>` : ''}</figcaption></figure>`;
      }).join('')}</div></div>`
    : '';

  // ── Related titles (internal links — crawl fuel) ──
  const recs = (data.recommendations?.results || [])
    .filter((r: any) => r.poster_path && (r.media_type === 'movie' || r.media_type === 'tv' || !r.media_type))
    .slice(0, 12);
  const relHtml = recs.length
    ? `<div class="section"><div class="sec-head"><h2>More like this</h2></div><div class="rel">${recs.map((r: any) => {
        const rType = r.media_type === 'tv' || (!r.media_type && !isMovie) ? 'tv' : (r.media_type === 'movie' ? 'movie' : type);
        const rTitle = r.title || r.name || 'Untitled';
        const href = `${SITE}/${rType}/${slugify(rTitle)}-${r.id}`;
        // alt="": the title is the link's text right under the poster, so naming
        // the image too made a screen reader say every title twice.
        return `<a href="${esc(href)}"><img src="${esc(img(r.poster_path, 'w185'))}" alt="" loading="lazy"><div class="rt">${esc(rTitle)}</div></a>`;
      }).join('')}</div></div>`
    : '';

  // Plot's own links appear only on kept pages. The recommendations above
  // remain a separate legacy block; these links are checked against the keep-list.
  const articlesHtml = indexable && plotContent.articles.length
    ? `<section class="section"><h2>Related stories from Plot</h2><ul class="plot-links">${plotContent.articles.map((article) =>
      `<li><a href="${SITE}/whats-on/${esc(encodeURIComponent(article.slug))}">${esc(article.title)}</a></li>`).join('')}</ul></section>`
    : '';
  const similarHtml = indexable && plotContent.similar.length
    ? `<section class="section"><h2>Similar titles on Plot</h2><div class="rel">${plotContent.similar.map((item) =>
      `<a href="${esc(`${SITE}/${item.media_type === 'tv' ? 'tv' : 'movie'}/${slugify(item.title)}-${Math.trunc(Number(item.tmdb_id)) || 0}`)}">${item.poster_path ? `<img src="${esc(img(item.poster_path, 'w185'))}" alt="" loading="lazy">` : '<span class="noart2"></span>'}<span class="rt">${esc(item.title)}</span></a>`).join('')}</div></section>`
    : '';
  const usReleases: { type?: number; release_date?: string }[] =
    data.release_dates?.results?.find((entry: { iso_3166_1: string }) => entry.iso_3166_1 === 'US')?.release_dates || [];
  const timelineItems = isMovie ? [
    [3, 'Theaters'], [4, 'Digital'],
  ].map(([releaseType, label]) => {
    const iso = usReleases.filter((entry) => entry.type === releaseType && /^\d{4}-\d{2}-\d{2}/.test(entry.release_date || '')
      && !isNaN(Date.parse(entry.release_date!.slice(0, 10))))
      .map((entry) => entry.release_date!.slice(0, 10)).sort()[0];
    return iso ? { label, iso } : null;
  }).filter((entry): entry is { label: string; iso: string } => entry !== null) : [];
  const timelineHtml = indexable && timelineItems.length
    ? `<section class="section"><h2>US release timeline</h2><ol class="plot-timeline">${timelineItems.map((item) =>
      `<li><span>${item.label}</span><time datetime="${item.iso}">${esc(fmtDate(item.iso))}</time></li>`).join('')}</ol></section>`
    : '';

  // TMDB's appended videos are the only source of keys. Only an official
  // YouTube Trailer gets a player; the iframe is created after a click.
  const trailer = (data.videos?.results || []).find((video: any) =>
    video?.site === 'YouTube' && video?.type === 'Trailer' && video?.official === true && /^[A-Za-z0-9_-]{11}$/.test(video.key || ''));
  const trailerKey = trailer?.key || null;
  const trailerHtml = trailerKey ? `<div class="section title-trailer">
    <h2>Official trailer</h2>
    <button class="trailer-play" type="button" data-video-key="${trailerKey}" aria-label="Play the official trailer for ${esc(title)}">
      <img src="https://i.ytimg.com/vi/${trailerKey}/hqdefault.jpg" alt="" loading="lazy">
      <span class="trailer-play-icon" aria-hidden="true">▶</span>
    </button>
  </div>` : '';

  // ── <head>: description, canonical, OG, JSON-LD ──
  const availableOn = streaming.slice(0, 3).map((provider) => provider.provider_name);
  const availabilityDescription = availableOn.length
    ? `Watch ${title}${yr ? ` (${yr})` : ''} on ${availableOn.join(', ')} in ${regionName(region)}. See streaming, rental and purchase options.`
    : inCinemas
      ? `${title}${yr ? ` (${yr})` : ''} is showing in theaters in ${regionName(region)}. Track it on Plot to know when it starts streaming.`
      : `Find where to watch ${title}${yr ? ` (${yr})` : ''} in ${regionName(region)} and track when it becomes available to stream, rent or buy.`;
  // Overview pads the availability line past the "too short" mark; a title
  // with no overview gets a sentence about tracking it instead.
  const desc = clampDescription(`${availabilityDescription} ${overview || 'Get an alert on Plot the day it lands.'}`);
  // The canonical page is always US (crawlers are pinned to US in the
  // Cloudflare proxy), so the title safely includes the region. The fallback
  // candidates drop the region or the year to fit within 60 characters.
  const yrPart = yr ? ` (${yr})` : '';
  const inRegion = ` in ${regionName(region)}`;
  const metaTitle = fitTitle([
    `${title}${yrPart}: where to watch${inRegion} · Plot`,
    `${title}${yrPart}: where to watch · Plot`,
    `Where to watch ${title}${yrPart}${inRegion}`,
    `Where to watch ${title}${yrPart}`,
    `Where to watch ${title}`,
    title,
  ]);
  const actors = (data.credits?.cast || []).slice(0, 8)
    .filter((person: any) => person.name)
    .map((person: any) => ({ '@type': 'Person', name: person.name }));
  const jsonLd = ldjson({
    '@context': 'https://schema.org',
    '@type': isMovie ? 'Movie' : 'TVSeries',
    name: title,
    ...(posterImage ? { image: [posterImage] } : {}),
    description: overview || undefined,
    ...(date ? { datePublished: date } : {}),
    ...(isMovie && date ? { dateCreated: date } : {}),
    ...(director ? { director: { '@type': 'Person', name: director } } : {}),
    ...(actors.length ? { actor: actors } : {}),
    ...(genres.length ? { genre: genres } : {}),
    ...(trailerKey ? { video: {
      '@type': 'VideoObject',
      name: `${title} official trailer`,
      thumbnailUrl: `https://i.ytimg.com/vi/${trailerKey}/hqdefault.jpg`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${trailerKey}`,
      ...(trailer.published_at ? { uploadDate: trailer.published_at } : {}),
    } } : {}),
    url: canonicalUrl,
    publisher: { '@type': 'Organization', name: 'Plot', url: SITE },
  });
  const head = `${indexable ? '' : '<meta name="robots" content="noindex,follow">\n'}<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonicalUrl)}">
<meta property="og:type" content="${isMovie ? 'video.movie' : 'video.tv_show'}">
<meta property="og:title" content="${esc(metaTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonicalUrl)}">
<meta property="og:image" content="${esc(shareCard)}">
<meta property="og:image:width" content="${shareW}">
<meta property="og:image:height" content="${shareH}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(metaTitle)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(shareCard)}">
<script type="application/ld+json">${jsonLd}</script>`;

  // ── Body ──
  // Where to watch leads: the page title promises it and the search that found
  // this page asked for it. Everything else keeps the order it already had.
  const metaBits = [
    yr && !isMovie && data.last_air_date && year(data.last_air_date) !== yr
      ? `${yr}–${year(data.last_air_date)}`
      : yr,
    runtime,
    !isMovie && data.number_of_episodes ? `${data.number_of_episodes} episodes` : '',
    isMovie ? '' : (data.networks || [])[0]?.name || '',
  ].filter(Boolean).map((bit) => esc(bit)).join('<span class="dot">·</span>');

  const body = `${stickyHtml}
<nav class="crumbs" aria-label="Breadcrumb">
  <a href="${SITE}">Home</a><span class="sep">/</span><span>${isMovie ? 'Movies' : 'TV'}</span>${genres[0] ? `<span class="sep">/</span><span>${esc(genres[0])}</span>` : ''}
</nav>

<div class="band${backdrop ? '' : ' noart'}">${backdrop ? `<img src="${esc(backdrop)}" alt="" fetchpriority="high"><div class="scrim"></div>` : ''}</div>
<div class="lead${backdrop ? '' : ' noart'}">
  ${poster ? `<div class="poster"><img src="${esc(poster)}" alt="${esc(title)} poster"></div>` : ''}
  <div class="lead-meta">
    <div class="kind">
      <span class="chip">${isMovie ? 'Movie' : 'TV'}</span>
      ${genres.slice(0, 2).map((g: string) => `<span class="genre">${esc(g)}</span>`).join('')}
    </div>
    <h1 class="title">${esc(title)}</h1>
    ${metaBits ? `<div class="meta">${metaBits}</div>` : ''}
    <a class="cta cta-lead cta-test" href="${esc(saveHref)}" data-cta="title_${experimentKind}_lead">${experimentCopy}</a>
  </div>
</div>

${watchHtml}

<div class="cols">
  <div class="col-main">
    ${indexable && plotContent.editorSummary ? `<section class="plot-editor-summary"><h2>From Plot</h2><p class="overview" style="margin-top:12px">${esc(plotContent.editorSummary)}</p></section>` : ''}
    ${overview ? `<h2>${isMovie ? 'Synopsis' : 'About'}</h2><p class="overview" style="margin-top:12px">${esc(overview)}</p>` : ''}
  </div>
  ${factsHtml}
</div>
${trailerHtml}
${castHtml}
${relHtml}
${articlesHtml}
${similarHtml}
${timelineHtml}
`;

  if (shouldRecordTitles(url.searchParams.get('record'))) recordTitles([
    { media_type: type, tmdb_id: id, title },
    ...recs.map((r: any): IndexedTitle => ({
      media_type: r.media_type === 'tv' || (!r.media_type && !isMovie) ? 'tv' : 'movie',
      tmdb_id: r.id,
      title: r.title || r.name || 'Untitled',
    })).filter((r: IndexedTitle) => Number.isInteger(r.tmdb_id) && r.tmdb_id > 0),
  ]);

  // An adult title keeps the header main has always sent for it.
  const robotsHeaders: Record<string, string> = isAdult ? { 'X-Robots-Tag': 'noindex, follow' } : {};
  // An uncertain keep-list or summary lookup must not cache a partial page.
  if (keepState === 'unknown' || summaryState === 'unknown') {
    const result = page(metaTitle, head, body, 200, false, robotsHeaders);
    if (keepState === 'unknown') result.headers.set('X-Plot-Index-State', 'unknown');
    return result;
  }
  return page(metaTitle, head, body, 200, true, robotsHeaders);
});
