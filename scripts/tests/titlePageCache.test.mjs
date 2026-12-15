import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const page = await readFile(resolve(root, 'supabase/functions/title-page/index.ts'), 'utf8');

// The cached lookups only help while every render goes through them. These
// checks fail if a render path reads the database directly again, or if the
// adult rule stops running before the keep-list is consulted.
test('title-page renders read the keep-list, content and summary through the caches', () => {
  assert.doesNotMatch(page, /\bloadTitlePlotContent\(/);
  assert.doesNotMatch(page, /\bloadTitleEditorSummary\(/);
  // Defined once, passed once as the fallback. Nothing else may call it.
  assert.equal(page.match(/titleIsKeepIndexedFromDb/g).length, 2);
  assert.match(page, /pageData\.plotContent\(/);
  assert.match(page, /pageData\.editorSummary\(/);
  assert.match(page, /indexThrottle\.claim\(rows\)/);
});

test('title-page still decides adult titles from the rule before any keep-list lookup', () => {
  const adult = page.indexOf('const adultBeforeLookup = adultTitleReason(');
  const lookup = page.indexOf('adultBeforeLookup ? ', adult);
  assert.ok(adult > 0 && lookup > adult);
  assert.match(page.slice(lookup, lookup + 160), /'not-member' as const : await titleIsKeepIndexed\(type, id, keepHint\)/);
  assert.match(page, /const indexable = keepIndexed === true && !isAdult;/);
  assert.match(page, /const isAdult = adultTitleReason\(\{ type, id, adult: data\.adult, keywords: tmdbKeywordNames\(data\) \}\) !== null;/);
});

test('a stale keep-list snapshot never answers not-member, so no noindex page is cached on old data', async () => {
  const source = await readFile(resolve(root, 'supabase/functions/_shared/titleKeepList.ts'), 'utf8');
  assert.match(source, /hit\.stale \? 'unknown' : 'not-member'/);
  assert.match(source, /if \(rows\.length === 0\) throw/);
});
