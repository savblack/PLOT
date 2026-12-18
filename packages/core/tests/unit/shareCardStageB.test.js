import test from 'node:test';
import assert from 'node:assert/strict';
import { shareSheetLink, shareRoutes, shareSheetTitle, shareStep, shareUnlockLine } from '../../shareCardStageB.js';
import { CARD_IDS } from '../../shareCards.js';
import { SHARE_ORIGIN } from '../../sharing.js';
import { SHARE_CARDS } from '../../copy/shareCards.js';
import { PROFILE_STAGE_B } from '../../copy/profileStageB.js';

test('shareSheetTitle gives the month card its own title', () => {
  assert.equal(shareSheetTitle({ id: CARD_IDS.MONTH_WRAP }), 'month');
  assert.equal(shareSheetTitle({ id: CARD_IDS.STREAK }), 'card');
  assert.equal(shareSheetTitle(null), 'card');
  assert.ok(PROFILE_STAGE_B.sheet.titles.month && PROFILE_STAGE_B.sheet.titles.card);
});

test('shareUnlockLine says what each locked card still needs', () => {
  const need = { have: 2, needed: 5 };
  assert.equal(shareUnlockLine({ id: CARD_IDS.STREAK, need }, SHARE_CARDS), SHARE_CARDS.unlockStreak(5));
  assert.equal(shareUnlockLine({ id: CARD_IDS.TOP5_TV, need }, SHARE_CARDS), SHARE_CARDS.unlockTop5(2, 5));
  assert.equal(shareUnlockLine({ id: CARD_IDS.MONTH_WRAP, need, monthName: 'November' }, SHARE_CARDS), SHARE_CARDS.unlockMonth(2, 5, 'November'));
  assert.equal(shareUnlockLine({ id: CARD_IDS.HIGHLIGHTS, need }, SHARE_CARDS), SHARE_CARDS.unlockTitles(2, 5));
  // Every card id resolves to a sentence.
  for (const id of Object.values(CARD_IDS)) assert.equal(typeof shareUnlockLine({ id, need, monthName: 'May' }, SHARE_CARDS), 'string');
});

test('shareRoutes tries the device share sheet, then the clipboard, then a download', () => {
  assert.deepEqual(shareRoutes({ canShareFiles: true, canCopyImages: true }), ['native', 'copy', 'download']);
  assert.deepEqual(shareRoutes({ canCopyImages: true }), ['copy', 'download']);
  assert.deepEqual(shareRoutes(), ['download']);
});

test('shareStep stays inside the carousel', () => {
  assert.equal(shareStep(0, -1, 3), 0);
  assert.equal(shareStep(1, 1, 3), 2);
  assert.equal(shareStep(2, 1, 3), 2);
  assert.equal(shareStep(0, 1, 0), 0);
});

test('shareSheetLink is the profile when profiles are public, and Plot itself when they are not', () => {
  assert.match(shareSheetLink({ username: 'savannah' }, true), /\/u\/savannah/);
  assert.equal(shareSheetLink({ username: 'savannah' }, false), SHARE_ORIGIN);
  assert.equal(shareSheetLink(null, true), SHARE_ORIGIN);
});
