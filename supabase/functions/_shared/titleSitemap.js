// Pure sitemap formatting. The slug rule matches the public title-page URL.
import { adultTitleReason } from './adultTitles.js';

const slugify = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80) || 'title';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[c]));

export function renderTitlesSitemap(titles, site = 'https://theplot.tv') {
  const urls = new Map();
  for (const title of titles) {
    const id = Number(title.tmdb_id ?? title.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const type = title.media_type === 'tv' ? 'tv' : 'movie';
    if (adultTitleReason({ type, id, title: title.title || title.name }) !== null) continue;
    // Tracked titles are passed first. Keep their verified canonical spelling
    // if a later discovery feed names the same ID differently.
    if (!urls.has(`${type}:${id}`)) urls.set(`${type}:${id}`, `${site}/${type}/${slugify(title.title || title.name)}-${id}`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls.values()].map((loc) => `<url><loc>${esc(loc)}</loc><changefreq>weekly</changefreq></url>`).join('\n')}
</urlset>`;
  return { xml, count: urls.size };
}

/**
 * Drop adult-flagged titles from an already-stored sitemap. The stored XML
 * (title_sitemap_cache) is rebuilt only by the daily refresh, so the serve path
 * runs this too: a denylist change takes effect on deploy, with no DB write.
 * The slug stands in for the title, so only the denylist and the title keyword
 * rule can match here (TMDB adult=true is applied at build and render time).
 */
export function stripAdultFromSitemapXml(xml) {
  return String(xml).replace(/<url>\s*<loc>([^<]*)<\/loc>[\s\S]*?<\/url>\n?/g, (block, loc) => {
    const m = /\/(movie|tv)\/([^/?#]*)-(\d+)$/.exec(loc);
    if (!m) return block;
    const title = m[2].replace(/-/g, ' ');
    return adultTitleReason({ type: m[1], id: Number(m[3]), title }) === null ? block : '';
  });
}
