import assert from 'node:assert/strict';
import test from 'node:test';

import { colors, themeFamilies, themeFamilyVariants } from '../../tokens.js';
import {
  DEFAULT_FAMILY,
  FAMILY_ALIASES,
  LEGACY_THEMES,
  PREMIUM_FAMILIES,
  THEME_FAMILIES,
  THEME_MODES,
  canUseFamily,
  effectiveFamily,
  familySwatch,
  isPremiumFamily,
  readThemePreference,
  appIconAfterPlanChange,
  themeAfterPlanChange,
  themeAttributes,
  themeColors,
} from '../../themes.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';

test('the default family is free; Sage, Mist, Blush, Plum and Ink are the Premium ones', () => {
  assert.deepEqual([...THEME_MODES], ['light', 'dark', 'system']);
  assert.deepEqual([...PREMIUM_FAMILIES], ['sage', 'mist', 'blush', 'plum', 'ink']);
  assert.deepEqual([...THEME_FAMILIES], ['default', 'sage', 'mist', 'blush', 'plum', 'ink']);
  assert.equal(isPremiumFamily(DEFAULT_FAMILY), false);
  for (const isPremium of [true, false, null, undefined]) assert.equal(canUseFamily('default', isPremium), true);
});

test('every family in the data ships (no hidden candidates right now)', () => {
  assert.deepEqual(Object.keys(themeFamilyVariants).sort(), Object.keys(themeFamilies).sort());
  assert.equal(isPremiumFamily('ocean'), false);
});

test('only a confirmed entitlement unlocks a Premium family', () => {
  // The third argument is "Premium themes are on": the rule as it is with the gallery showing.
  assert.equal(canUseFamily('sage', true, true), true);
  assert.equal(canUseFamily('sage', false, true), false);
  assert.equal(canUseFamily('sage', null, true), false);
  assert.equal(canUseFamily('sage', undefined, true), false);
  assert.equal(canUseFamily('sepia', true, true), false);
  assert.equal(canUseFamily('toString', true, true), false);
});

test('with Premium themes switched off, nobody can pick one and a stored one shows as the default', () => {
  for (const id of PREMIUM_FAMILIES) {
    assert.equal(canUseFamily(id, true, false), false);
    assert.equal(effectiveFamily(id, true, false), 'default');
    assert.equal(effectiveFamily(id, null, false), 'default');
  }
  assert.equal(canUseFamily('default', false, false), true);
  assert.equal(effectiveFamily('default', true, false), 'default');
  // What is stored is read back untouched, so the pick returns with the switch.
  assert.deepEqual(readThemePreference('dark', 'sage'), { family: 'sage', mode: 'dark', migrated: false });
});

test('with Premium themes on (the default since 21 Dec 2026) a Premium account can pick one and a free account cannot', () => {
  for (const id of PREMIUM_FAMILIES) {
    assert.equal(canUseFamily(id, true), true);
    assert.equal(canUseFamily(id, false), false);
    assert.equal(effectiveFamily(id, true), id);
  }
});

test('a Premium family falls back to the default once Premium is known to be off, and is kept while loading', () => {
  for (const id of PREMIUM_FAMILIES) {
    assert.equal(effectiveFamily(id, false, true), 'default');
    assert.equal(effectiveFamily(id, true, true), id);
    assert.equal(effectiveFamily(id, null, true), id);
    assert.equal(effectiveFamily(id, undefined, true), id);
  }
  assert.equal(effectiveFamily('default', false, true), 'default');
  assert.equal(effectiveFamily('sepia', true, true), 'default');
});

test('the stored mode and family read back as a preference', () => {
  assert.deepEqual(readThemePreference('dark', 'sage'), { family: 'sage', mode: 'dark', migrated: false });
  assert.deepEqual(readThemePreference('system', null), { family: 'default', mode: 'system', migrated: false });
  assert.deepEqual(readThemePreference(null, null), { family: 'default', mode: 'light', migrated: false });
  assert.deepEqual(readThemePreference('sepia', 'nope'), { family: 'default', mode: 'light', migrated: false });
  assert.deepEqual(readThemePreference('light', 'ocean'), { family: 'default', mode: 'light', migrated: false });
});

