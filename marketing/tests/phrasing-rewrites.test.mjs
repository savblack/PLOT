import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPhrasingRewrites } from '../copy/phrasingRewrites.mjs';

test('rewrites replace only the named phrases and leave the rest of the paragraph', () => {
  const body = [
    'Unified tracker roundups keep stacking Hobi, Moviebase, Matinee, Popcorn, JustReel, Trakt, and peers into one SERP. Portability anxiety sits underneath both.',
    'Other apps may gate sync, stats, or social features. This piece is signup-intent only and does not upsell Premium.',
  ];
  const { page_body, applied, missing } = applyPhrasingRewrites(body, [
    { current: 'into one SERP', proposed: 'onto one crowded search page' },
    { current: 'This piece is signup-intent only and does not upsell Premium.', proposed: '' },
  ]);
  assert.equal(applied.length, 2);
  assert.equal(missing.length, 0);
  assert.match(page_body[0], /onto one crowded search page/);
  assert.equal(page_body[0].includes('SERP'), false);
  assert.equal(page_body[1], 'Other apps may gate sync, stats, or social features.');
  assert.equal(page_body[1].includes('signup-intent'), false);
});

test('a missing phrase is reported and does not change the body', () => {
  const body = ['Nothing jargon-y here.'];
  const { page_body, applied, missing } = applyPhrasingRewrites(body, [
    { current: 'into one SERP', proposed: 'onto one crowded search page' },
  ]);
  assert.deepEqual(page_body, body);
  assert.equal(applied.length, 0);
  assert.equal(missing.length, 1);
});

test('the em-dash rewrite uses a comma per Alix approval', () => {
  const body = [
    'Most alternative articles answer: I want movies and TV together. This sale moment answers: who owns my ratings home, and can I leave with my data? Different intent, different page. A useful article answers the ownership question honestly, teaches export, and only then compares options - without fearmongering or inventing a crisis.',
  ];
  const { page_body, applied } = applyPhrasingRewrites(body, [
    {
      current: 'Most alternative articles answer: I want movies and TV together. This sale moment answers: who owns my ratings home, and can I leave with my data? Different intent, different page. A useful article answers the ownership question honestly, teaches export, and only then compares options - without fearmongering or inventing a crisis.',
      proposed: 'Most alternative guides answer a different question: how to keep movies and TV in one place. This page is about the sale itself, who owns your ratings home, and whether you can leave with your data. A useful version answers that honestly, explains how to export, and only then compares options, without fearmongering or inventing a crisis.',
    },
  ]);
  assert.equal(applied.length, 1);
  assert.match(page_body[0], /options, without fearmongering/,
    'the rewrite uses a comma before "without", not an em dash');
  assert.doesNotMatch(page_body[0], /Different intent/);
});
