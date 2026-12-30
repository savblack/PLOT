import assert from 'node:assert/strict';
import test from 'node:test';
import { SMART_LIST_STAGE_B } from '../../copy/smartListStageB.js';

test('the live count groups thousands, so a large TMDB total reads as a number', () => {
  assert.equal(SMART_LIST_STAGE_B.matchNow(20001), '20,001 titles match right now');
  assert.equal(SMART_LIST_STAGE_B.matchNow(1234567), '1,234,567 titles match right now');
  assert.equal(SMART_LIST_STAGE_B.matchNow(14), '14 titles match right now');
  assert.equal(SMART_LIST_STAGE_B.matchNow(1), '1 title matches right now');
  assert.equal(SMART_LIST_STAGE_B.matchNow(0), '0 titles match right now');
});
