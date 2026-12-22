// Turns the report's sections (sections.mjs) into one HTML email and one
// plain-text copy of it.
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

const statsBlock = (block) => {
  const rows = block.rows.map((row, i) => {
    const last = i === block.rows.length - 1;
    const border = last ? '' : `border-bottom:1px solid ${HAIRLINE};`;
    const aside = row.previous != null ? `last week ${esc(row.previous)}` : esc(row.note || '');
    return `<tr>
<td style="padding:10px 0;${border}font-family:${SANS};font-size:15px;line-height:22px;color:${SECONDARY};">${esc(row.label)}</td>
<td align="right" style="padding:10px 0 10px 12px;${border}font-family:${SANS};font-size:15px;line-height:22px;color:${INK};font-weight:600;white-space:nowrap;">${esc(row.value)}${aside ? `<br><span style="font-size:13px;line-height:18px;font-weight:400;color:${MUTED};">${aside}</span>` : ''}</td>
</tr>`;
  }).join('\n');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">${rows}</table>`;
};

const listBlock = (block) => {
  const heading = block.heading
    ? `<p style="margin:14px 0 6px;font-family:${SANS};font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.02em;color:${SECONDARY};">${esc(block.heading)}</p>`
    : '';
  const items = block.items.map((item) => {
    const main = item.href ? link(item.href, item.text) : esc(item.text);
    const meta = item.meta ? `<br><span style="font-size:13px;line-height:18px;color:${MUTED};">${esc(item.meta)}</span>` : '';
    const detail = item.detail ? `<br><span style="font-size:14px;line-height:20px;color:${SECONDARY};">${esc(item.detail)}</span>` : '';
    const links = item.links?.length
      ? ` <span style="font-size:13px;line-height:18px;color:${MUTED};white-space:nowrap;">${item.links.map((l) => link(l.href, l.label)).join(' · ')}</span>`
      : '';
    return `<tr><td style="padding:8px 0;border-bottom:1px solid ${HAIRLINE};font-family:${SANS};font-size:15px;line-height:22px;color:${INK};">${main}${links}${meta}${detail}</td></tr>`;
  }).join('\n');
  const more = block.more
    ? `<p style="margin:8px 0 0;font-family:${SANS};font-size:13px;line-height:18px;color:${MUTED};">${block.more.href ? link(block.more.href, block.more.text) : esc(block.more.text)}</p>`
    : '';
  const footnote = block.footnote
    ? `<p style="margin:8px 0 0;font-family:${SANS};font-size:13px;line-height:18px;color:${MUTED};">${esc(block.footnote)}</p>`
    : '';
  return `${heading}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 6px;">${items}</table>${more}${footnote}`;
};

const noteBlock = (block) => {
  const color = block.tone === 'quiet' ? MUTED : INK;
  const size = block.tone === 'quiet' ? 'font-size:14px;line-height:21px;' : 'font-size:15px;line-height:23px;';
  const frame = block.tone === 'warn'
    ? `padding:10px 12px;background:${BG};border:1px solid ${HAIRLINE};border-radius:8px;`
    : '';
  return `<p style="margin:0 0 10px;${frame}font-family:${SANS};${size}color:${color};">${esc(block.text)}</p>`;
};

const blockHtml = (block) => (
  block.kind === 'stats' ? statsBlock(block)
    : block.kind === 'list' ? listBlock(block)
      : noteBlock(block)
);

const sectionHtml = (section, index) => `<tr><td style="padding:22px 28px 14px;${index ? `border-top:1px solid ${HAIRLINE};` : ''}">
<h2 style="margin:0 0 10px;font-family:${DISPLAY};font-size:19px;line-height:25px;font-weight:700;letter-spacing:-0.02em;color:${INK};">${index + 1}. ${esc(section.title)}</h2>
${section.blocks.map(blockHtml).join('\n')}
</td></tr>`;

/**
 * @param {object} report { weekLabel, sections, sources: string[], generatedLabel }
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
<tr><td align="center" style="padding:24px 12px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;">
<tr><td style="padding:0 4px 14px;">
<p style="margin:0;font-family:${DISPLAY};font-size:26px;line-height:30px;font-weight:700;letter-spacing:-0.04em;color:${INK};">plot</p>
<div style="width:36px;height:3px;margin:8px 0 12px;background:${ACCENT};border-radius:2px;font-size:0;line-height:0;">&nbsp;</div>
<h1 style="margin:0;font-family:${DISPLAY};font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.03em;color:${INK};">Your week at Plot</h1>
<p style="margin:4px 0 0;font-family:${SANS};font-size:14px;line-height:20px;color:${MUTED};">${esc(report.weekLabel)}</p>
</td></tr>
<tr><td style="background:${SURFACE};border:1px solid ${HAIRLINE};border-radius:14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${report.sections.map(sectionHtml).join('\n')}
</table>
</td></tr>
<tr><td style="padding:16px 4px 0;font-family:${SANS};font-size:12px;line-height:18px;color:${MUTED};">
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
    if (block.heading) lines.push(`  ${block.heading}`);
    for (const item of block.items) {
      lines.push(`  - ${item.text}${item.meta ? ` (${item.meta})` : ''}`);
      if (item.detail) lines.push(`    ${item.detail}`);
      const href = safeHref(item.href);
      if (href) lines.push(`    ${href}`);
      for (const l of item.links || []) if (safeHref(l.href)) lines.push(`    ${l.label}: ${l.href}`);
    }
    if (block.more) lines.push(`  ${block.more.text}${safeHref(block.more.href) ? `: ${block.more.href}` : ''}`);
    if (block.footnote) lines.push(`  ${block.footnote}`);
    return lines.join('\n');
  }
  return `  ${block.text}`;
};

/** The same report as plain text, for mail clients that do not show HTML. */
export const renderText = (report) => [
  'Your week at Plot',
  report.weekLabel,
  '',
  ...report.sections.flatMap((section, i) => [
    `${i + 1}. ${section.title.toUpperCase()}`,
    ...section.blocks.map(blockText),
    '',
  ]),
  report.footer,
].join('\n');
