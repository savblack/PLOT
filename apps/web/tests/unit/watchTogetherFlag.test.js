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

test('Shared lists flag is on by default, opt-out via env var', () => {
  const web = read('../../src/launchFeatures.js');
  const mobile = read('../../../mobile/lib/launchFeatures.ts');

  // On by default: the launch setting reads an env var that is true unless
  // set to exactly 'false'. This is independent of Watch Together.
  assert.match(web, /VITE_SHOW_SHARED_LISTS/);
  assert.match(web, /const SHARED_LISTS_LAUNCHED = import\.meta\.env\.VITE_SHOW_SHARED_LISTS !== 'false';/);
  assert.match(web, /export const SHOW_SHARED_LISTS = featureOn\('sharedLists', SHARED_LISTS_LAUNCHED, KILLED_AT_LOAD\);/);
  assert.match(mobile, /EXPO_PUBLIC_SHOW_SHARED_LISTS/);
  assert.match(mobile, /export const SHOW_SHARED_LISTS = process\.env\.EXPO_PUBLIC_SHOW_SHARED_LISTS !== 'false';/);
});

test('Shared lists flag is independent of Watch Together', () => {
  const web = read('../../src/launchFeatures.js');
  // SHOW_SHARED_LISTS does not reference SHOW_WATCH_TOGETHER or
  // WATCH_TOGETHER_LAUNCHED in its definition.
  const slLine = web.match(/export const SHOW_SHARED_LISTS = .*/)?.[0] ?? '';
  assert.ok(!slLine.includes('WATCH_TOGETHER'), 'SHOW_SHARED_LISTS must not depend on WATCH_TOGETHER');
});
