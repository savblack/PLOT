import assert from 'node:assert/strict';
import test from 'node:test';
import { simklAutoSyncDue, SIMKL_AUTO_SYNC_MIN_MS } from '../../simklSync.js';
import { SIMKL_AUTO_SYNC_MIN_MS as EDGE_MIN_MS } from '../../../../supabase/functions/_shared/simklSync.js';
import { upgradeSheetContent, upgradeSheetGateFeature } from '../../upgradeSheet.js';
import { IMPORT_VIEW } from '../../copy/importView.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';

const now = Date.parse('2026-12-26T12:00:00Z');
const ago = (ms) => new Date(now - ms).toISOString();

test('the apps and the edge function hold the same automatic sync window', () => {
  assert.equal(SIMKL_AUTO_SYNC_MIN_MS, EDGE_MIN_MS);
});

test('an automatic sync runs when nothing is recent', () => {
  assert.equal(simklAutoSyncDue({ now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: null, lastAskedAt: null, now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: 'not a date', now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: ago(SIMKL_AUTO_SYNC_MIN_MS), now }), true);
});

test('it waits when this device asked, or any device synced, inside the window', () => {
  assert.equal(simklAutoSyncDue({ lastAskedAt: now - 1000, now }), false);
  assert.equal(simklAutoSyncDue({ lastSyncAt: ago(SIMKL_AUTO_SYNC_MIN_MS - 1000), now }), false);
  // Asked long ago here, but Sync now ran a minute ago on another device.
  assert.equal(simklAutoSyncDue({ lastAskedAt: now - SIMKL_AUTO_SYNC_MIN_MS, lastSyncAt: ago(60_000), now }), false);
});

test('Simkl automatic sync has an upgrade sheet and reports its own gate', () => {
  const sheet = upgradeSheetContent('simklAutoSync');
  assert.ok(sheet);
  assert.match(sheet.body, /Sync now stays free/);
  assert.equal(upgradeSheetGateFeature('simklAutoSync'), 'simkl_auto_sync');
  // Automatic Plex and Trakt imports stay cut.
  assert.equal(upgradeSheetContent('autoImport'), null);
});

test('Simkl wording: Plot follows Simkl and sends nothing back', () => {
  for (const line of [
    IMPORT_VIEW.simklSyncHint, IMPORT_VIEW.simklConnectedReady, IMPORT_VIEW.simklSyncedSummary(2, 1),
    SETTINGS_VIEW.integrations.simklBlurb, SETTINGS_VIEW.sources.simklAutoOnHint, SETTINGS_VIEW.sources.simklAutoPremiumHint,
    SETTINGS_VIEW.sources.simklAutoNeedsPremiumMessage,
  ]) {
    assert.doesNotMatch(line, /exchange|two-way|sent to Simkl|—/i, line);
  }
});
