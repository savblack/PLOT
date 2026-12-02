import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Compare is off by default, opt-in via env var', () => {
  const web = read('../../src/launchFeatures.js');
  const mobile = read('../../../mobile/lib/launchFeatures.ts');

  // Off by default: the launch setting reads an env var that defaults to
  // false. Set VITE_SHOW_COMPARE=true (web) or EXPO_PUBLIC_SHOW_COMPARE=true
  // (mobile) to restore it locally.
  assert.match(web, /VITE_SHOW_COMPARE/);
  assert.match(web, /const COMPARE_LAUNCHED = import\.meta\.env\.VITE_SHOW_COMPARE === 'true';/);
  assert.match(web, /export const SHOW_COMPARE = featureOn\('compare', COMPARE_LAUNCHED, KILLED_AT_LOAD\);/);
  assert.match(mobile, /EXPO_PUBLIC_SHOW_COMPARE/);
  assert.match(mobile, /export const SHOW_COMPARE = process\.env\.EXPO_PUBLIC_SHOW_COMPARE === 'true';/);
});

test('Compare has a kill switch in core', () => {
  const killSwitches = read('../../../../packages/core/killSwitches.js');
  assert.match(killSwitches, /compare: 'kill-compare'/);
});

test('Compare routes are conditional in the router', () => {
  const router = read('../../src/router.jsx');
  // Routes are gated behind SHOW_COMPARE, not registered unconditionally.
  assert.match(router, /SHOW_COMPARE/);
  assert.match(router, /\.\.\..*SHOW_COMPARE.*TasteOverlapPage/s);
  assert.match(router, /\.\.\..*SHOW_COMPARE.*ComparePickerPage/s);
});
