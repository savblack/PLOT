#!/usr/bin/env node
/**
 * buttons:check — one button system, so a screen never mixes shapes again.
 *
 *   node scripts/check-buttons.mjs            # verify (CI)
 *   node scripts/check-buttons.mjs --write    # re-record the baseline
 *   node scripts/check-buttons.mjs --list     # print every finding, file by file
 *
 * WHY: on 24 Dec 2026 the Trakt sheet in Settings showed a charcoal pill, a
 * cream pill, red text and plain text, and the import page beside it a pink
 * rectangle with white text and an underlined link: five looks for four
 * actions. Each came from a <button style={{…}}> or a one-off class written
 * for that screen. The rules live in docs/design/shared-design-system.md
 * ("Buttons"); the variants live in @plot/core/buttonVariants.js; web draws
 * them with the .btn family in app.css (or <Button>), iPhone with
 * components/Button.tsx.
 *
 * Three things are counted:
 *
 *   inline   (web) a <button> whose style={{…}} paints it as a button: a
 *            background other than none/transparent, a border radius, or an
 *            underline. Icon-only buttons with `background: 'none'` and no
 *            radius are not counted.
 *   classes  (web) a class on a <button> that names itself a button (…-btn,
 *            btn-…, …-cta, …-action, …-link) but is not the .btn family.
 *            A <button> that carries `btn` may add layout classes freely.
 *            Controls that are not text buttons (icon buttons, tabs, steppers)
 *            are listed in CONTROLS below with the reason.
 *   pink     (iPhone) a style that fills something with the brand pink outside
 *            components/Button.tsx. The pink fill is the primary button; a new
 *            one elsewhere is usually a hand-rolled button. Chips that use it
 *            are in the baseline.
 *
 * RATCHET, like colors:check. The counts in scripts/button-baseline.json may
 * only fall. A file that grows, a new file, or a new ad-hoc class fails the
 * build. When a count drops, re-record so the baseline tightens.
 */
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripComments } from './lib/stripComments.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(ROOT, 'scripts/button-baseline.json');

const SKIP = [
  /\/stories\//,
  /\.stories\.jsx?$/,
  /\.storybook\//,
  /pages\/DesignSystemPage\./, // the showcase draws every variant on purpose
];

// The .btn family. Anything else on a <button> that calls itself a button
// is an ad-hoc style.
const FAMILY = new Set(['btn', 'btn-primary', 'btn-secondary', 'btn-outline', 'btn-text', 'btn-danger', 'btn-sm', 'btn-on-image']);

// Controls that are not text buttons, so they keep their own class. Each line
// says what it is. Add to this list only for a control that is not a labelled
// action (an icon, a tab, a stepper, a whole row or card that opens something).
const CONTROLS = new Map(Object.entries({
  'icon-btn': 'icon-only button',
  'pf-icon-btn': 'icon-only button',
  'panel-close-btn': 'icon-only close',
  'panel-toolbar-btn': 'icon-only toolbar button',
  'sub-tab-btn': 'tab',
  'epg-day-btn': 'day tab',
  'cal-nav-btn': 'calendar previous/next arrow',
  'season-nav-btn': 'season previous/next arrow',
  'ep-check-btn': 'episode tick box',
  'multi-select-btn': 'dropdown trigger',
  'section-fold-btn': 'disclosure chevron',
  'top5-reorder-btn': 'reorder arrow',
  'auth-social-btn': 'Apple/Google sign-in button, styled to their brand rules',
  'panel-artwork-icon-btn': 'icon-only button over the title artwork',
  'hb-icon-btn': 'icon-only dismiss',
  'pf-stat--btn': 'a stat tile that opens a list',
  'pf-handle-btn': 'the follower count inside the handle line',
  'mylists-card-action': 'icon-only bookmark on a list card',
  'mylists-card-action--bookmark': 'icon-only bookmark on a list card',
  'mylists-card-action--favorite': 'icon-only heart on a list card',
  'media-item-link': 'a whole linked-title row on a book or game page',
  'tb-also-link': 'a whole linked-title row in the movie and show page\'s Also as list',
  'tb-provider--link': 'a where-to-watch provider chip that opens the sign-up link',
  'scroll-top-btn': 'icon-only back-to-top arrow',
}));

const BUTTONISH = /(^|[-_])(btn|button|cta|action|link)s?([-_]|$)/;

const files = (dir, exts, out = []) => {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.expo' || entry === 'ios' || entry === 'android') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) { files(full, exts, out); continue; }
    if (!exts.some(x => entry.endsWith(x))) continue;
    const rel = relative(ROOT, full);
    if (!SKIP.some(rx => rx.test(rel))) out.push(rel);
  }
  return out;
};

