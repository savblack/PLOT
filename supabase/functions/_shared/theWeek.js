// "the week": the Monday roundup, published on What's On as its own section.
//
// An issue is a marketing_posts row like any other long-form piece
// (post_type 'guide'), marked with payload.series so the feed can give it its
// own section, filter and page layout. That needs no new post type in the
// database. An issue is published without a review step (Savannah, 18 Dec
// 2026), so the Notion mirror leaves these rows alone.
//
// copy.page_body holds the issue as markdown blocks, one per array entry, in
// the small dialect the letter is written in: `## heading`, a lone
// `![alt](url)` image, an `Image:` caption, a `TRAILER:` line, a numbered or
// bulleted list, and prose with links, *italics* and **bold**. Nothing else is
// interpreted, and everything is escaped before a tag is added.

export const THE_WEEK_SERIES = 'the_week';
// The section's name on the site. The week's releases (post_type 'upcoming')
// are "New releases", so the two do not read alike.
export const THE_WEEK_LABEL = 'This week';
// The filter key in /whats-on?type=. Not a post_type.
export const THE_WEEK_FILTER = 'the_week';
// The site's Content-Security-Policy (apps/website/_headers) only loads
// artwork from here, so an image from any other host is left out.
const IMAGE_HOST = 'https://image.tmdb.org/';
const SAVE_SRC = 'whats_on_week';

const GIF_LINE = /^GIF:\s+\S.+$/;
const IMAGE_BLOCK = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const TRAILER_BLOCK = /^TRAILER: https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/;
const HEADING_BLOCK = /^(#{1,3})\s+(.+)$/;
const CAPTION_PREFIX = 'Image: ';
const CREDIT_PREFIX = 'Chart and title artwork:';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** @param {{ post_type?: string | null, payload?: { series?: string | null } | null } | null | undefined} post */
export const isTheWeek = (post) =>
  post?.post_type === 'guide' && post?.payload?.series === THE_WEEK_SERIES;

const weekLabel = (iso) => {
  const [year, month, day] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', timeZone: 'UTC',
  });
};

/** The page title of an issue: "This week in movies and TV, November 2". */
export const theWeekTitle = (isoDate) => `This week in movies and TV, ${weekLabel(isoDate)}`;

/** One row per issue date, so drafting the same Monday again updates it. */
export const theWeekTopicKey = (isoDate) => `${THE_WEEK_SERIES}:${isoDate}`;

// The caption links the full-size original. The page hero does not need it.
const firstTmdbImage = (text) => {
  const match = String(text ?? '').match(/https:\/\/image\.tmdb\.org\/[^\s)]+/);
  return match ? match[0].replace('/t/p/original/', '/t/p/w1280/') : '';
};

/**
 * Turn an issue's markdown body into what the row stores.
 *
 * GIF: lines are production notes and never publish. An image the site cannot
 * load (the branded cover is a local file; a screenshot may sit on any host)
 * is dropped together with its caption. The first one dropped is the cover,
 * and its caption names the plain artwork it was made from, which becomes the
 * page's hero image.
 *
 * @param {string} body
 * @returns {{ blocks: string[], heroImage: string }}
 */
export const theWeekBlocks = (body) => {
  const parts = String(body ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !GIF_LINE.test(line.trim()))
    .join('\n')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);

  const blocks = [];
  let heroImage = '';
  let coverSeen = false;
  for (let i = 0; i < parts.length; i++) {
    const image = parts[i].match(IMAGE_BLOCK);
    if (image && !image[2].startsWith(IMAGE_HOST)) {
      const caption = parts[i + 1]?.startsWith(CAPTION_PREFIX) ? parts[i + 1] : '';
      if (!coverSeen) {
        coverSeen = true;
        heroImage = firstTmdbImage(caption);
      }
      if (caption) i++;
      continue;
    }
    blocks.push(parts[i]);
  }
  return { blocks, heroImage };
};

/**
 * The marketing_posts fields for one issue. Status and timing are the
 * caller's: this only shapes the content.
 *
 * @param {{ date: string, previewText?: string, body: string }} issue
 */
export const theWeekPostFields = (issue) => {
  const { blocks, heroImage } = theWeekBlocks(issue.body);
  return {
    post_type: 'guide',
    topic_key: theWeekTopicKey(issue.date),
    payload: { series: THE_WEEK_SERIES, issue_date: issue.date },
    tmdb_refs: [],
    copy: {
      page_title: theWeekTitle(issue.date),
      page_body: blocks,
      dek: String(issue.previewText ?? '').trim(),
      ...(heroImage ? { hero_image: heroImage } : {}),
    },
  };
};

