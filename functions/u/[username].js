// Per-profile SSR + meta injection for app.theplot.tv/u/<username>.
// Cloudflare Pages Function — port of api/profile.js (Node `(req,res)` → Pages
// `onRequest`). Logic is unchanged; only the request/response plumbing differs.
//
// The app is a Vite SPA — index.html ships static OG tags and an empty #root, so
// every shared profile link would otherwise unfurl with the same generic card and
// crawlers would see no content. This serves the SPA shell but, for a PUBLIC
// profile, rewrites the OG/Twitter/title tags, adds ProfilePage/Person JSON-LD,
// and injects a server-rendered snapshot into #root. Humans boot the SPA, which
// replaces #root on mount. Private/unknown handles get a noindex plain shell.
//
// While public profiles are hidden (PUBLIC_PROFILES_ENABLED in
// packages/core/features.js) every handle is treated like a private one: the
// plain shell, noindex, nothing read from Supabase. The app then sends the
// link Home. Not a 404, so an old shared link still opens Plot.
//
// Routing: file path functions/u/[username].js → /u/<username>.
import { ogCard } from '../_lib/og-card.js';
import { colors } from '../../packages/core/tokens.js';
import { isSectionEnabled } from '../../packages/core/profileFields.js';
import { cachePage } from '../_lib/edgeCache.js';
import { PUBLIC_PROFILES_ENABLED } from '../../packages/core/features.js';

// Warm dark neutrals + the green accent from the canonical token source.
const D = { ...colors.light, ...colors.dark };

const SUPABASE_URL = 'https://mkegtssedjyqldysvzga.supabase.co';
// Publishable key — the same one the client ships. Replaces the legacy anon
// JWT, which stops working when legacy API keys are disabled.
const ANON_KEY = 'sb_publishable_sbB7Jrs3Uz97Xm3qiuQgOQ_7dg6kKWk';

const SITE = 'https://theplot.tv';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ldjson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const TMDB_IMG = (p, s = 'w185') => (p ? `https://image.tmdb.org/t/p/${s}${p}` : null);

const slugify = (s) =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'title';

const titleHref = (mediaType, id, title) =>
  `${SITE}/${mediaType === 'tv' ? 'tv' : 'movie'}/${slugify(title)}-${id}`;

