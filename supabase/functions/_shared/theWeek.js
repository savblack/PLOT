// "the week": the Monday roundup, published on What's On as its own section.
//
// An issue is a marketing_posts row like any other long-form piece
// (post_type 'guide'), marked with payload.series so the feed can give it its
// own section, filter and page layout. That keeps it on the existing review
// board and needs no new post type in the database.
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

const safeHref = (escapedUrl) => {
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
  if (isSave) parsed.searchParams.set('src', SAVE_SRC);
  return { href: esc(parsed.toString()), isSave };
};

const inlineHtml = (raw) => {
  let html = esc(raw);
  html = html.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_whole, text, url) => {
    const link = safeHref(url);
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
 * @param {{ lede?: boolean }} [opts]
 */
export const renderTheWeekBlock = (text, { lede = false } = {}) => {
  const raw = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw || GIF_LINE.test(raw)) return '';
  const lines = raw.split('\n');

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
  if (heading) return `<h2>${inlineHtml(heading[2])}</h2>`;
  if (raw.startsWith(CAPTION_PREFIX)) return `<p class="tw-cap">${inlineHtml(raw)}</p>`;
  if (raw.startsWith(CREDIT_PREFIX)) return `<p class="tw-credit">${inlineHtml(raw)}</p>`;
  if (lines.every((line) => /^\d+\.\s+/.test(line))) {
    return `<ol>${lines.map((line) => `<li>${inlineHtml(line.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>`;
  }
  if (lines.every((line) => /^[-*]\s+/.test(line))) {
    return `<ul>${lines.map((line) => `<li>${inlineHtml(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  return `<p${lede ? ' class="lede"' : ''}>${inlineHtml(lines.join(' '))}</p>`;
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

// ── Notion review page ────────────────────────────────────────────
// The review board shows the issue as it will read: headings, artwork,
// trailers and working links, not raw markdown.

const NOTION_TEXT_LIMIT = 2000;

const notionText = (content, { link = null, italic = false, bold = false } = {}) => {
  const out = [];
  for (let i = 0; i < content.length; i += NOTION_TEXT_LIMIT) {
    out.push({
      type: 'text',
      text: { content: content.slice(i, i + NOTION_TEXT_LIMIT), ...(link ? { link: { url: link } } : {}) },
      ...(italic || bold ? { annotations: { italic, bold } } : {}),
    });
  }
  return out;
};

const emphasis = (raw, link) => {
  const out = [];
  const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let match;
  while ((match = pattern.exec(raw))) {
    if (match.index > last) out.push(...notionText(raw.slice(last, match.index), { link }));
    out.push(...notionText(match[1] ?? match[2], { link, bold: match[1] != null, italic: match[2] != null }));
    last = match.index + match[0].length;
  }
  if (last < raw.length) out.push(...notionText(raw.slice(last), { link }));
  return out;
};

const notionRichText = (raw) => {
  const out = [];
  const pattern = /\[([^\]]+)\]\((https?:[^)\s]+)\)/g;
  let last = 0;
  let match;
  while ((match = pattern.exec(raw))) {
    if (match.index > last) out.push(...emphasis(raw.slice(last, match.index), null));
    out.push(...emphasis(match[1], match[2]));
    last = match.index + match[0].length;
  }
  if (last < raw.length) out.push(...emphasis(raw.slice(last), null));
  // Notion allows 100 rich text items in a block.
  return out.slice(0, 100);
};

const notionBlock = (type, raw) => ({ object: 'block', type, [type]: { rich_text: notionRichText(raw) } });

/**
 * Notion blocks for an issue's stored body.
 * @param {string[]} pageBody
 */
export const theWeekNotionBlocks = (pageBody) => {
  const blocks = [];
  for (const entry of Array.isArray(pageBody) ? pageBody : []) {
    const raw = String(entry ?? '').trim();
    if (!raw) continue;
    const lines = raw.split('\n');
    const image = raw.match(IMAGE_BLOCK);
    if (image) {
      if (image[2].startsWith(IMAGE_HOST)) {
        blocks.push({ object: 'block', type: 'image', image: { type: 'external', external: { url: image[2] } } });
      }
      continue;
    }
    const trailer = raw.match(TRAILER_BLOCK);
    if (trailer) {
      blocks.push({
        object: 'block',
        type: 'video',
        video: { type: 'external', external: { url: `https://www.youtube.com/watch?v=${trailer[1]}` } },
      });
      continue;
    }
    const heading = lines.length === 1 ? raw.match(HEADING_BLOCK) : null;
    if (heading) {
      blocks.push(notionBlock('heading_3', heading[2]));
      continue;
    }
    if (lines.every((line) => /^\d+\.\s+/.test(line))) {
      for (const line of lines) blocks.push(notionBlock('numbered_list_item', line.replace(/^\d+\.\s+/, '')));
      continue;
    }
    if (lines.every((line) => /^[-*]\s+/.test(line))) {
      for (const line of lines) blocks.push(notionBlock('bulleted_list_item', line.replace(/^[-*]\s+/, '')));
      continue;
    }
    blocks.push(notionBlock('paragraph', lines.join(' ')));
  }
  return blocks;
};
