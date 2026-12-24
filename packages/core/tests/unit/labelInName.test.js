import test from 'node:test';
import assert from 'node:assert/strict';
import { MEDIA } from '../../copy/media.js';
import { SEARCH_STAGE_B } from '../../copy/searchStageB.js';
import { ONBOARDING_FLOW } from '../../copy/onboardingFlow.js';

// WCAG 2.5.3 (label in name): a button's spoken name holds the words it shows,
// so someone using voice control can say what they see to press it.

test('withShown puts the shown words after the label, in order', () => {
  assert.equal(MEDIA.withShown('Open Dune', 'Movie'), 'Open Dune, Movie');
  assert.equal(MEDIA.withShown('Open Dune', 'Movie', '2021 · Science Fiction'), 'Open Dune, Movie, 2021 · Science Fiction');
});

test('withShown leaves out parts that are not on screen', () => {
  assert.equal(MEDIA.withShown('Open Dune', null, '', undefined, false), 'Open Dune');
  assert.equal(MEDIA.withShown('Open Dune', undefined, 'TV'), 'Open Dune, TV');
});

test('the search row toggle is named by its visible words, then the title', () => {
  const label = SEARCH_STAGE_B.wantLabel('Dune');
  assert.ok(label.startsWith(SEARCH_STAGE_B.want), label);
  assert.ok(label.endsWith('Dune'), label);
  assert.equal(SEARCH_STAGE_B.wantLabel, ONBOARDING_FLOW.pick5.wantLabel);
});
