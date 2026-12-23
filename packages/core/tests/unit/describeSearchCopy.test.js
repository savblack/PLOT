import assert from 'node:assert/strict';
import test from 'node:test';

import { PLANS_PAGE } from '../../copy/plansPage.js';
import { SEARCH_STAGE_B } from '../../copy/searchStageB.js';
import { SETTINGS_STAGE_B } from '../../copy/settingsStageB.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';
import { upgradeSheetContent } from '../../upgradeSheet.js';

const premiumPitch = () => JSON.stringify([
  PLANS_PAGE.premiumCard, PLANS_PAGE.premiumFeatures, PLANS_PAGE.planSummary, PLANS_PAGE.comparison.groups, PLANS_PAGE.faqs,
  SETTINGS_VIEW.billing.features, SETTINGS_STAGE_B.paywall.features, SETTINGS_STAGE_B.paywall.featuresIphone,
  Object.keys(PLANS_PAGE.upgradeSheet.reasons).map(reason => upgradeSheetContent(reason)),
]);

test('neither app promotes enhanced search', () => {
  const pitch = premiumPitch();
  assert.doesNotMatch(pitch, /enhanced search|describe|unlimited search|searches a day|free searches|past searches/i);
  // Ordinary search stays in the comparison table, on both plans.
  const row = PLANS_PAGE.comparison.groups.flatMap(g => g.rows).find(r => r.label === 'Discovery, search and where to watch');
  assert.deepEqual([row.free, row.premium], [true, true]);
});

test('only the cap card explains the limit, respecting storefront restrictions', () => {
  const D = SEARCH_STAGE_B.describe;
  assert.equal(D.left, undefined);
  assert.match(D.limitTitle, /enhanced search cap for today/);
  for (const line of [D.limitBody, D.limitBodyPlain]) assert.match(line, /searching by title is never limited/i);
  assert.match(D.limitBody, /Premium for unlimited enhanced search/);
  assert.doesNotMatch(D.limitBodyPlain, /Premium/);
});
