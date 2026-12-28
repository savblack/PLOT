// Per-title meta injection for app.theplot.tv/save?media_type=&tmdb_id=
// Cloudflare Pages Function. The TMDB key comes from env.TMDB_API_KEY.
//
// The /save deep link is where shared title links point (see utils/share.js).
// Serves the SPA shell but rewrites the OG/Twitter tags for the requested title,
// with og:image pointing at the title's TMDB backdrop. The same lookup seeds
// the logged-out preview, so loading /save does not fetch it again from Supabase.
// Crawlers read the share tags without indexing this action route.
//
// Routing: file path functions/save.js → /save (query string passes through).
import { loadTitle } from './_lib/tmdb.js';
import { staticCard, CARD } from './_lib/og-card.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeJson = (value) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (char) => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
}[char]));

export async function onRequest({ request, env }) {
  // From the URL Cloudflare routed, not the Host header: this goes into a
  // self-fetch and into tags that are then cached for everyone.
  const { host, searchParams } = new URL(request.url);
  const mediaType = searchParams.get('media_type') || 'movie';
  const tmdbId = searchParams.get('tmdb_id');

  // Always serve the SPA shell; only the <head> tags differ.
  let html;
  try {
    const shell = await fetch(`https://${host}/index.html`, { headers: { accept: 'text/html' } });
    html = await shell.text();
  } catch {
    return new Response('<!doctype html><meta charset="utf-8"><title>Plot</title>', {
      status: 502, headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  let title = null;
  try {
    title = await loadTitle(env.TMDB_API_KEY, mediaType, tmdbId);
  } catch {
    // leave title null → serve the generic shell
  }

  if (title && title.title) {
    const id = Number(tmdbId);
    const yearStr = title.year ? ` (${title.year})` : '';
    const ogTitle = `${title.title}${yearStr} on Plot`;
    const desc = title.overview
      ? (title.overview.length > 180 ? `${title.overview.slice(0, 177)}…` : title.overview)
      : `Save ${title.title} to your watchlist on Plot.`;
    // A 2:3 poster crops badly in a wide preview. Use the static brand card
    // when TMDB has no backdrop, without rendering a card through Supabase.
    const image = title.backdrop || staticCard(host);
    const [imgW, imgH] = title.backdrop ? [1280, 720] : [CARD.width, CARD.height];
    const imgAlt = title.backdrop ? `${title.title}${yearStr}` : 'plot';
    const url = `https://${host}/save?media_type=${title.type}&tmdb_id=${id}`;
    const tags =
      `<meta property="og:type" content="video.other"/>` +
      `<meta property="og:title" content="${esc(ogTitle)}"/>` +
      `<meta property="og:description" content="${esc(desc)}"/>` +
      `<meta property="og:url" content="${esc(url)}"/>` +
      `<meta property="og:image" content="${esc(image)}"/>` +
      `<meta property="og:image:alt" content="${esc(imgAlt)}"/>` +
      `<meta property="og:image:width" content="${imgW}"/>` +
      `<meta property="og:image:height" content="${imgH}"/>` +
      `<meta name="twitter:card" content="summary_large_image"/>` +
      `<meta name="twitter:title" content="${esc(ogTitle)}"/>` +
      `<meta name="twitter:description" content="${esc(desc)}"/>` +
      `<meta name="twitter:image" content="${esc(image)}"/>` +
      `<meta name="robots" content="noindex, nofollow"/>` +
      `<script type="application/json" id="plot-save-title">${safeJson(title)}</script>` +
      `<title>${esc(ogTitle)}</title>`;

    html = html
      // Drop the static OG/Twitter/title tags so ours are authoritative.
      .replace(/\s*<meta[^>]+property="og:[^"]*"[^>]*>/g, '')
      .replace(/\s*<meta[^>]+name="twitter:[^"]*"[^>]*>/g, '')
      .replace(/\s*<title>[^<]*<\/title>/i, '')
      // Function replacer: a string replacement would interpret `$` patterns in the title.
      .replace('</head>', () => `${tags}</head>`);
  }

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