test('retired single theme ids migrate to a family and mode', () => {
  const cases = {
    sage: ['sage', 'light'], cinema: ['sage', 'dark'], mist: ['mist', 'light'], midnight: ['mist', 'dark'],
    ink: ['ink', 'light'], linen: ['default', 'light'], espresso: ['default', 'dark'], clay: ['default', 'dark'],
    burgundy: ['default', 'dark'], rose: ['blush', 'light'],
  };
  for (const [stored, [family, mode]] of Object.entries(cases)) {
    assert.deepEqual(readThemePreference(stored, 'blush'), { family, mode, migrated: true }, stored);
  }
  for (const { family } of Object.values(LEGACY_THEMES)) assert.ok(family === 'default' || isPremiumFamily(family), family);
});

test('a stored Rose family, renamed Blush before it shipped, reads as Blush', () => {
  assert.equal(FAMILY_ALIASES.rose, 'blush');
  assert.deepEqual(readThemePreference('dark', 'rose'), { family: 'blush', mode: 'dark', migrated: true });
  assert.equal(isPremiumFamily('rose'), false);
});

test('themeAttributes resolves system live and omits the palette for the default', () => {
  assert.deepEqual(themeAttributes({ family: 'default', mode: 'light' }, true), { mode: 'light', palette: null });
  assert.deepEqual(themeAttributes({ family: 'default', mode: 'system' }, true), { mode: 'dark', palette: null });
  assert.deepEqual(themeAttributes({ family: 'sage', mode: 'system' }, false), { mode: 'light', palette: 'sage' });
  assert.deepEqual(themeAttributes({ family: 'mist', mode: 'dark' }, false), { mode: 'dark', palette: 'mist' });
});

test('families only override tokens the base defines', () => {
  for (const [id, family] of Object.entries(themeFamilyVariants)) {
    for (const mode of ['light', 'dark']) {
      for (const key of Object.keys(family[mode])) assert.ok(key in colors.light, `${id}.${mode}.${key}`);
    }
  }
});

test('the copy lists the families in picker order', () => {
  assert.deepEqual(Object.keys(SETTINGS_VIEW.appearance.families), [...THEME_FAMILIES]);
});

test('every shipped family has a name and a light/dark swatch', () => {
  for (const id of THEME_FAMILIES) {
    assert.equal(typeof SETTINGS_VIEW.appearance.families[id], 'string', id);
    const { light, dark } = familySwatch(id);
    assert.equal(light.bg, themeColors(id, 'light').bg);
    assert.equal(dark.bg, themeColors(id, 'dark').bg);
    assert.equal(dark.accent, themeColors(id, 'dark').accent);
  }
});

// WCAG 2.x relative luminance / contrast ratio.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ['textPrimary', 'textSecondary', 'textMuted', 'accentText', 'accentSecondary', 'danger', 'rating', 'statusWatched', 'statusWatching', 'success'];
const GROUNDS = ['bg', 'surface', 'surfaceRaised', 'surfaceSunken'];
const FILL_PAIRS = [
  ['onAccentFill', 'accentFill'],
  ['onAccentFill', 'accentFillHover'],
  ['onAccentSecondaryFill', 'accentSecondaryFill'],
  ['onArtworkFill', 'artworkFill'],
  ['onArtworkFill', 'artworkFillHover'],
];

// Every variant in the data, hidden ones included, so a family is ready to ship.
const variant = (id, mode) => {
  const base = mode === 'dark' ? { ...colors.light, ...colors.dark } : { ...colors.light };
  return { ...base, ...themeFamilyVariants[id][mode] };
};
const VARIANTS = Object.keys(themeFamilyVariants).flatMap(id => ['light', 'dark'].map(mode => [id, mode]));

