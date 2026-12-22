// Generates the default share card, 1200×630, for BOTH domains:
//   apps/website/og-image.png      theplot.tv pages
//   apps/web/public/og-image.png   app.theplot.tv bare links, and the fallback
//                                  when the /og card function cannot render
// One design, two outputs, so the cards cannot drift apart again (they had:
// different tagline, different layout, "movie" vs "film").
//
// Design (Dec 2026): no artwork at all. The poster wall it replaced baked about
// twenty studio posters into a file we host, which is a copyright risk. This is
// built only from Plot's own pieces: the site footer's pink panel on the cream
// page, the wordmark ghosted up the left edge (as on the Story share cards),
// the headline, a sage "48 · This year finished" stat in the share-card style,
// and a cut-down Library card (titles as text, progress bars, a star rating).
//
// It is designed for small previews first: iMessage, X and Slack show it at
// roughly 300 to 500px wide, so nothing in the 1200px master is under 26px.
// The wordmark, the whole headline and part of the stat and card sit inside
// the centre 630px, so a square crop still carries the message.
//
// Usage: node scripts/generate-og-image.mjs [--coming-up]
//   --coming-up  swaps the Library card's first row for a "Coming up" row
//                (FRI 9 · Severance · New episode) overlapping its foot.
// No API key needed. The fonts are the self-hosted files, inlined.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { wordmarkSvg } from '../packages/core/wordmark.js';
import { colors, radii } from '../packages/core/tokens.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTS = [
  path.join(ROOT, 'apps', 'website', 'og-image.png'),
  path.join(ROOT, 'apps', 'web', 'public', 'og-image.png'),
];
const FONTS_DIR = path.join(ROOT, 'apps', 'web', 'public', 'fonts');
const COMING_UP = process.argv.includes('--coming-up');

const c = colors.light;
// Marketing-only surfaces from apps/website/theme.css (not in tokens.js): the
// footer panel and the wordmark texture drawn on it.
const FOOTER_BG = '#ffd3ea';
const FOOTER_MARK = '#ffbcdf';
// The site's lifted card (theme.css --card) and hairline (--rule).
const CARD = '#fffaf3';
const RULE = 'rgba(41,41,36,0.12)';
// Text on the sage share-card ground (ShareCard.css --sc-on-second).
const ON_SAGE_LABEL = '#3F4C1E';

// page.setContent() never navigates, so font URLs cannot resolve — embed the
// same files apps/web self-hosts.
const font = (file) => `data:font/ttf;base64,${readFileSync(path.join(FONTS_DIR, file)).toString('base64')}`;

