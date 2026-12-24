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
  const untrackedReasons = ['calendarFeed', 'alerts'];
  for (const reason of untrackedReasons) {
    assert.ok(upgradeSheetViewedFeature(reason), `expected a slug for ${reason}`);
  }
});

test('reasons for cut features report nothing, because no sheet opens for them', () => {
  // themes, pins and artwork have sheets again but report at their own site.
  // alerts (Follow on a person) came back on 23 Dec 2026 and reports people_alerts.
  for (const reason of ['themes', 'pins', 'seasonAlerts', 'artwork', 'autoImport', 'collaborativeLists', 'watchTogether', 'stats']) {
    assert.equal(upgradeSheetViewedFeature(reason), null, reason);
    assert.equal(upgradeSheetGateFeature(reason), null, reason);
  }
});

test('following a person reports people_alerts from the sheet', () => {
  assert.equal(upgradeSheetGateFeature('alerts'), 'people_alerts');
  assert.equal(upgradeSheetViewedFeature('alerts'), 'people_alerts');
});

test('viewed feature returns a slug for direct-fire gate reasons too', () => {
  // These fire premium_gate_hit at their own action site, but the viewed
  // event still fires when the sheet opens.
  assert.equal(upgradeSheetViewedFeature('lists'), 'custom_lists');
  assert.equal(upgradeSheetViewedFeature('smartLists'), 'smart_lists');
});

test('viewed feature returns null for unknown reasons', () => {
  assert.equal(upgradeSheetViewedFeature('nonexistent'), null);
});

test('every gate-hit feature is also a gate-viewed feature', () => {
  // If a reason has a gate-hit slug, it must also have a gate-viewed slug.
  const reasons = ['calendarFeed'];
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
  reportUpgradeSheetGateViewed('calendarFeed');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].feature, 'calendar_feed');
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
  reportUpgradeSheetGateViewed('calendarFeed');
  assert.equal(calls.length, 1);
  assert.equal(calls[0], 'calendar_feed');
  unsub1();
  unsub2();
});

test('unsubscribing removes the listener', () => {
  const calls = [];
  const unsub = onUpgradeSheetGateViewed(() => { calls.push(true); });
  unsub();
  reportUpgradeSheetGateViewed('calendarFeed');
  assert.equal(calls.length, 0);
});

// Trial reasons should not map to a viewed feature (they are prompts, not gates).
test('trial reasons return null from viewed feature', () => {
  assert.equal(upgradeSheetViewedFeature('trialAfterOnboarding'), null);
  assert.equal(upgradeSheetViewedFeature('trialAfterTraktImport'), null);
  assert.equal(upgradeSheetViewedFeature('trialAfterValue'), null);
});
