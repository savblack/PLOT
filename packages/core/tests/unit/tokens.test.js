import assert from 'node:assert/strict';
import test from 'node:test';

import { alpha, colors, radii, spacing, cssVarName, themeFamilyVariants } from '../../tokens.js';

test('cssVarName kebab-cases a camelCase key with a leading --', () => {
  assert.equal(cssVarName('surfaceRaised'), '--surface-raised');
  assert.equal(cssVarName('epgBarStream'), '--epg-bar-stream');
  assert.equal(cssVarName('badgePremium'), '--badge-premium');
});

test('cssVarName leaves a key with no capitals untouched apart from the prefix', () => {
  assert.equal(cssVarName('bg'), '--bg');
});

test('colors.dark only overrides a subset of keys, all of which exist in colors.light', () => {
  const darkKeys = Object.keys(colors.dark);
  assert.ok(darkKeys.length > 0);
  assert.ok(darkKeys.every(key => key in colors.light));
  assert.ok(darkKeys.length < Object.keys(colors.light).length);
});

test('colors.light defines every token colors.dark leaves for inheritance, e.g. the calendar chip colors', () => {
  assert.equal('chipNow' in colors.dark, false);
  assert.equal(typeof colors.light.chipNow, 'string');
});

test('radii and spacing expose the documented numeric scales', () => {
  assert.deepEqual(radii, { md: 16, lg: 24, badge: 10, pill: 9999 });
  assert.deepEqual(spacing, { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 });
});

test('alpha turns a solid token into the rgba() string the Stage B screens used to spell out', () => {
  assert.equal(alpha(colors.light.imageInk, 0.55), 'rgba(41,41,36,0.55)');
  assert.equal(alpha(colors.light.imageShade, 0), 'rgba(26,20,18,0)');
  assert.equal(alpha(colors.light.imageScrimSolid, 0.92), 'rgba(20,18,16,0.92)');
  assert.equal(alpha(colors.light.imageDim, 0.55), 'rgba(18,15,18,0.55)');
  assert.equal(alpha(colors.light.imageTextPrimary, 0.32), 'rgba(248,242,234,0.32)');
  assert.equal(alpha(colors.light.surface, 0.62), 'rgba(255,252,247,0.62)');
  assert.equal(alpha(colors.dark.surface, 0.4), 'rgba(25,25,25,0.4)');
});

test('alpha refuses a value that is not a six-digit hex, rather than returning a wrong color', () => {
  assert.throws(() => alpha(colors.light.imageChip, 0.5));
  assert.throws(() => alpha('#fff', 0.5));
});

test('the on-artwork tokens agree with each other and stay the same in every theme', () => {
  assert.equal(colors.light.imageChip, alpha(colors.light.imageInk, 0.72));
  assert.equal(colors.light.imageScrim, alpha(colors.light.imageScrimSolid, 0.6));
  const sets = [colors.dark, ...Object.values(themeFamilyVariants).flatMap(f => [f.light, f.dark])];
  for (const set of sets) {
    for (const key of Object.keys(set)) assert.equal(key.startsWith('image'), false, key);
  }
});

test('warningText has a value in light and dark, and brand colours are plain hex', async () => {
  assert.equal(typeof colors.light.warningText, 'string');
  assert.equal(typeof colors.dark.warningText, 'string');
  const { brandColors } = await import('../../brandColors.js');
  const flat = Object.values(brandColors).flatMap(v => (typeof v === 'string' ? [v] : Object.values(v)));
  assert.ok(flat.length > 15);
  for (const hex of flat) assert.match(hex, /^#[0-9A-F]{6}$/, hex);
});
