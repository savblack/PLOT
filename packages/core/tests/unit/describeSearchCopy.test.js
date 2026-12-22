import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { DESCRIBE_SEARCH, describeSearchOffered } from '../../copy/describeSearch.js';
import { PLANS_PAGE } from '../../copy/plansPage.js';
import { SEARCH_STAGE_B } from '../../copy/searchStageB.js';
import { SETTINGS_STAGE_B } from '../../copy/settingsStageB.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';
import { upgradeSheetContent } from '../../upgradeSheet.js';

// Describe search is on iPhone only (Savannah, 22 Dec 2026). The web app
// never calls configure({ describeSearchOffered }), so the default is "no".
const premiumPitch = () => JSON.stringify([
  PLANS_PAGE.premiumCard, PLANS_PAGE.premiumFeatures, PLANS_PAGE.planSummary, PLANS_PAGE.comparison.groups, PLANS_PAGE.faqs,
  SETTINGS_VIEW.billing.features, SETTINGS_STAGE_B.paywall.features,
  Object.keys(PLANS_PAGE.upgradeSheet.reasons).map(reason => upgradeSheetContent(reason)),
]);

test('the web app never sells or mentions Describe search', () => {
  assert.equal(describeSearchOffered(), false);
  const pitch = premiumPitch();
  assert.doesNotMatch(pitch, /describe|unlimited search|searches a day|free searches|past searches/i);
  // Ordinary search stays in the comparison table, on both plans.
  const row = PLANS_PAGE.comparison.groups.flatMap(g => g.rows).find(r => r.label === 'Discovery, search and where to watch');
  assert.deepEqual([row.free, row.premium], [true, true]);
});

test('the iPhone app names it the same way in every Premium list', () => {
  configure({ describeSearchOffered: true });
  try {
    const label = DESCRIBE_SEARCH.benefit.label;
    assert.equal(label, 'Unlimited Describe search');
    assert.ok(PLANS_PAGE.premiumCard.some(row => row.icon === 'pick' && row.label === label));
    assert.ok(PLANS_PAGE.premiumFeatures.some(row => row.id === 'filmPicker' && row.label === label));
    assert.ok(PLANS_PAGE.planSummary.includes(label));
    // The paywall and the Settings card read the list when drawn, not at import.
    assert.ok(SETTINGS_STAGE_B.paywall.features.includes(label));
    assert.ok(SETTINGS_VIEW.billing.features.includes(label));
    const row = PLANS_PAGE.comparison.groups.flatMap(g => g.rows).find(r => r.label === DESCRIBE_SEARCH.name);
    assert.deepEqual([row.free, row.premium], ['5 a day', 'Unlimited']);
    assert.ok(PLANS_PAGE.faqs.some(item => item.q === DESCRIBE_SEARCH.faq.q));
    assert.doesNotMatch(premiumPitch(), /on the web|\bweb\b|—/i);
  } finally { configure({ describeSearchOffered: false }); }
});

test('every line that counts names Describe search, and the limit card says title search is not limited', () => {
  const D = SEARCH_STAGE_B.describe;
  assert.equal(D.left(2, 5), '2 of 5 free Describe searches left today');
  assert.equal(D.limitTitle(5), 'That’s your 5 free Describe searches for today');
  for (const line of [D.limitBody, D.limitBodyPlain]) assert.match(line, /searching by title is never limited/i);
  assert.match(D.limitBody, /Premium has no daily limit on Describe search/);
  assert.doesNotMatch(D.limitBodyPlain, /Premium/);
  assert.match(D.busy, /Describe searches/);
  assert.doesNotMatch(JSON.stringify([D.left(2, 5), D.limitTitle(5), D.limitBody, D.limitBodyPlain, D.busy]), /—|\bAI\b/);
});
