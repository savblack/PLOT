// Turns the report (weekly-report.mjs buildReport) into one HTML email and one
// plain-text copy of it.
//
// It is built to be short: a three-line summary, then compact sections. A
// section with nothing to say is one gray line, and a number sits on one row
// with last week's beside it. Keep it that way; see the length budget at the
// top of sections.mjs.
//
// Plot's look, for an email client: cream ground, soft charcoal ink, one
// surface card, hairlines for structure. The accent is used once, on the
// thin rule under the wordmark; links are the accent's text shade, which is
// the shade that clears contrast on cream. Colors are the light tokens in
// packages/core/tokens.js, typed here because an email cannot read a CSS
// variable. Tables and inline styles only: Outlook ignores the rest.

const BG = '#F8F2EA';
const SURFACE = '#FFFCF7';
const INK = '#292924';
const SECONDARY = '#5F5A52';
const MUTED = '#6B655D';
const HAIRLINE = '#E9E0D2';
const ACCENT = '#E05578';
const ACCENT_TEXT = '#B83558';
const SANS = "'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif";
const DISPLAY = "'Gabarito','DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif";

export const esc = (text) => String(text ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

// Only http(s) links are ever written into the email. Titles and bodies come
// from pull requests, comments and Buffer, so a `javascript:` or `data:` href
// must not survive.
const safeHref = (href) => (/^https?:\/\//i.test(String(href || '')) ? String(href) : null);

const link = (href, label) => {
  const safe = safeHref(href);
  if (!safe) return esc(label);
  return `<a href="${esc(safe)}" style="color:${ACCENT_TEXT};text-decoration:underline;">${esc(label)}</a>`;
};

const small = `font-family:${SANS};font-size:13px;line-height:18px;color:${MUTED};`;

const statsBlock = (block) => {
  const rows = block.rows.map((row) => {
    const aside = row.previous != null ? `last week ${esc(row.previous)}` : esc(row.note || '');
    return `<tr>
<td style="padding:3px 0;font-family:${SANS};font-size:14px;line-height:20px;color:${SECONDARY};">${esc(row.label)}</td>
<td align="right" style="padding:3px 0 3px 10px;font-family:${SANS};font-size:14px;line-height:20px;color:${INK};font-weight:600;white-space:nowrap;">${esc(row.value)}${aside ? ` <span style="font-size:12px;font-weight:400;color:${MUTED};">${aside}</span>` : ''}</td>
</tr>`;
  }).join('\n');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 6px;">${rows}</table>`;
};

const listBlock = (block) => {
  const items = block.items.map((item) => {
    const main = item.href ? link(item.href, item.text) : esc(item.text);
    const meta = item.meta ? ` <span style="font-size:12px;color:${MUTED};">${esc(item.meta)}</span>` : '';
    const detail = item.detail ? `<br><span style="font-size:13px;line-height:18px;color:${SECONDARY};">${esc(item.detail)}</span>` : '';
    const links = item.links?.length
      ? ` <span style="font-size:12px;color:${MUTED};white-space:nowrap;">${item.links.map((l) => link(l.href, l.label)).join(' · ')}</span>`
      : '';
    return `<tr><td width="14" valign="top" style="padding:3px 0;font-family:${SANS};font-size:14px;line-height:20px;color:${MUTED};">&bull;</td><td style="padding:3px 0;font-family:${SANS};font-size:14px;line-height:20px;color:${INK};">${main}${links}${meta}${detail}</td></tr>`;
  }).join('\n');
  const more = block.more
    ? `<p style="margin:2px 0 6px 14px;${small}">${block.more.href ? link(block.more.href, block.more.text) : esc(block.more.text)}</p>`
    : '';
  const table = block.items.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 4px;">${items}</table>`
    : '';
  return `${table}${more}`;
};

const noteBlock = (block) => (
  block.tone === 'quiet'
    ? `<p style="margin:0 0 6px;${small}">${esc(block.text)}</p>`
    : `<p style="margin:0 0 6px;font-family:${SANS};font-size:14px;line-height:20px;font-weight:600;color:${INK};">${esc(block.text)}</p>`
);

const blockHtml = (block) => (
  block.kind === 'stats' ? statsBlock(block)
    : block.kind === 'list' ? listBlock(block)
      : noteBlock(block)
);

const heading = (title) => `<h2 style="margin:0 0 4px;font-family:${DISPLAY};font-size:16px;line-height:22px;font-weight:700;letter-spacing:-0.01em;color:${INK};">${esc(title)}</h2>`;

const cell = (inner, first) => `<tr><td style="padding:12px 20px 8px;${first ? '' : `border-top:1px solid ${HAIRLINE};`}">${inner}</td></tr>`;

// A section with nothing to say: its name and one gray line, on one row.
const sectionHtml = (section, index) => (
  section.collapsed
    ? cell(`<p style="margin:0 0 4px;${small}"><span style="font-weight:600;color:${SECONDARY};">${esc(section.title)}.</span> ${esc(section.collapsed)}</p>`, index === 0)
    : cell(`${heading(section.title)}\n${section.blocks.map(blockHtml).join('\n')}`, index === 0)
);

const summaryHtml = (lines) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${(lines || []).map((line) => `<tr>
<td width="62" valign="top" style="padding:2px 0;font-family:${SANS};font-size:14px;line-height:20px;color:${MUTED};">${esc(line.label)}</td>
<td style="padding:2px 0;font-family:${SANS};font-size:14px;line-height:20px;color:${INK};">${esc(line.text)}</td>
</tr>`).join('\n')}</table>`;

/**
 * @param {object} report { subject, preheader, weekLabel, summary, sections, footer }
 * @returns {string} a full HTML document
 */
export const renderHtml = (report) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${esc(report.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(report.preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};">
<tr><td align="center" style="padding:16px 10px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td style="padding:0 4px 10px;">
<p style="margin:0;font-family:${DISPLAY};font-size:22px;line-height:26px;font-weight:700;letter-spacing:-0.04em;color:${INK};">plot</p>
<div style="width:32px;height:3px;margin:6px 0 8px;background:${ACCENT};border-radius:2px;font-size:0;line-height:0;">&nbsp;</div>
<h1 style="margin:0;font-family:${DISPLAY};font-size:19px;line-height:24px;font-weight:700;letter-spacing:-0.02em;color:${INK};">Your week at Plot <span style="font-family:${SANS};font-size:13px;font-weight:400;letter-spacing:0;color:${MUTED};">${esc(report.weekLabel)}</span></h1>
</td></tr>
<tr><td style="padding:0 4px 10px;">
${summaryHtml(report.summary)}
</td></tr>
<tr><td style="background:${SURFACE};border:1px solid ${HAIRLINE};border-radius:12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${report.sections.map(sectionHtml).join('\n')}
</table>
</td></tr>
<tr><td style="padding:10px 4px 0;font-family:${SANS};font-size:12px;line-height:17px;color:${MUTED};">
${esc(report.footer)}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

const blockText = (block) => {
  if (block.kind === 'stats') {
    return block.rows.map((row) => `  ${row.label}: ${row.value}${row.previous != null ? ` (last week ${row.previous})` : row.note ? ` (${row.note})` : ''}`).join('\n');
  }
  if (block.kind === 'list') {
    const lines = [];
    for (const item of block.items) {
      lines.push(`  - ${item.text}${item.meta ? ` (${item.meta})` : ''}`);
      if (item.detail) lines.push(`    ${item.detail}`);
      const href = safeHref(item.href);
      if (href) lines.push(`    ${href}`);
      for (const l of item.links || []) if (safeHref(l.href)) lines.push(`    ${l.label}: ${l.href}`);
    }
    if (block.more) lines.push(`  ${block.more.text}${safeHref(block.more.href) ? `: ${block.more.href}` : ''}`);
    return lines.join('\n');
  }
  return `  ${block.text}`;
};

/** The same report as plain text, for mail clients that do not show HTML. */
export const renderText = (report) => [
  `Your week at Plot, ${report.weekLabel}`,
  '',
  ...(report.summary || []).map((line) => `${line.label}: ${line.text}`),
  '',
  ...report.sections.flatMap((section) => (
    section.collapsed
      ? [`${section.title.toUpperCase()}: ${section.collapsed}`, '']
      : [section.title.toUpperCase(), ...section.blocks.map(blockText).filter(Boolean), '']
  )),
  report.footer,
].join('\n');
