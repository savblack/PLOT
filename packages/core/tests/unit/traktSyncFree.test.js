import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { SETTINGS_VIEW } from '../../copy/settingsView.js';

// Owner decision, 24 Dec 2026: Trakt's manual sync is free, the same as
// Simkl's "Sync now". Neither the edge function nor the copy may put it
// behind Premium again.
const traktSync = readFileSync(new URL('../../../../supabase/functions/trakt-sync/index.ts', import.meta.url), 'utf8');

test('the trakt-sync request handler does not check Premium before a sync', () => {
  // From reading the action to dispatching it: every gate a sync passes through.
  const start = traktSync.indexOf('const action =');
  const end = traktSync.indexOf('return await handleSync');
  assert.ok(start > -1 && end > start, 'handler shape changed; update this test');
  const handler = traktSync.slice(start, end);
  assert.doesNotMatch(handler, /premium_required|is_premium/);
  // The read-only free-plan rule still applies to sync.
  assert.match(handler, /'sync'[^\n]*screenReadOnly/);
});

test('Settings copy no longer describes a paused or Premium-only Trakt sync', () => {
  const integrations = SETTINGS_VIEW.integrations;
  for (const key of ['pausedNeedsPremium', 'syncNeedsPremium', 'syncNeedsPremiumMessage']) {
    assert.equal(key in integrations, false, key);
  }
  assert.doesNotMatch(integrations.traktBlurb, /premium/i);
  assert.doesNotMatch(integrations.connectTraktToSync, /premium/i);
});
