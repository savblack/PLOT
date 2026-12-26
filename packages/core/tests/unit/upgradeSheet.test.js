import assert from 'node:assert/strict';
import test from 'node:test';

import { onUpgradeSheetGateHit, reportUpgradeSheetGateHit, upgradeSheetContent, upgradeSheetGateFeature, upgradeSheetViewedFeature } from '../../upgradeSheet.js';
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
  assert.deepEqual(labels, ['Track everything together', 'Live calendar subscription']);
});

test('an unknown reason returns null instead of an empty sheet', () => {
  assert.equal(upgradeSheetContent('nope'), null);
});

test('cut features have no sheet: the reason returns null, never an empty or stale sheet', () => {
  for (const reason of ['seasonAlerts', 'autoImport']) {
    assert.equal(upgradeSheetContent(reason), null, reason);
    assert.equal(upgradeSheetGateFeature(reason), null, reason);
  }
  assert.equal(upgradeSheetContent('lists', { family: 'sage' }).preview, null);
});

test('following a person has a sheet again (23 Dec 2026) and reports people_alerts', () => {
  const content = upgradeSheetContent('alerts');
  assert.equal(content.title, 'Follow the people you love watching.');
  assert.equal(upgradeSheetGateFeature('alerts'), 'people_alerts');
});

test('no sheet names a cut feature or promises a daily account check', () => {
  const lines = (reasons) => JSON.stringify(reasons.map(r => [r.context(5), r.title, r.body]));
  // Simkl's automatic sync is the one sheet allowed to say "automatic": Savannah
  // made it Premium, under that name, on 26 Dec 2026. Automatic Plex and Trakt
  // imports stay cut, so every other sheet is still held to the whole list, and
  // Simkl's is still held to the rest of it (it runs when Plot opens, not daily).
  const { simklAutoSync, ...others } = PLANS_PAGE.upgradeSheet.reasons;
  assert.doesNotMatch(lines(Object.values(others)), /people alerts|actor|director|whole.season|every day|automatic|checks your account/i);
  assert.doesNotMatch(lines([simklAutoSync]), /people alerts|actor|director|whole.season|every day|daily|checks your account|plex|trakt/i);
});

test('the smart lists sheet has no limit meter and sells the rules', () => {
  const content = upgradeSheetContent('smartLists');
  assert.equal(content.meter, 0);
  assert.ok(content.context.length > 0);
  assert.match(content.body, /the list fills itself/);
  assert.doesNotMatch(`${content.context} ${content.title} ${content.body}`, /—/);
  assert.deepEqual(content.also.map(row => row.label), ['Track everything together', 'Live calendar subscription']);
});

test('upgradeSheetGateFeature maps sheet-only reasons and skips caller-tracked list gates', () => {
  assert.equal(upgradeSheetGateFeature('lists'), null);
  assert.equal(upgradeSheetGateFeature('smartLists'), null);
  assert.equal(upgradeSheetGateFeature('nope'), null);

  const hits = [];
  const off = onUpgradeSheetGateHit((feature) => hits.push(feature));
  reportUpgradeSheetGateHit('calendarFeed');
  reportUpgradeSheetGateHit('lists');
  reportUpgradeSheetGateHit('themes');
  off();
  reportUpgradeSheetGateHit('nope');
  assert.deepEqual(hits, ['calendar_feed']);
});

test('every gate reason has sheet copy with no em dash, and the new ones report a feature', () => {
  const reasons = ['calendarFeed'];
  for (const reason of reasons) {
    const content = upgradeSheetContent(reason);
    assert.ok(content, reason);
    assert.equal(content.meter, 0);
    assert.ok(content.title.length > 0 && content.body.length > 0 && content.context.length > 0, reason);
    assert.equal(content.also.length, 2, reason);
    assert.doesNotMatch(`${content.context} ${content.title} ${content.body}`, /—/);
  }
  assert.equal(upgradeSheetGateFeature('calendarFeed'), 'calendar_feed');
  // Decide's one-pick-a-day sheet went with the Decide page (22 Dec 2026).
  assert.equal(upgradeSheetContent('justDecide'), null);
  assert.equal(upgradeSheetGateFeature('justDecide'), null);
});

test('viewing stats are free: no sheet, no gate slug, and nothing sells them as Premium', () => {
  // Decided 18 Dec 2026. The `stats` reason and its copy are gone.
  assert.equal(upgradeSheetContent('stats'), null);
  assert.equal(upgradeSheetGateFeature('stats'), null);
  assert.equal(upgradeSheetViewedFeature('stats'), null);
  const premiumOnly = JSON.stringify([
    PLANS_PAGE.premiumCard,
    PLANS_PAGE.premiumFeatures,
    PLANS_PAGE.planSummary,
    Object.values(PLANS_PAGE.upgradeSheet.reasons).map(r => [r.context(5), r.title, r.body, r.also]),
  ]);
  assert.doesNotMatch(premiumOnly, /stat/i);
  // Every `also` icon still names a row of the Premium card, so no sheet lists a blank.
  for (const [reason, copy] of Object.entries(PLANS_PAGE.upgradeSheet.reasons)) {
    assert.equal(upgradeSheetContent(reason).also.length, copy.also.length, reason);
  }
  // Free lists them, and the comparison table ticks both plans.
  assert.ok(PLANS_PAGE.freeCard.some(row => row.icon === 'stats'));
  assert.ok(PLANS_PAGE.freeFeatures.some(f => f.id === 'statistics'));
  const row = PLANS_PAGE.comparison.groups.flatMap(g => g.rows).find(r => r.label === 'Viewing stats');
  assert.deepEqual([row.free, row.premium], [true, true]);
  assert.doesNotMatch(JSON.stringify(PLANS_PAGE), /deeper|limited viewing|overview stays free/i);
});