const headers = { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}` };
const countOf = (r) => parseInt((r.headers.get('content-range') || '0-0/0').split('/')[1], 10) || 0;

const rpc = (name, args) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
});

async function loadProfile(handle) {
  // get_profile_card, not public_profiles: it carries profile_sections, and as
  // anon it only ever returns public profiles.
  const pRes = await rpc('get_profile_card', { p_username: handle });
  const rows = await pRes.json().catch(() => []);
  const p = Array.isArray(rows) ? rows[0] : null;
  if (!p || !p.is_public) return null;

  const base = `${SUPABASE_URL}/rest/v1`;
  const [cRes, fRes, revRes, ratedRes, topRes] = await Promise.all([
    fetch(`${base}/history?user_id=eq.${p.id}&select=id`, { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } }),
    // follows rows are readable only by the two people in them, so anon has
    // to go through the counting RPC (a direct count always came back 0).
    rpc('get_follow_counts', { p_target: p.id }),
    fetch(`${base}/history?user_id=eq.${p.id}&note=not.is.null&select=id`, { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } }),
    fetch(`${base}/history?user_id=eq.${p.id}&select=rating&rating=not.is.null`, { headers }),
    fetch(`${base}/user_top_lists?user_id=eq.${p.id}&select=list_type,rank,tmdb_id,media_type,title,poster_path&order=rank.asc`, { headers }),
  ]);
  const rated = await ratedRes.json().catch(() => []);
  const top = await topRes.json().catch(() => []);
  const counts = await fRes.json().catch(() => []);
  // Section toggles are layout; the snapshot follows the same layout as the app.
  const shown = (key) => isSectionEnabled(p.profile_sections, key);
  return {
    ...p,
    watchCount: countOf(cRes),
    followers: Number((Array.isArray(counts) ? counts[0] : null)?.followers) || 0,
    reviews: countOf(revRes),
    avgRating: Array.isArray(rated) && rated.length ? (rated.reduce((s, r) => s + r.rating, 0) / rated.length).toFixed(1) : null,
    topMovies: shown('topMovies') ? (Array.isArray(top) ? top : []).filter((t) => t.list_type === 'movies').slice(0, 10) : [],
    topTv: shown('topTv') ? (Array.isArray(top) ? top : []).filter((t) => t.list_type === 'tv').slice(0, 10) : [],
  };
}

const posterRow = (label, items) =>
  items.length
    ? `<section style="margin-top:34px"><h2 style="font-family:'Gabarito', 'DM Sans', system-ui, sans-serif;font-weight:400;font-size:1.5rem;margin:0 0 14px">${esc(label)}</h2>` +
      `<div style="display:flex;gap:12px;flex-wrap:wrap">` +
      items.map((t) => {
        const src = TMDB_IMG(t.poster_path, 'w185');
        return `<a href="${esc(titleHref(t.media_type, t.tmdb_id, t.title))}" style="text-decoration:none;width:104px">` +
          (src ? `<img src="${esc(src)}" alt="${esc(t.title)}" loading="lazy" style="width:104px;height:156px;object-fit:cover;border-radius:8px;display:block">` : '') +
          `<div style="font-size:0.74rem;color:${D.textSecondary};margin-top:6px;line-height:1.3">${esc(t.title)}</div></a>`;
      }).join('') +
      `</div></section>`
    : '';

function seoSnapshot(p) {
  const name = (p.display_name || p.username).replace(/\b([a-z])/g, (m) => m.toUpperCase());
  const stat = (n, l) => n ? `<div style="text-align:center"><div style="font-family:'Gabarito', 'DM Sans', system-ui, sans-serif;font-size:1.9rem;line-height:1">${esc(n)}</div><div style="font-size:0.68rem;letter-spacing:0.1em;text-transform:uppercase;color:${D.textMuted};margin-top:4px">${esc(l)}</div></div>` : '';
  const avatar = p.avatar_url
    ? `<img src="${esc(p.avatar_url)}" alt="" width="84" height="84" style="border-radius:50%;object-fit:cover;border:2px solid ${D.accent}">`
    : '';
  return `<div id="seo-snapshot" style="max-width:760px;margin:0 auto;padding:64px 24px;color:${D.textPrimary};font-family:'DM Sans',system-ui,sans-serif;background:${D.bg};min-height:100vh">
  <header style="display:flex;align-items:center;gap:20px">${avatar}
    <div><h1 style="font-family:'Gabarito', 'DM Sans', system-ui, sans-serif;font-weight:400;font-size:2.4rem;margin:0;line-height:1">${esc(name)}${p.is_premium ? ' <span style="color:${D.accent}">●</span>' : ''}</h1>
    <div style="color:${D.textSecondary};margin-top:6px">@${esc(p.username)} · on plot</div></div>
  </header>
  <div style="display:flex;gap:40px;margin-top:28px">${stat(p.followers, 'Followers')}${stat(p.watchCount, 'Watched')}${stat(p.reviews, 'Reviews')}${stat(p.avgRating, 'Avg rating')}</div>
  ${posterRow('Top films', p.topMovies)}
  ${posterRow('Top TV', p.topTv)}
  <p style="margin-top:40px"><a href="/signup?ref=${encodeURIComponent(p.username)}&amp;src=profile" data-cta="profile_ssr" style="display:inline-block;border:1.5px solid ${D.textPrimary};color:${D.textPrimary};text-decoration:none;font-weight:600;padding:0.7rem 1.3rem;border-radius:999px">Follow ${esc(name)} on plot →</a></p>
