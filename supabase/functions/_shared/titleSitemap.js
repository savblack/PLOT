// Pure sitemap formatting. The slug rule matches the public title-page URL.
const slugify = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80) || 'title';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[c]));

// W3C date (YYYY-MM-DD) from a real content timestamp. Never uses now() or
// build time: a missing or unparseable value omits <lastmod> instead.
export function sitemapLastmod(value) {
  if (value == null || value === '') return '';
  const raw = value instanceof Date ? value.toISOString() : String(value);
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}


// Pick the later of two real content timestamps, comparing instants not
// lexical strings, so a +11 offset cannot beat an earlier UTC value.
export function laterContentDate(a, b) {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (Number.isNaN(ta)) return b || '';
  if (Number.isNaN(tb)) return a || '';
  return ta >= tb ? a : b;
}

export function lastmodXml(value) {
  const date = sitemapLastmod(value);
  return date ? `<lastmod>${date}</lastmod>` : '';
}

export function renderTitlesSitemap(titles, site = 'https://theplot.tv') {
  const urls = new Map();
  for (const title of titles) {
    const id = Number(title.tmdb_id ?? title.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const type = title.media_type === 'tv' ? 'tv' : 'movie';
    // Tracked titles are passed first. Keep their verified canonical spelling
    // if a later discovery feed names the same ID differently.
    const key = `${type}:${id}`;
    if (!urls.has(key)) {
      urls.set(key, {
        loc: `${site}/${type}/${slugify(title.title || title.name)}-${id}`,
        lastmod: title.lastmod || title.updated_at || title.last_seen_at || '',
      });
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls.values()].map(({ loc, lastmod }) => `<url><loc>${esc(loc)}</loc>${lastmodXml(lastmod)}<changefreq>weekly</changefreq></url>`).join('\n')}
</urlset>`;
  return { xml, count: urls.size };
}
