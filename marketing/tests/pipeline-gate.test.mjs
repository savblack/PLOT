import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextStatus, postHasCards, postNeedsCards, queueBlockReason, renderAction, saveExitAction,
} from '../lib/pipelineGate.mjs';

const copy = { x: 'Hello', instagram: 'Hello', threads: 'Hello' };
const cards = [{ portrait_path: 'id/card-0-portrait.jpg', landscape_path: 'id/card-0-landscape.jpg' }];

const row = (overrides) => ({
  post_type: 'countdown',
  status: 'copy_ready',
  copy,
  media: null,
  scheduled_for: '2026-12-02T00:00:00Z',
  ...overrides,
});

test('social posts need both crops; guides do not', () => {
  assert.equal(postNeedsCards(row({})), true);
  assert.equal(postNeedsCards(row({ post_type: 'hidden_gem' })), true);
  assert.equal(postNeedsCards(row({ post_type: 'trailer' })), true);
  assert.equal(postNeedsCards(row({ post_type: 'trending' })), true);
  assert.equal(postNeedsCards(row({ post_type: 'question' })), true);
  assert.equal(postNeedsCards(row({ post_type: 'guide' })), false);
  assert.equal(postHasCards(row({ media: cards })), true);
  assert.equal(postHasCards(row({ media: [] })), false);
  assert.equal(postHasCards(row({ media: [{ portrait_path: 'p.jpg' }] })), false);
  assert.equal(postHasCards(row({})), false);
});

test('a card post with no media is not queued', () => {
  assert.equal(queueBlockReason(row({})), 'missing_cards');
  assert.equal(queueBlockReason(row({ status: 'approved', media: [] })), 'missing_cards');
  assert.equal(queueBlockReason(row({ media: cards })), null);
});

test('questions need cards; guides do not', () => {
  assert.equal(queueBlockReason(row({ post_type: 'question', media: null })), 'missing_cards');
  assert.equal(queueBlockReason(row({ post_type: 'guide', media: null })), null);
  assert.equal(queueBlockReason(row({ post_type: 'question', media: [] })), 'missing_cards');
  assert.equal(queueBlockReason(row({ post_type: 'question', media: cards })), null);
});

test('copy_ready card posts render, and approved card posts render without losing approval', () => {
  assert.equal(renderAction(row({})), 'generate');
  assert.equal(renderAction(row({ status: 'approved' })), 'generate');
  assert.equal(renderAction(row({ status: 'approved', media: [] })), 'generate');
  assert.equal(renderAction(row({ status: 'needs_review' })), 'generate');
  assert.equal(renderAction(row({ status: 'failed' })), 'generate');
  assert.equal(nextStatus(row({ status: 'approved' })), 'approved');
});

test('a rendered post is approved with no review step', () => {
  assert.equal(nextStatus(row({ status: 'copy_ready' })), 'approved');
  assert.equal(nextStatus(row({ status: 'generated' })), 'approved');
  assert.equal(nextStatus(row({ status: 'failed' })), 'approved');
  assert.equal(nextStatus(row({ post_type: 'guide', status: 'copy_ready' })), 'approved');
});

test('a row left unapproved under the old review flow is not approved by a card retry', () => {
  assert.equal(nextStatus(row({ status: 'needs_review' })), 'needs_review');
  assert.equal(nextStatus(row({ status: 'needs_review', media: [] })), 'needs_review');
});

test('a card post that already has files is not rendered again', () => {
  assert.equal(renderAction(row({ status: 'approved', media: cards })), 'skip');
  assert.equal(renderAction(row({ status: 'needs_review', media: cards })), 'skip');
  assert.equal(renderAction(row({ status: 'generated', media: cards })), 'promote');
  assert.equal(renderAction(row({ status: 'copy_ready', media: cards })), 'promote');
});

test('questions render missing cards, while guides finish without cards', () => {
  const now = new Date('2026-11-30T00:00:00Z');
  assert.equal(renderAction(row({ post_type: 'question', status: 'copy_ready' }), now), 'generate');
  assert.equal(renderAction(row({ post_type: 'question', status: 'approved' }), now), 'generate');
  assert.equal(renderAction(row({ post_type: 'question', status: 'needs_review' }), now), 'generate');
  assert.equal(renderAction(row({ post_type: 'question', status: 'needs_review', scheduled_for: '2026-11-28T00:00:00Z', media: [] }), now), 'skip');
  assert.equal(renderAction(row({ post_type: 'question', status: 'generated', media: cards }), now), 'promote');
  assert.equal(renderAction(row({ post_type: 'question', status: 'needs_review', media: cards }), now), 'skip');
  assert.equal(renderAction(row({ post_type: 'guide', status: 'copy_ready' })), 'generate');
  assert.equal(renderAction(row({ post_type: 'guide', status: 'approved' })), 'skip');
});

test('planned, skipped, and published rows are left alone', () => {
  assert.equal(renderAction(row({ status: 'planned' })), 'skip');
  assert.equal(renderAction(row({ status: 'skipped' })), 'skip');
  assert.equal(renderAction(row({ status: 'published', media: null })), 'skip');
  assert.equal(renderAction(row({ copy: null })), 'skip');
});

test('a partial copy rejection still continues into render', () => {
  assert.equal(saveExitAction(0), 'continue');
  assert.equal(saveExitAction(1), 'continue_and_fail');
  assert.equal(saveExitAction(2), 'abort');
  assert.equal(saveExitAction(null), 'abort');
});
