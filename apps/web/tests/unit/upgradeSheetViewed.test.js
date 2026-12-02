import assert from 'node:assert/strict';
import test from 'node:test';
import {
  upgradeSheetGateFeature,
  upgradeSheetViewedFeature,
  onUpgradeSheetGateViewed,
  reportUpgradeSheetGateViewed,
} from '@plot/core/upgradeSheet.js';

// ── upgradeSheetViewedFeature ───────────────────────────────────────────────

test('viewed feature returns a slug for every sheet-based gate reason', () => {
  // Every UNTRACKED reason (the ones that only fire from the sheet).
  const untrackedReasons = [
    'themes', 'pins', 'alerts', 'seasonAlerts', 'alertEmail',
    'artwork', 'stats', 'tasteOverlap', 'calendarFeed', 'autoImport', 'justDecide',
  ];
  for (const reason of untrackedReasons) {
    assert.ok(upgradeSheetViewedFeature(reason), `expected a slug for ${reason}`);
  }
});

test('viewed feature returns a slug for direct-fire gate reasons too', () => {
  // These fire premium_gate_hit at their own action site, but the viewed
  // event still fires when the sheet opens.
  assert.equal(upgradeSheetViewedFeature('lists'), 'custom_lists');
  assert.equal(upgradeSheetViewedFeature('smartLists'), 'smart_lists');
  assert.equal(upgradeSheetViewedFeature('collaborativeLists'), 'collaborative_lists');
  assert.equal(upgradeSheetViewedFeature('watchTogether'), 'watch_together');
});

test('viewed feature returns null for unknown reasons', () => {
  assert.equal(upgradeSheetViewedFeature('nonexistent'), null);
});

test('every gate-hit feature is also a gate-viewed feature', () => {
  // If a reason has a gate-hit slug, it must also have a gate-viewed slug.
  const reasons = [
    'themes', 'pins', 'alerts', 'seasonAlerts', 'alertEmail',
    'artwork', 'stats', 'tasteOverlap', 'calendarFeed', 'autoImport', 'justDecide',
  ];
  for (const reason of reasons) {
    const hitSlug = upgradeSheetGateFeature(reason);
    const viewedSlug = upgradeSheetViewedFeature(reason);
    assert.ok(hitSlug, `expected gate-hit slug for ${reason}`);
    assert.ok(viewedSlug, `expected gate-viewed slug for ${reason}`);
  }
});

// ── reportUpgradeSheetGateViewed ────────────────────────────────────────────

test('reportUpgradeSheetGateViewed calls listeners with feature and surface', () => {
  const calls = [];
  const unsub = onUpgradeSheetGateViewed((feature, surface) => {
    calls.push({ feature, surface });
  });
  reportUpgradeSheetGateViewed('themes');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].feature, 'themes');
  assert.equal(calls[0].surface, 'upgrade_sheet');
  unsub();
});

test('reportUpgradeSheetGateViewed does not call listeners for unknown reasons', () => {
  const calls = [];
  const unsub = onUpgradeSheetGateViewed(() => { calls.push(true); });
  reportUpgradeSheetGateViewed('nonexistent');
  assert.equal(calls.length, 0);
  unsub();
});

test('reportUpgradeSheetGateViewed swallows listener errors', () => {
  const calls = [];
  const unsub1 = onUpgradeSheetGateViewed(() => { throw new Error('boom'); });
  const unsub2 = onUpgradeSheetGateViewed((feature) => { calls.push(feature); });
  // Should not throw, and the second listener should still be called.
  reportUpgradeSheetGateViewed('pins');
  assert.equal(calls.length, 1);
  assert.equal(calls[0], 'pins');
  unsub1();
  unsub2();
});

test('unsubscribing removes the listener', () => {
  const calls = [];
  const unsub = onUpgradeSheetGateViewed(() => { calls.push(true); });
  unsub();
  reportUpgradeSheetGateViewed('themes');
  assert.equal(calls.length, 0);
});

// Trial reasons should not map to a viewed feature (they are prompts, not gates).
test('trial reasons return null from viewed feature', () => {
  assert.equal(upgradeSheetViewedFeature('trialAfterOnboarding'), null);
  assert.equal(upgradeSheetViewedFeature('trialAfterTraktImport'), null);
  assert.equal(upgradeSheetViewedFeature('trialAfterValue'), null);
});