const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';
const star = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="${STAR}"/></svg>`;
const halfStar = `<svg viewBox="0 0 24 24"><defs><clipPath id="h"><rect width="12" height="24"/></clipPath></defs><path d="${STAR}" fill="currentColor" opacity=".22"/><path clip-path="url(#h)" d="${STAR}" fill="currentColor"/></svg>`;

// Well-known titles as text only, one per kind of media. No artwork.
const progressRow = (title, value, meta, pct) =>
  `<div class="row"><div class="top"><b>${title}</b><em>${value}</em></div><small>${meta}</small><div class="bar"><i style="width:${pct}%"></i></div></div>`;
const rows = [
  ...(COMING_UP ? [] : [progressRow('Severance', 'S02E06', 'TV show · Watching', 60)]),
  progressRow('Dune', '62%', 'Book · Reading', 62),
  `<div class="row"><div class="top"><b>Arrival</b><span class="stars">${star.repeat(4)}${halfStar}</span></div><small>Movie · Watched</small></div>`,
].join('');
const comingUp = COMING_UP
  ? '<div class="up"><span class="date"><span class="dow">FRI</span><span class="day">9</span></span><span><b>Severance</b><small>New episode</small></span></div>'
  : '';

const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  @font-face { font-family: 'Gabarito'; src: url(${font('Gabarito-Bold.ttf')}) format('truetype'); font-weight: 700; }
  @font-face { font-family: 'DM Sans'; src: url(${font('DMSans-Variable.ttf')}) format('truetype'); font-weight: 100 900; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; background: ${c.bg}; color: ${c.textPrimary}; font-family: 'DM Sans', sans-serif; -webkit-font-smoothing: antialiased; }
  .page { height: 630px; padding: 20px; }
  .panel { position: relative; height: 100%; border-radius: ${radii.md}px; background: ${FOOTER_BG}; overflow: hidden; }
  /* The wordmark up the left edge, clear of the headline column. */
  .ghost { position: absolute; width: 600px; left: -204px; top: 50%; transform: translateY(-50%) rotate(-90deg); color: ${FOOTER_MARK}; }
  .ghost svg, .wm svg { display: block; width: 100%; height: auto; }
  .copy { position: absolute; left: 295px; top: 40px; }
  .wm { width: 132px; margin-bottom: 30px; }
  h1 { font-family: 'Gabarito', sans-serif; font-weight: 700; font-size: 80px; line-height: 0.92; letter-spacing: -0.04em; }
  .stat { position: absolute; left: 295px; top: 420px; width: 400px; display: flex; align-items: center; gap: 22px; padding: 20px 26px; border-radius: ${radii.md}px; background: ${c.accentSecondaryFill}; color: ${c.onAccentSecondaryFill}; }
  .stat .n { font: 700 104px/0.85 'Gabarito', sans-serif; letter-spacing: -0.04em; }
  .stat .lab { display: block; font: 700 26px/1 'DM Sans', sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: ${ON_SAGE_LABEL}; }
  .stat .s { display: block; margin-top: 8px; font: 500 30px/1.1 'DM Sans', sans-serif; }
  .lib { position: absolute; left: 770px; top: 40px; width: 390px; min-height: 620px; padding: 28px 30px; border-radius: ${radii.lg}px; background: ${CARD}; }
  .lib > strong { display: block; margin-bottom: 8px; font: 700 40px/1 'Gabarito', sans-serif; letter-spacing: -0.02em; }
  .row { padding: 20px 0 22px; border-top: 2px solid ${RULE}; }
  .row:first-of-type { border-top: 0; }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .row b { font: 700 34px/1.1 'Gabarito', sans-serif; letter-spacing: -0.02em; white-space: nowrap; }
  .row em { font: 600 28px/1 'DM Sans', sans-serif; font-style: normal; color: ${c.textSecondary}; white-space: nowrap; }
  .row small { display: block; margin-top: 6px; font: 500 26px/1.2 'DM Sans', sans-serif; color: ${c.textSecondary}; white-space: nowrap; }
  .bar { margin-top: 14px; height: 10px; border-radius: 5px; overflow: hidden; background: ${c.borderStrong}; }
  .bar i { display: block; height: 100%; border-radius: 5px; background: ${c.accent}; }
  .stars { display: flex; gap: 3px; color: ${c.rating}; }
  .stars svg { width: 26px; height: 26px; }
  /* The one shadow (--shadow-overlay): the row sits over the Library card. */
  .up { position: absolute; left: 744px; top: 458px; width: 416px; display: flex; align-items: center; gap: 18px; padding: 18px 22px; border-radius: ${radii.md}px; background: ${CARD}; box-shadow: 0 2px 8px rgba(0,0,0,0.12); }
  .date { width: 64px; flex-shrink: 0; text-align: center; line-height: 1; }
  .dow { display: block; font: 700 26px/1 'DM Sans', sans-serif; letter-spacing: 0.06em; color: ${c.accentText}; }
  .day { display: block; margin-top: 4px; font: 700 48px/0.9 'Gabarito', sans-serif; }
  .up b { display: block; font: 700 34px/1.05 'Gabarito', sans-serif; letter-spacing: -0.02em; }
  .up small { display: block; margin-top: 4px; font: 500 26px/1.2 'DM Sans', sans-serif; color: ${c.textSecondary}; }
</style></head><body>
  <div class="page"><div class="panel">
    <div class="ghost">${wordmarkSvg({ label: null })}</div>
    <div class="copy">
      <div class="wm">${wordmarkSvg({ label: null })}</div>
      <h1>Everything<br>you track.<br>One place.</h1>
    </div>
    <div class="stat"><span class="n">48</span><span><span class="lab">This year</span><span class="s">finished</span></span></div>
    <div class="lib"><strong>My Library</strong>${rows}</div>
    ${comingUp}
  </div></div>
</body></html>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
// WhatsApp drops link previews whose image is much over 300KB, so quantise to
// a palette. The card is flat colour, so this costs nothing visible.
const shot = await page.screenshot({ type: 'png' });
const small = await sharp(shot).png({ palette: true, quality: 90, effort: 10 }).toBuffer();
for (const out of OUTS) {
  writeFileSync(out, small);
  console.log(`Wrote ${path.relative(ROOT, out)} (${Math.round(small.length / 1024)}KB)`);
}
await browser.close();
