import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Watch Together and Compare are removed (PR #1859). These tests verify
// only the shared lists flag, which stays.

test('Shared lists flag is on by default, opt-out via env var', () => {
  const web = read('../../src/launchFeatures.js');
  const mobile = read('../../../mobile/lib/launchFeatures.ts');

  // On by default: the launch setting reads an env var that is true unless
  // set to exactly 'false'. This is independent of Watch Together (removed).
  assert.match(web, /VITE_SHOW_SHARED_LISTS/);
  assert.match(web, /const SHARED_LISTS_LAUNCHED = import\.meta\.env\.VITE_SHOW_SHARED_LISTS !== 'false';/);
  assert.match(web, /export const SHOW_SHARED_LISTS = featureOn\('sharedLists', SHARED_LISTS_LAUNCHED, KILLED_AT_LOAD\);/);
  assert.match(mobile, /EXPO_PUBLIC_SHOW_SHARED_LISTS/);
  assert.match(mobile, /export const SHOW_SHARED_LISTS = process\.env\.EXPO_PUBLIC_SHOW_SHARED_LISTS !== 'false';/);
});

test('Watch Together flag is no longer exported', () => {
  const web = read('../../src/launchFeatures.js');
  assert.doesNotMatch(web, /export const SHOW_WATCH_TOGETHER/);
});
