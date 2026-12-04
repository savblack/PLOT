// Sitemap of public profiles for app.theplot.tv/u/<username>.
// Cloudflare Pages Function — port of api/sitemap-profiles.js.
// Only public_profiles (is_public = true) are listed.
// Routing: file path functions/sitemap-profiles.xml.js → /sitemap-profiles.xml.
//
// While public profiles are hidden (PUBLIC_PROFILES_ENABLED in
// packages/core/features.js) the sitemap is served empty and Supabase is not
// asked: /u/<username> then only leads Home, so no profile should be listed.
// robots.txt and sitemap.xml still point here, so the URL keeps answering 200.
import { cachePage } from './_lib/edgeCache.js';
import { PUBLIC_PROFILES_ENABLED } from '../packages/core/features.js';

const SUPABASE_URL = 'https://mkegtssedjyqldysvzga.supabase.co';
const ANON_KEY = 'sb_publishable_sbB7Jrs3Uz97Xm3qiuQgOQ_7dg6kKWk';

async function sitemap({ request }, profilesEnabled) {
  const host = request.headers.get('host') || 'app.theplot.tv';
  let rows = [];
  let loaded = !profilesEnabled;
  if (profilesEnabled) try {
    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/public_profiles?select=username&order=username.asc&limit=5000`,
      { headers: { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}` } },
    );
    if (!r.ok) throw new Error(`public profiles -> ${r.status}`);
    const json = await r.json();
    if (Array.isArray(json)) rows = json;
    loaded = true;
  } catch { /* serve an empty urlset on failure */ }

  const urls = rows
    .filter((p) => p && p.username)
    .map((p) => `<url><loc>https://${host}/u/${encodeURIComponent(p.username)}</loc><changefreq>weekly</changefreq></url>`)
    .join('\n');

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`,
    {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': loaded ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'no-store',
      },
    },
  );
}

/**
 * The handler with the switch as an argument, so the "on" behaviour stays
 * tested while the switch is off.
 * @param {{ request: Request, waitUntil?: (p: Promise<unknown>) => void }} context
 * @param {{ profilesEnabled?: boolean }} [options]
 */
export function handleProfileSitemap(context, { profilesEnabled = PUBLIC_PROFILES_ENABLED } = {}) {
  return cachePage(context.request, () => sitemap(context, profilesEnabled), context.waitUntil);
}

export async function onRequest(context) {
  return handleProfileSitemap(context);
}