// The opening tag from `start` (at "<button") to its closing ">", skipping
// any ">" inside {…} (arrow functions) or quotes.
function openingTag(text, start) {
  let depth = 0;
  let quote = '';
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

// The text of `name={…}` or `name="…"`, or null.
function attr(tag, name) {
  const m = new RegExp(`\\s${name}=(["'{])`).exec(tag);
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  if (m[1] !== '{') return tag.slice(open + 1, tag.indexOf(m[1], open + 1));
  let depth = 0;
  for (let i = open; i < tag.length; i++) {
    if (tag[i] === '{') depth++;
    else if (tag[i] === '}' && --depth === 0) return tag.slice(open + 1, i);
  }
  return tag.slice(open + 1);
}

const classTokens = (value) => {
  if (value == null) return [];
  const literals = value.match(/(["'`])((?:\\.|(?!\1).)*)\1/g);
  const text = literals ? literals.map(s => s.slice(1, -1).replace(/\$\{[^}]*\}/g, ' ')).join(' ') : value;
  return text.split(/\s+/).filter(t => /^[a-z][\w-]*$/i.test(t));
};

const PAINTS = /\bbackground(?:Color)?\s*:\s*(?!['"](?:none|transparent)['"])|\bborderRadius\s*:|\btextDecoration\s*:\s*['"]underline/;

const inline = {};
const classes = {};
const pink = {};
const findings = [];

for (const file of files(join(ROOT, 'apps/web/src'), ['.jsx'])) {
  const text = stripComments(readFileSync(join(ROOT, file), 'utf8'));
  for (const m of text.matchAll(/<button[\s>]/g)) {
    const tag = openingTag(text, m.index);
    const line = text.slice(0, m.index).split('\n').length;
    const style = attr(tag, 'style');
    if (style && style.trim().startsWith('{') && PAINTS.test(style)) {
      inline[file] = (inline[file] || 0) + 1;
      findings.push(`${file}:${line}  inline-styled <button>`);
    }
    const className = attr(tag, 'className');
    const tokens = classTokens(className);
    // buttonClassName() from @plot/core/buttonVariants.js always adds `btn`.
    if (tokens.includes('btn') || /\bbuttonClassName\(/.test(className || '')) continue;
    for (const t of tokens) {
      if (FAMILY.has(t) || CONTROLS.has(t) || !BUTTONISH.test(t)) continue;
      classes[t] = (classes[t] || 0) + 1;
      findings.push(`${file}:${line}  ad-hoc button class .${t}`);
    }
  }
}

const PINK_FILL = /backgroundColor\s*:\s*(?:colors|c|palette|theme\.colors)\.(?:accentFill|accent)\b/g;
for (const file of files(join(ROOT, 'apps/mobile'), ['.tsx'])) {
  if (file === 'apps/mobile/components/Button.tsx') continue;
  const text = stripComments(readFileSync(join(ROOT, file), 'utf8'));
  const n = (text.match(PINK_FILL) || []).length;
  if (n) {
    pink[file] = n;
    findings.push(`${file}  ${n} pink fill${n === 1 ? '' : 's'}`);
  }
}

const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const current = { inline: sortObj(inline), classes: sortObj(classes), pink: sortObj(pink) };

if (process.argv.includes('--list')) {
  for (const f of findings) console.log(f);
  process.exit(0);
}

if (process.argv.includes('--write')) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  const sum = (o) => Object.values(o).reduce((n, v) => n + v, 0);
  console.log(`✓ recorded ${sum(current.inline)} inline-styled buttons, ${sum(current.classes)} ad-hoc class uses, ${sum(current.pink)} iPhone pink fills`);
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
const LABEL = { inline: 'inline-styled <button>', classes: 'ad-hoc button class', pink: 'iPhone pink fill' };
const grown = [];
const shrunk = [];
for (const kind of Object.keys(current)) {
  const was = baseline[kind] || {};
  for (const [key, n] of Object.entries(current[kind])) {
    if (was[key] === undefined) grown.push(`${LABEL[kind]}: ${key} (${n} new)`);
    else if (n > was[key]) grown.push(`${LABEL[kind]}: ${key} ${was[key]} → ${n}`);
    else if (n < was[key]) shrunk.push(`${LABEL[kind]}: ${key} ${was[key]} → ${n}`);
  }
  for (const key of Object.keys(was)) {
    if (current[kind][key] === undefined) shrunk.push(`${LABEL[kind]}: ${key} ${was[key]} → 0`);
  }
}

if (grown.length) {
  console.error('✗ a button outside the button system:');
  for (const line of grown) console.error(`    ${line}`);
  console.error('\n  Use the .btn family on web (btn + btn-primary | btn-secondary | btn-outline |');
  console.error('  btn-text | btn-danger, plus btn-sm for compact) or <Button> from');
  console.error('  apps/web/src/components/Button.jsx, and <Button> on iPhone.');
  console.error('  Rules: docs/design/shared-design-system.md, "Buttons".');
  console.error('  `node scripts/check-buttons.mjs --list` shows each finding with its line.');
  console.error('  An icon, tab or stepper that is not a text button? Add its class to');
  console.error('  CONTROLS in scripts/check-buttons.mjs with the reason.');
  process.exit(1);
}

if (shrunk.length) {
  console.log('✓ no new off-system buttons. Some counts fell, so the baseline can tighten:');
  for (const line of shrunk) console.log(`    ${line}`);
  console.log('  Re-record with: node scripts/check-buttons.mjs --write');
} else {
  console.log(`✓ every new button uses the button system (${findings.length} known exceptions)`);
}
