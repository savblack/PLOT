import assert from 'node:assert/strict';
import test from 'node:test';

import { onUpgradeSheetGateHit, reportUpgradeSheetGateHit, upgradeSheetContent, upgradeSheetGateFeature } from '../../upgradeSheet.js';
import { FREE_CUSTOM_LIST_CAP } from '../../premium.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';

test('the lists sheet names the free cap and fills the meter to it', () => {
  const content = upgradeSheetContent('lists');
  assert.equal(content.context, `You’ve used all ${FREE_CUSTOM_LIST_CAP} free lists`);
  assert.equal(content.meter, FREE_CUSTOM_LIST_CAP);
  assert.ok(content.title.length > 0);
  assert.ok(content.body.includes('unlimited custom lists'));
});

test('the lists sheet reuses the plans page rows, in order', () => {
  const labels = upgradeSheetContent('lists').also.map(row => row.label);
  assert.deepEqual(labels, ['Decide', 'Deeper viewing stats']);
});

test('an unknown reason returns null instead of an empty sheet', () => {
  assert.equal(upgradeSheetContent('nope'), null);
});

test('cut features have no sheet: the reason returns null, never an empty or stale sheet', () => {
  for (const reason of ['themes', 'pins', 'alerts', 'seasonAlerts', 'artwork', 'autoImport']) {
    assert.equal(upgradeSheetContent(reason), null, reason);
    assert.equal(upgradeSheetGateFeature(reason), null, reason);
  }
  assert.equal(upgradeSheetContent('lists', { family: 'sage' }).preview, null);
});

test('no sheet names a cut feature or promises a daily account check', () => {
  const text = JSON.stringify(Object.values(PLANS_PAGE.upgradeSheet.reasons).map(r => [r.context(5), r.title, r.body]));
  assert.doesNotMatch(text, /theme|people alerts|actor|director|whole.season|artwork|pin|every day|automatic|checks your account/i);
});

test('the smart lists sheet has no limit meter and sells the rules', () => {
  const content = upgradeSheetContent('smartLists');
  assert.equal(content.meter, 0);
  assert.ok(content.context.length > 0);
  assert.match(content.body, /keeps finding matches/);
  assert.doesNotMatch(`${content.context} ${content.title} ${content.body}`, /—/);
  assert.deepEqual(content.also.map(row => row.label), ['Decide', 'Deeper viewing stats']);
});

test('upgradeSheetGateFeature maps sheet-only reasons and skips caller-tracked list gates', () => {
  assert.equal(upgradeSheetGateFeature('alertEmail'), 'alert_email');
  assert.equal(upgradeSheetGateFeature('lists'), null);
  assert.equal(upgradeSheetGateFeature('smartLists'), null);
  assert.equal(upgradeSheetGateFeature('nope'), null);

  const hits = [];
  const off = onUpgradeSheetGateHit((feature) => hits.push(feature));
  reportUpgradeSheetGateHit('calendarFeed');
  reportUpgradeSheetGateHit('lists');
  reportUpgradeSheetGateHit('themes');
  reportUpgradeSheetGateHit('stats');
  off();
  reportUpgradeSheetGateHit('justDecide');
  assert.deepEqual(hits, ['calendar_feed', 'history_drilldown']);
});

test('every gate reason has sheet copy with no em dash, and the new ones report a feature', () => {
  const reasons = ['stats', 'calendarFeed', 'justDecide'];
  for (const reason of reasons) {
    const content = upgradeSheetContent(reason);
    assert.ok(content, reason);
    assert.equal(content.meter, 0);
    assert.ok(content.title.length > 0 && content.body.length > 0 && content.context.length > 0, reason);
    assert.equal(content.also.length, 2, reason);
    assert.doesNotMatch(`${content.context} ${content.title} ${content.body}`, /—/);
  }
  assert.equal(upgradeSheetGateFeature('stats'), 'history_drilldown');
  assert.equal(upgradeSheetGateFeature('calendarFeed'), 'calendar_feed');
  // The sheet replaced Just Decide's own card, so it carries that card's slug.
  assert.equal(upgradeSheetGateFeature('justDecide'), 'tonight_picker');
});