const safeHref = (escapedUrl, saveSrc) => {
  // The URL has been through esc(), so a query's & is &amp; here. Undo that
  // before parsing; the parsed URL is escaped again on the way out.
  let parsed;
  try {
    parsed = new URL(escapedUrl
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const isSave = parsed.hostname === 'app.theplot.tv' && parsed.pathname === '/save';
  // The letter's save links say src=newsletter. On the site the same link is a
  // What's On save, so it is counted as one.
  if (isSave) parsed.searchParams.set('src', saveSrc);
  return { href: esc(parsed.toString()), isSave };
};

const inlineHtml = (raw, saveSrc) => {
  let html = esc(raw);
  html = html.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_whole, text, url) => {
    const link = safeHref(url, saveSrc);
    if (!link) return text;
    return `<a href="${link.href}"${link.isSave ? ' data-cta="article_save"' : ''}>${text}</a>`;
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return html;
};

export const THE_WEEK_CSS = `
  .post-body.tw h2 { font-size: 0.78rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink); margin: 44px 0 18px; padding-top: 18px; border-top: 1px solid var(--hair); }
  .post-body.tw a { color: var(--ink); text-decoration: underline; text-underline-offset: 2px; }
  .post-body.tw .tw-fig { margin: 0 0 8px; }
  .post-body.tw .tw-fig img { display: block; width: 100%; height: auto; border-radius: 12px; border: 1px solid var(--hair); }
  .post-body.tw p.tw-cap, .post-body.tw p.tw-credit { font-size: 0.78rem; line-height: 1.5; color: var(--mut); margin-bottom: 22px; }
  .post-body.tw p.tw-credit { margin-top: 28px; }
  .post-body.tw .tw-video { position: relative; width: 100%; aspect-ratio: 16/9; margin: 0 0 16px; border-radius: 12px; overflow: hidden; background: var(--inkfill); }
  .post-body.tw .tw-video iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; }
  .post-body.tw ol, .post-body.tw ul { margin: 0 0 24px; padding-left: 1.4em; color: var(--body); font-size: 1.06rem; }
  .post-body.tw li { margin-bottom: 8px; }
`;

/**
 * Render one stored block as HTML for the article page.
 * @param {string} text
 * @param {{ lede?: boolean, saveSrc?: string }} [opts] saveSrc is the `src` a save link is counted under
 */
export const renderTheWeekBlock = (text, { lede = false, saveSrc = SAVE_SRC } = {}) => {
  const raw = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw || GIF_LINE.test(raw)) return '';
  const lines = raw.split('\n');
  const inline = (part) => inlineHtml(part, saveSrc);

  const image = raw.match(IMAGE_BLOCK);
  if (image) {
    if (!image[2].startsWith(IMAGE_HOST)) return '';
    return `<figure class="tw-fig"><img src="${esc(image[2])}" alt="${esc(image[1])}" loading="lazy"></figure>`;
  }
  const trailer = raw.match(TRAILER_BLOCK);
  if (trailer) {
    return `<div class="tw-video"><iframe src="https://www.youtube-nocookie.com/embed/${trailer[1]}?rel=0" title="Watch the official trailer" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
  }
  const heading = lines.length === 1 ? raw.match(HEADING_BLOCK) : null;
  if (heading) return `<h2>${inline(heading[2])}</h2>`;
  if (raw.startsWith(CAPTION_PREFIX)) return `<p class="tw-cap">${inline(raw)}</p>`;
  if (raw.startsWith(CREDIT_PREFIX)) return `<p class="tw-credit">${inline(raw)}</p>`;
  if (lines.every((line) => /^\d+\.\s+/.test(line))) {
    return `<ol>${lines.map((line) => `<li>${inline(line.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>`;
  }
  if (lines.every((line) => /^[-*]\s+/.test(line))) {
    return `<ul>${lines.map((line) => `<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  return `<p${lede ? ' class="lede"' : ''}>${inline(lines.join(' '))}</p>`;
};

/** A block's words with the markdown taken out, for word counts and excerpts. */
export const theWeekPlainText = (text) => {
  const raw = String(text ?? '').trim();
  if (IMAGE_BLOCK.test(raw) || TRAILER_BLOCK.test(raw) || GIF_LINE.test(raw)) return '';
  return raw
    .replace(/^#{1,3}\s+/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
};