</div>`;
}

async function profilePage({ request, params }, profilesEnabled) {
  // From the URL Cloudflare routed, not the Host header: this goes into a
  // self-fetch and into tags that are then cached for everyone.
  const { host } = new URL(request.url);
  const raw = Array.isArray(params?.username) ? params.username[0] : params?.username;
  const handle = (raw || '').replace(/^@/, '').trim().toLowerCase();

  let html;
  try {
    const shell = await fetch(`https://${host}/index.html`, { headers: { accept: 'text/html' } });
    html = await shell.text();
  } catch {
    return new Response('<!doctype html><meta charset="utf-8"><title>plot</title>', {
      status: 502, headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  let profile = null;
  try { if (handle && profilesEnabled) profile = await loadProfile(handle); } catch { profile = null; }

  if (profile) {
    const name = profile.display_name || profile.username;
    const title = `${name} on plot`;
    const desc = profile.watchCount
      ? `@${profile.username} has tracked ${profile.watchCount} film${profile.watchCount === 1 ? '' : 's'} & shows on plot${profile.followers ? `, with ${profile.followers} follower${profile.followers === 1 ? '' : 's'}` : ''}. See their taste.`
      : `See what @${profile.username} is watching — their film & TV taste on plot.`;
    // The branded profile card: avatar, name, stats — see _lib/og-card.js.
    const image = ogCard(host, { u: profile.username });
    const url = `https://${host}/u/${encodeURIComponent(profile.username)}`;
    const jsonLd = ldjson({
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'Person',
        name,
        alternateName: `@${profile.username}`,
        ...(profile.avatar_url ? { image: profile.avatar_url } : { image }),
        url,
        interactionStatistic: [
          ...(profile.followers ? [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/FollowAction', userInteractionCount: profile.followers }] : []),
          ...(profile.watchCount ? [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/WatchAction', userInteractionCount: profile.watchCount }] : []),
        ],
      },
    });
    const tags =
      `<meta property="og:type" content="profile"/>` +
      `<meta property="og:title" content="${esc(title)}"/>` +
      `<meta property="og:description" content="${esc(desc)}"/>` +
      `<meta property="og:url" content="${esc(url)}"/>` +
      `<meta property="og:image" content="${esc(image)}"/>` +
      `<meta property="og:image:width" content="1200"/>` +
      `<meta property="og:image:height" content="630"/>` +
      `<meta name="twitter:card" content="summary_large_image"/>` +
      `<meta name="twitter:title" content="${esc(title)}"/>` +
      `<meta name="twitter:description" content="${esc(desc)}"/>` +
      `<meta name="twitter:image" content="${esc(image)}"/>` +
      `<link rel="canonical" href="${esc(url)}"/>` +
      `<title>${esc(title)}</title>` +
      `<script type="application/ld+json">${jsonLd}</script>`;

    html = html
      .replace(/\s*<meta[^>]+property="og:[^"]*"[^>]*>/g, '')
      .replace(/\s*<meta[^>]+name="twitter:[^"]*"[^>]*>/g, '')
      .replace(/\s*<title>[^<]*<\/title>/i, '')
      // Function replacers: a string replacement interprets `$&`, `$1` and
      // friends, and a display name is user text that may contain them.
      .replace('</head>', () => `${tags}</head>`)
      // Server-rendered snapshot for crawlers; React replaces #root on mount.
      .replace('<div id="root"></div>', () => `<div id="root">${seoSnapshot(profile)}</div>`);
  } else {
    // Private or unknown handle, or profiles hidden: don't index a content-less shell.
    html = html.replace('</head>', `<meta name="robots" content="noindex"/></head>`);
  }

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Never retain an unknown or private handle. A successful public profile
      // is rendered only from anonymous-safe RPCs, but the owner can make it
      // private at any moment, and this snapshot (name, bio, recent titles)
      // would otherwise keep serving for an hour afterwards. Ten minutes.
      'Cache-Control': profile ? 'public, s-maxage=600, stale-while-revalidate=600' : 'no-store',
      // The header as well as the meta tag, so a crawler that never parses
      // the shell still drops a profile it indexed before profiles were hidden.
      ...(profile ? {} : { 'X-Robots-Tag': 'noindex' }),
    },
  });
}

/**
 * The handler with the switch as an argument, so the "on" behaviour stays
 * tested while the switch is off.
 * @param {{ request: Request, params?: Record<string, string | string[]>, waitUntil?: (p: Promise<unknown>) => void }} context
 * @param {{ profilesEnabled?: boolean }} [options]
 */
export function handleProfilePage(context, { profilesEnabled = PUBLIC_PROFILES_ENABLED } = {}) {
  return cachePage(context.request, () => profilePage(context, profilesEnabled), context.waitUntil);
}

export async function onRequest(context) {
  return handleProfilePage(context);
}
