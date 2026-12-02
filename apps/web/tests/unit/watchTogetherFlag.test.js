import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Watch Together is off by default, opt-in via env var', () => {
  const web = read('../../src/launchFeatures.js');
  const mobile = read('../../../mobile/lib/launchFeatures.ts');

  // Off by default: the launch setting reads an env var that defaults to
  // false. Set VITE_SHOW_WATCH_TOGETHER=true (web) or
  // EXPO_PUBLIC_SHOW_WATCH_TOGETHER=true (mobile) to restore it locally.
  assert.match(web, /VITE_SHOW_WATCH_TOGETHER/);
  assert.match(web, /const WATCH_TOGETHER_LAUNCHED = import\.meta\.env\.VITE_SHOW_WATCH_TOGETHER === 'true';/);
  assert.match(web, /export const SHOW_WATCH_TOGETHER = featureOn\('watchTogether', WATCH_TOGETHER_LAUNCHED, KILLED_AT_LOAD\);/);
  assert.doesNotMatch(web, /const WATCH_TOGETHER_LAUNCHED = true;/);
  assert.match(mobile, /EXPO_PUBLIC_SHOW_WATCH_TOGETHER/);
  assert.match(mobile, /export const SHOW_WATCH_TOGETHER = process\.env\.EXPO_PUBLIC_SHOW_WATCH_TOGETHER === 'true';/);
});