test('every text token clears 4.5:1 on every ground, in every family and mode', () => {
  for (const [id, mode] of VARIANTS) {
    const set = variant(id, mode);
    for (const text of TEXT) {
      for (const ground of GROUNDS) {
        const ratio = contrast(set[text], set[ground]);
        assert.ok(ratio >= 4.5, `${id} ${mode}: ${text} on ${ground} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

test('text on every fill clears 4.5:1, in every family and mode (the default too)', () => {
  const all = [['default', 'light'], ['default', 'dark'], ...VARIANTS];
  for (const [id, mode] of all) {
    const set = id === 'default' ? themeColors('default', mode) : variant(id, mode);
    for (const [text, fill] of FILL_PAIRS) {
      const ratio = contrast(set[text], set[fill]);
      assert.ok(ratio >= 4.5, `${id} ${mode}: ${text} on ${fill} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('body text reads over the highlight in every light variant', () => {
  for (const [id, mode] of [['default', 'light'], ...VARIANTS.filter(([, m]) => m === 'light')]) {
    const set = id === 'default' ? themeColors('default', mode) : variant(id, mode);
    const ratio = contrast(set.textPrimary, set.highlight);
    assert.ok(ratio >= 4.5, `${id}: text on highlight is ${ratio.toFixed(2)}:1`);
  }
});

test('the accent is a real signal: at least 3:1 against the ground', () => {
  for (const [id, mode] of VARIANTS) {
    const set = variant(id, mode);
    const ratio = contrast(set.accent, set.bg);
    assert.ok(ratio >= 3, `${id} ${mode}: accent on bg is ${ratio.toFixed(2)}:1`);
  }
});

// borderControl is an rgba ink over whatever ground the control sits on, so
// flatten it onto each ground before measuring.
function over(rgba, groundHex) {
  const [r, g, b, a] = rgba.match(/[\d.]+/g).map(Number);
  const ground = [1, 3, 5].map(i => parseInt(groundHex.slice(i, i + 2), 16));
  return '#' + [r, g, b].map((c, i) => Math.round(c * a + ground[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
}

test('a control outline can be seen: borderControl is at least 3:1 on every ground, in every theme', () => {
  const sets = [['default', 'light', { ...colors.light }], ['default', 'dark', { ...colors.light, ...colors.dark }],
    ...VARIANTS.map(([id, mode]) => [id, mode, variant(id, mode)])];
  for (const [id, mode, set] of sets) {
    for (const ground of GROUNDS) {
      const ratio = contrast(over(set.borderControl, set[ground]), set[ground]);
      assert.ok(ratio >= 3, `${id} ${mode}: borderControl on ${ground} is ${ratio.toFixed(2)}:1`);
    }
  }
});

// The sage card ground (Home's 14-day note) carries --text-primary, title and
// body, so it is held to 4.5:1 in every theme. Each variant sets its own, so a
// family never inherits the default's green onto a ground it was not made for.
test('text on the sage card ground clears 4.5:1 in every theme', () => {
  const sets = [['default', 'light', { ...colors.light }], ['default', 'dark', { ...colors.light, ...colors.dark }],
    ...VARIANTS.map(([id, mode]) => [id, mode, variant(id, mode)])];
  for (const [id, mode, set] of sets) {
    const ratio = contrast(set.textPrimary, set.accentSecondaryTint);
    assert.ok(ratio >= 4.5, `${id} ${mode}: textPrimary on accentSecondaryTint is ${ratio.toFixed(2)}:1`);
  }
  assert.ok('accentSecondaryTint' in colors.dark);
  for (const [id, mode] of VARIANTS) assert.equal(typeof themeFamilyVariants[id][mode].accentSecondaryTint, 'string', `${id}.${mode}`);
});

test('every variant carries its own accent set and rating', () => {
  for (const [id, mode] of VARIANTS) {
    const c = themeFamilyVariants[id][mode];
    for (const key of ['accent', 'accentDim', 'accentText', 'accentFill', 'accentFillHover', 'onAccentFill', 'artworkFill', 'onArtworkFill', 'rating', 'border', 'borderStrong', 'borderControl']) {
      assert.equal(typeof c[key], 'string', `${id}.${mode}.${key}`);
    }
  }
});

test('star ratings are the accentText in every theme, the default included', () => {
  for (const mode of ['light', 'dark']) assert.equal(themeColors('default', mode).rating, themeColors('default', mode).accentText);
  assert.equal(colors.light.rating, '#B83558');
  assert.equal(themeColors('default', 'dark').rating, '#F06A88');
  for (const [id, mode] of VARIANTS) assert.equal(variant(id, mode).rating, variant(id, mode).accentText, `${id} ${mode}`);
});

test('the rating clears 4.5:1 on every ground in the default theme too', () => {
  for (const mode of ['light', 'dark']) {
    const set = themeColors('default', mode);
    for (const ground of GROUNDS) {
      const ratio = contrast(set.rating, set[ground]);
      assert.ok(ratio >= 4.5, `default ${mode}: rating on ${ground} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('Ink light keeps a fill that shows on artwork: white with ink text', () => {
  const ink = themeColors('ink', 'light');
  assert.equal(ink.accentFill, '#111111');
  assert.equal(ink.artworkFill, ink.surfaceRaised);
  assert.equal(ink.onArtworkFill, ink.textPrimary);
});

test('the default family is exactly the base tokens', () => {
  assert.deepEqual(themeColors('default', 'light'), colors.light);
  assert.deepEqual(themeColors('default', 'dark'), { ...colors.light, ...colors.dark });
});

// Themes are sold inside "Make Plot yours" since 22 Dec 2026, with the one
// iPhone app icon picker (singular: there is no set of icons to sell).
test('the plans copy sells themes again (21 Dec 2026), but still not widgets or app icons', () => {
  assert.equal(PLANS_PAGE.premiumFeatures.some(row => row.id === 'makeItYours'), true);
  assert.equal(PLANS_PAGE.premiumCard.some(row => row.icon === 'customise'), true);
  const everything = JSON.stringify(PLANS_PAGE);
  assert.match(everything, /every theme/i);
  assert.doesNotMatch(everything, /widget|app icons/i);
  assert.doesNotMatch(everything, /to come|are coming|still planned|are planned|is planned/i);
});

test('after the 14 days without Premium: a Premium theme goes back to the default, Light / Dark / System stay as chosen', () => {
  // Savannah, 23 Dec 2026: free users go back to Plot's theme; their light,
  // dark or system preference stays whatever they chose.
  for (const family of PREMIUM_FAMILIES) {
    for (const mode of THEME_MODES) {
      assert.deepEqual(themeAfterPlanChange({ family, mode }, 'ended'), { preference: { family: DEFAULT_FAMILY, mode }, changed: true });
    }
  }
  // The default family needs nothing, in any mode.
  for (const mode of THEME_MODES) {
    assert.deepEqual(themeAfterPlanChange({ family: DEFAULT_FAMILY, mode }, 'ended'), { preference: { family: DEFAULT_FAMILY, mode }, changed: false });
  }
  // The default theme when nothing is stored: the default family in Light.
  assert.deepEqual(readThemePreference(null, null), { family: DEFAULT_FAMILY, mode: 'light', migrated: false });
});

test('a Premium theme is kept while Premium or the 14 days are on, and never cleared on a guess', () => {
  const sage = { family: 'sage', mode: 'dark' };
  for (const status of ['on', 'off', 'unknown']) {
    assert.deepEqual(themeAfterPlanChange(sage, /** @type {any} */ (status)), { preference: sage, changed: false }, status);
  }
  // Junk in storage is read as the default, not "changed".
  assert.deepEqual(themeAfterPlanChange({ family: 'nope', mode: 'sideways' }, 'ended'), { preference: { family: DEFAULT_FAMILY, mode: 'light' }, changed: false });
});

test('the iPhone app icon follows the same rule', () => {
  assert.equal(appIconAfterPlanChange('MarkPink', 'ended'), null);
  assert.equal(appIconAfterPlanChange(null, 'ended'), undefined);
  assert.equal(appIconAfterPlanChange('MarkPink', 'on'), undefined);
  assert.equal(appIconAfterPlanChange('MarkPink', 'unknown'), undefined);
  assert.equal(appIconAfterPlanChange('MarkPink', 'off'), undefined);
});
