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
import { scheduleTitleIndexWrite, type IndexedTitle } from '../_shared/titlePageIndex.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { renderTitlesSitemap, stripAdultFromSitemapXml } from '../_shared/titleSitemap.js';
import { adultTitleReason, tmdbKeywordNames } from '../_shared/adultTitles.js';
import { signupLinkFor } from '../_shared/signupLinks.generated.js';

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




const GTM_NOSCRIPT = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-PC72PHBN" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;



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
<link rel="stylesheet" href="${SITE}/title-page.css?v=9d4f7f73a963">
<script defer src="${SITE}/title-page.js?v=54b2b60e16ca"></script>
</head>
<body>
${GTM_NOSCRIPT}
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
      ? 'public, s-maxage=86400, stale-while-revalidate=604800'
      : 'no-store',
    ...extraHeaders,
  };
  return new Response(html, { status, headers });
}

function notFound() {
  return page(
    'Not found · Plot',
    '<meta name="robots" content="noindex">',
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
// TMDB gives one link per title and region (its own where-to-watch page, which
// carries JustWatch's click-outs), never a link into each service. Anything
// else is ignored so a pill cannot point somewhere unexpected.
const watchPageUrl = (link: unknown): string | null => {
  try {
    const url = new URL(String(link || ''));
    return url.protocol === 'https:' && url.hostname === 'www.themoviedb.org' ? url.toString() : null;
  } catch {
    return null;
  }
};
// A viewing option. With a link it is a real link that names its action
// ("Watch on Prime Video"); without one it stays a plain label, as before.
// `withAds` marks TMDB's ad-supported bucket; an ad tier's own name sets it too.
// data-provider and data-region are read by the click event in apps/website/title-page.js.
const provChip = (p: Prov, href: string | null, region: string, withAds = false) => {
  const fullName = String(p.provider_name || '');
  const name = fullName.replace(AD_TIER, '').trim() || fullName;
  const ads = withAds || name !== fullName;
  const logo = img(p.logo_path, 'w45') ? `<img src="${esc(img(p.logo_path, 'w45'))}" alt="" loading="lazy">` : '';
  const tier = ads ? ' <span class="prov-tier">with ads</span>' : '';
  if (!href) return `<span class="prov">${logo}<span>${esc(name)}${tier}</span></span>`;
  return `<a class="prov prov-link" href="${esc(href)}" target="_blank" rel="noopener" data-provider="${esc(fullName)}" data-region="${esc(region)}">${logo}<span>Watch on ${esc(name)}${tier}</span><svg class="prov-out" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg><span class="sr-only"> (opens in a new tab)</span></a>`;
};

type SitemapTitle = {
  id?: number;
  media_type?: 'movie' | 'tv';
  title?: string;
  name?: string;
  adult?: boolean;
};

// Seed the sitemap from Plot's tracked catalogue plus TMDB's current discovery
// feeds. Fetching the live feeds means newly popular and newly released titles
// become crawlable within a day, without hardcoding opaque TMDB IDs or
// creating thin duplicate pages.
//
// Built once a day, not per request. This function is public (verify_jwt is
// off so the Pages proxy can fetch it), and a live build is 21 TMDB fetches,
// up to 45 index pages and a service-role upsert, so serving it on demand was
// an amplifier for anyone who added a query parameter the proxy's cache did
// not key on. pg_cron (run_title_sitemap_refresh, migration 20261014090200)
// calls `?sitemap=refresh` with the service bearer; `?sitemap=1` serves the
// stored copy. The one exception is an empty cache, before the first refresh
// has run: that request builds and stores the sitemap so it is never missing.
const admin = () => createClient<Database>(Deno.env.get('SUPABASE_URL')!, serviceKey());

// A sitemap file may hold 50,000 URLs; leave room for the seeded sources.
const INDEX_LIMIT = 45000;
const INDEX_PAGE = 1000; // PostgREST's default max rows per request

const SITEMAP_CACHE = 'public, s-maxage=86400, stale-while-revalidate=604800';

async function buildTitlesSitemap(): Promise<{ xml: string; count: number }> {
  const supabase = admin();
  const titles: { media_type: 'movie' | 'tv'; tmdb_id: number; title: string }[] = [];
  const add = (mt: unknown, rawId: unknown, t: unknown) => {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) return;
    const type = mt === 'tv' ? 'tv' : 'movie';
    titles.push({ media_type: type, tmdb_id: id, title: String(t || '') });
  };

  // Do not cap the tracked catalogue at 1,500. New Thursday seeds can have
  // null popularity and would otherwise fall below that cutoff.
  for (let from = 0; from < INDEX_LIMIT; from += INDEX_PAGE) {
    const { data: tracked, error } = await supabase
      .from('marketing_tracked_titles')
      .select('media_type, tmdb_id, title')
      .order('popularity', { ascending: false })
      .range(from, from + INDEX_PAGE - 1);
    if (error || !tracked?.length) break;
    for (const t of tracked) add(t.media_type, t.tmdb_id, t.title);
    if (tracked.length < INDEX_PAGE) break;
  }

  const { data: snaps } = await supabase
    .from('marketing_trending_snapshots')
    .select('items')
    .order('snapshot_date', { ascending: false })
    .limit(1);
  for (const it of ((snaps?.[0]?.items as unknown[] | null) || [])) add((it as any).media_type, (it as any).tmdb_id, (it as any).title);

  // Every title a title page has rendered or linked to, most recently seen
  // first. last_seen_at moves at most once a week unless the stored title
  // changed (record_title_page_index). This sitemap is the only reader and
  // only uses the order; the 45,000 cap is still above the table, so a week
  // of staleness does not drop a URL.
  for (let from = 0; from < INDEX_LIMIT; from += INDEX_PAGE) {
    const { data: seen, error } = await supabase
      .from('title_page_index')
      .select('media_type, tmdb_id, title')
      .order('last_seen_at', { ascending: false })
      .range(from, from + INDEX_PAGE - 1);
    if (error || !seen?.length) break;
    for (const t of seen) add(t.media_type, t.tmdb_id, t.title);
    if (seen.length < INDEX_PAGE) break;
  }

  const key = Deno.env.get('TMDB_API_KEY');
  if (key) {
    const feeds: { path: string; type: 'movie' | 'tv' }[] = [
      { path: 'trending/movie/week', type: 'movie' },
      { path: 'movie/popular', type: 'movie' },
      { path: 'movie/now_playing', type: 'movie' },
      { path: 'movie/upcoming', type: 'movie' },
      { path: 'trending/tv/week', type: 'tv' },
      { path: 'tv/popular', type: 'tv' },
      { path: 'tv/on_the_air', type: 'tv' },
      { path: 'tv/airing_today', type: 'tv' },
    ];
    const requests = feeds.flatMap(({ path, type }) =>
      [1, 2, 3].map(async (pageNumber) => {
        try {
          const response = await fetch(
            `${TMDB}/${path}?api_key=${key}&language=en-US&page=${pageNumber}`,
          );
          if (!response.ok) return;
          const payload = await response.json();
          for (const item of (payload.results || []) as SitemapTitle[]) {
            if (item.adult === true) continue;
            add(item.media_type || type, item.id, item.title || item.name);
          }
        } catch {
          // The stored catalogue still produces a valid sitemap if one live
          // feed is temporarily unavailable. A partial refresh is preferable
          // to turning the entire sitemap into a 5xx response.
        }
      })
    );
    await Promise.all(requests);
  }

  return renderTitlesSitemap(titles, SITE);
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
    const { count } = await storeTitlesSitemap();
    return new Response(JSON.stringify({ ok: true, url_count: count }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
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

// Remember a rendered page and the related titles it links, so the sitemap
// names the pages crawlers reach through "More like this". Never holds up
// the response: the write is handed to EdgeRuntime.waitUntil, and a failed
// write just means the sitemap learns of the title next time.
function recordTitles(rows: IndexedTitle[]) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  scheduleTitleIndexWrite(rows, async (unique) => {
    const { error } = await admin().rpc('record_title_page_index', { p_rows: unique });
    if (error) reportError('title-page', 'title_page_index write failed:', error.message);
  }, runtime ? (promise) => runtime.waitUntil(promise) : undefined);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const sitemapMode = url.searchParams.get('sitemap');
  if (sitemapMode === '1' || sitemapMode === 'refresh') return titlesSitemap(req, sitemapMode);
  const type = url.searchParams.get('type') === 'tv' ? 'tv' : url.searchParams.get('type') === 'movie' ? 'movie' : null;
  const slug = url.searchParams.get('slug') || '';
  const region = (url.searchParams.get('r') || 'US').toUpperCase().slice(0, 2) || 'US';

  if (!type) return notFound();

  // tmdb_id = trailing integer of the slug (source of truth).
  const m = slug.match(/(\d+)$/);
  const id = m ? Number(m[1]) : NaN;
  if (!Number.isInteger(id) || id <= 0) return notFound();

  const key = Deno.env.get('TMDB_API_KEY');
  if (!key) return page('Plot', '<meta name="robots" content="noindex">', '<p>Temporarily unavailable.</p>', 503, false);

  let data: any;
  try {
    const r = await fetch(
      `${TMDB}/${type}/${id}?api_key=${key}&language=en-US&append_to_response=watch/providers,credits,videos,recommendations,keywords${type === 'movie' ? ',release_dates' : ''}`,
    );
    if (r.status === 404) return notFound();
    if (!r.ok) return page('Plot', '<meta name="robots" content="noindex">', '<p>Temporarily unavailable.</p>', 502, false);
    data = await r.json();
  } catch {
    return page('Plot', '<meta name="robots" content="noindex">', '<p>Temporarily unavailable.</p>', 502, false);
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
  const regionData = data['watch/providers']?.results?.[region] || {};
  const streaming = dedupe([...(regionData.flatrate || []), ...(regionData.free || []), ...(regionData.ads || [])]);
  const rentBuy = dedupe([...(regionData.rent || []), ...(regionData.buy || [])]);
  const watchHref = watchPageUrl(regionData.link);
  // Ad-supported only: a service also listed as a subscription keeps the plain pill.
  const paidIds = new Set([...(regionData.flatrate || []), ...(regionData.free || [])].map((p: Prov) => p?.provider_id));
  const adIds = new Set((regionData.ads || []).map((p: Prov) => p?.provider_id).filter((pid: number) => !paidIds.has(pid)));
  let inCinemas = false;
  if (isMovie && data.status === 'Released' && date) {
    const days = (Date.now() - new Date(date).getTime()) / 86400000;
    inCinemas = days >= 0 && days <= 90 && streaming.length === 0 && rentBuy.length === 0;
  }
  // Affiliate sign-up links, from the same list and matching the apps use
  // (packages/core/signupLinks.js, bundled into _shared). A quiet text link per
  // service, beside the pills and never instead of them: the pills still open
  // the where-to-watch page, and which services are listed, and their order,
  // does not change. Capped at three so a title sold through many Amazon
  // add-ons does not grow a wall of links.
  const signups: { label: string; url: string; service: string; providerId: number }[] = [];
  for (const provider of [...streaming, ...rentBuy]) {
    const link = signupLinkFor({ offer: provider, region });
    if (!link) continue;
    const label = link.via ? `Sign up for ${link.service} on ${link.via}` : `Sign up for ${link.service}`;
    if (signups.length < 3 && !signups.some((s) => s.label === label)) {
      signups.push({ label, url: link.url, service: link.service, providerId: link.providerId });
    }
  }
  const signupRow = signups.length
    ? `<div class="watch-row"><span class="watch-label">No account?</span><div class="signups">${signups.map((s) =>
        `<a class="signup-link" href="${esc(s.url)}" target="_blank" rel="noopener nofollow sponsored" data-signup-service="${esc(s.service)}" data-provider-id="${s.providerId}" data-region="${esc(region)}">${esc(s.label)}<span class="sr-only"> (opens in a new tab)</span></a>`
      ).join('')}</div></div>`
    : '';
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
  const regionPill = `<details class="region">
    <summary>${esc(regionName(region))}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg></summary>
    <form class="region-menu" method="get" action="${esc(canonicalUrl)}">${Object.keys(REGION_NAMES).map((code) =>
      `<button type="submit" name="r" value="${code}"${code === region ? ' aria-current="true"' : ''}>${esc(regionName(code))}</button>`
    ).join('')}</form>
  </details>`;

  // The card answers the question the page was found for, so it comes first and
  // names the region in its own heading. Three shapes: availability, in cinemas,
  // and nothing — the last is the common case across the indexed long tail, so
  // it states the fact once and then gives a reason to act rather than repeating
  // the negative.
  let watchBody: string;
  if (streaming.length || rentBuy.length) {
    const rows = [
      streaming.length
        ? `<div class="watch-row"><span class="watch-label">Stream</span><div class="provs">${streaming.map((p) => provChip(p, watchHref, region, adIds.has(p.provider_id))).join('')}</div><span class="avail">Included</span></div>`
        : '',
      rentBuy.length
        ? `<div class="watch-row"><span class="watch-label">Rent or buy</span><div class="provs">${rentBuy.map((p) => provChip(p, watchHref, region)).join('')}</div></div>`
        : '',
      signupRow,
    ].filter(Boolean).join('');
    watchBody = `<div class="watch">${rows}</div>
  <div class="card-foot">
    <span class="src">Availability from JustWatch via TMDB. Changes over time.${watchHref ? ' Watch links open this title on TMDB, where you can pick your service.' : ''}${signups.length ? ' Plot may earn a commission on sign-ups.' : ''}</span>
    <a class="cta" href="${esc(saveHref)}" data-cta="title_save"><span class="cta-control-copy">Save to your Plot</span><span class="cta-test-copy">Save to your watchlist.</span></a>
  </div>`;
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
      <div class="answer-sub">We'll tell you the day it lands on a service here.</div>
    </div>
    <div class="answer-act">
      <a class="cta" href="${esc(saveHref)}" data-cta="title_track">Tell me when it lands</a>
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
        return `<a href="${esc(href)}"><img src="${esc(img(r.poster_path, 'w185'))}" alt="${esc(rTitle)}" loading="lazy"><div class="rt">${esc(rTitle)}</div></a>`;
      }).join('')}</div></div>`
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
  // No region in the title. The page is one canonical URL whatever the reader's
  // country, so a geo-dependent title gave every crawler location a different
  // one; it also pushed most titles past 60 characters.
  const yrPart = yr ? ` (${yr})` : '';
  const metaTitle = fitTitle([
    `${title}${yrPart}: where to watch · Plot`,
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
  });
  const head = `${isAdult ? '<meta name="robots" content="noindex,follow">\n' : ''}<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonicalUrl)}">
<meta property="og:type" content="${isMovie ? 'video.movie' : 'video.tv_show'}">
<meta property="og:title" content="${esc(metaTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonicalUrl)}">
<meta property="og:image" content="${esc(shareCard)}">
<meta property="og:image:width" content="${shareW}">
<meta property="og:image:height" content="${shareH}">
<meta name="twitter:card" content="summary_large_image">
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
    ${overview ? `<h2>${isMovie ? 'Synopsis' : 'About'}</h2><p class="overview" style="margin-top:12px">${esc(overview)}</p>` : ''}
  </div>
  ${factsHtml}
</div>
${trailerHtml}
${castHtml}
${relHtml}
`;

  recordTitles([
    { media_type: type, tmdb_id: id, title },
    ...recs.map((r: any): IndexedTitle => ({
      media_type: r.media_type === 'tv' || (!r.media_type && !isMovie) ? 'tv' : 'movie',
      tmdb_id: r.id,
      title: r.title || r.name || 'Untitled',
    })).filter((r: IndexedTitle) => Number.isInteger(r.tmdb_id) && r.tmdb_id > 0),
  ]);

  return page(metaTitle, head, body, 200, true, isAdult ? { 'X-Robots-Tag': 'noindex, follow' } : {});
});
