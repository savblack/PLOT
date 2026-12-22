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
// page with flat pink swirls at its edges, the wordmark, the headline, a sage
// "48 · This year finished" stat in the share-card style, and a cut-down
// Library card (titles as text, progress bars, a star rating).
//
// Two constraints shape it:
// - Small previews first. iMessage, X and Slack show it at roughly 300 to
//   500px wide, so the type is large and there are only a few things on it.
// - Square crops. Some apps crop to the centre 630×630, so everything that
//   carries the message sits between x 285 and 915 and the swirls fill the
//   outer edges. The square crop is a complete picture on its own.
//
// Usage: node scripts/generate-og-image.mjs
// No API key needed. The fonts are the self-hosted files, inlined.
// CHROMIUM_PATH=… points Playwright at a specific browser binary if needed.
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

const c = colors.light;
// Marketing-only surfaces from apps/website/theme.css (not in tokens.js): the
// footer panel and the half-step-deeper pink its wordmark is drawn in.
const FOOTER_BG = '#ffd3ea';
const FOOTER_MARK = '#ffbcdf';
// One step deeper again, for the thinner swirls. Decoration only: no text
// ever sits on it.
const SWIRL_DEEP = '#ffa3d2';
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
const progressRow = (title, value, kind, pct) =>
  `<div class="row"><div class="top"><b>${title}</b><em>${value}</em></div><small>${kind}</small><div class="bar"><i style="width:${pct}%"></i></div></div>`;
const rows = [
  progressRow('Severance', 'S02E06', 'TV show', 60),
  progressRow('Dune', '62%', 'Book', 62),
  `<div class="row"><div class="top"><b>Arrival</b></div><small>Movie</small><div class="stars">${star.repeat(4)}${halfStar}</div></div>`,
].join('');

// Flat ribbons in the outer edges, kept clear of the centre 630px.
const swirls = `<svg class="swirls" viewBox="0 0 1200 630" aria-hidden="true">
  <path stroke="${FOOTER_MARK}" stroke-width="44" d="M-30 150 C 90 60, 250 120, 220 250 C 196 352, 70 350, 74 268 C 78 190, 210 196, 236 318 C 262 440, 150 540, -10 560"/>
  <path stroke="${SWIRL_DEEP}" stroke-width="22" d="M120 -10 C 60 70, 150 110, 90 180 M40 470 C 120 430, 200 500, 160 580 C 140 620, 190 650, 230 640"/>
  <path stroke="${FOOTER_MARK}" stroke-width="44" d="M1230 470 C 1120 560, 980 520, 1000 420 C 1016 336, 1130 342, 1120 420 C 1110 496, 980 480, 970 360 C 960 250, 1080 180, 1230 210"/>
  <path stroke="${SWIRL_DEEP}" stroke-width="22" d="M960 -10 C 1010 60, 1100 20, 1140 90 C 1170 140, 1230 130, 1240 120 M1060 650 C 1080 600, 1150 600, 1170 640"/>
</svg>`;

const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  @font-face { font-family: 'Gabarito'; src: url(${font('Gabarito-Bold.ttf')}) format('truetype'); font-weight: 700; }
  @font-face { font-family: 'DM Sans'; src: url(${font('DMSans-Variable.ttf')}) format('truetype'); font-weight: 100 900; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; background: ${c.bg}; color: ${c.textPrimary}; font-family: 'DM Sans', sans-serif; -webkit-font-smoothing: antialiased; }
  .page { height: 630px; padding: 20px; }
  .panel { position: relative; height: 100%; border-radius: ${radii.md}px; background: ${FOOTER_BG}; overflow: hidden; }
  .swirls { position: absolute; left: -20px; top: -20px; width: 1200px; height: 630px; }
  .swirls path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .wm svg { display: block; width: 100%; height: auto; }
  .copy { position: absolute; left: 280px; top: 44px; }
  .wm { width: 112px; margin-bottom: 26px; }
  h1 { font-family: 'Gabarito', sans-serif; font-weight: 700; font-size: 66px; line-height: 0.93; letter-spacing: -0.04em; }
  .stat { position: absolute; left: 280px; top: 392px; width: 296px; display: flex; align-items: center; gap: 16px; padding: 18px 22px; border-radius: ${radii.md}px; background: ${c.accentSecondaryFill}; color: ${c.onAccentSecondaryFill}; }
  .stat .n { font: 700 88px/0.85 'Gabarito', sans-serif; letter-spacing: -0.04em; }
  .stat .lab { display: block; font: 700 22px/1 'DM Sans', sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: ${ON_SAGE_LABEL}; }
  .stat .s { display: block; margin-top: 6px; font: 500 28px/1.1 'DM Sans', sans-serif; }
  .lib { position: absolute; left: 592px; top: 44px; width: 280px; height: 600px; padding: 24px 22px; border-radius: ${radii.lg}px; background: ${CARD}; }
  .lib > strong { display: block; margin-bottom: 4px; font: 700 32px/1 'Gabarito', sans-serif; letter-spacing: -0.02em; }
  .row { padding: 16px 0 18px; border-top: 2px solid ${RULE}; }
  .row:first-of-type { border-top: 0; }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
  .row b { font: 700 30px/1.1 'Gabarito', sans-serif; letter-spacing: -0.02em; white-space: nowrap; }
  .row em { font: 600 24px/1 'DM Sans', sans-serif; font-style: normal; color: ${c.textSecondary}; white-space: nowrap; }
  .row small { display: block; margin-top: 4px; font: 500 24px/1.2 'DM Sans', sans-serif; color: ${c.textSecondary}; white-space: nowrap; }
  .bar { margin-top: 12px; height: 10px; border-radius: 5px; overflow: hidden; background: ${c.borderStrong}; }
  .bar i { display: block; height: 100%; border-radius: 5px; background: ${c.accent}; }
  .stars { display: flex; gap: 2px; margin-top: 10px; color: ${c.rating}; }
  .stars svg { width: 28px; height: 28px; }
</style></head><body>
  <div class="page"><div class="panel">
    ${swirls}
    <div class="copy">
      <div class="wm">${wordmarkSvg({ label: null })}</div>
      <h1>Everything<br>you track.<br>One place.</h1>
    </div>
    <div class="stat"><span class="n">48</span><span><span class="lab">This year</span><span class="s">finished</span></span></div>
    <div class="lib"><strong>My Library</strong>${rows}</div>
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
