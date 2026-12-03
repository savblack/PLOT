import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TILE_LOAD_TIMEOUT_MS,
  TILE_LOAD_OK_MS,
  tileLoadOutcome,
  tileLoadPayload,
} from '@plot/core/onboardingTileTimer.js';

// ── tileLoadOutcome ─────────────────────────────────────────────────────────

test('outcome is "ok" when every measured tile loaded', () => {
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 12, timedOut: false }), 'ok');
});

test('outcome is "partial" when some tiles loaded and some errored', () => {
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 8, timedOut: false }), 'partial');
});

test('outcome is "failed" when no tiles loaded (all errored)', () => {
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 0, timedOut: false }), 'failed');
});

test('outcome is "failed" when tileCount is 0 (items never arrived or no viewport images)', () => {
  assert.equal(tileLoadOutcome({ tileCount: 0, loadedCount: 0, timedOut: false }), 'failed');
});

test('outcome is "timeout" when timedOut, regardless of loaded count', () => {
  // All loaded but timed out (shouldn't happen in practice but the guard is correct).
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 12, timedOut: true }), 'timeout');
  // None loaded.
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 0, timedOut: true }), 'timeout');
  // Some loaded.
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 6, timedOut: true }), 'timeout');
  // Items never arrived (tileCount 0, timeout).
  assert.equal(tileLoadOutcome({ tileCount: 0, loadedCount: 0, timedOut: true }), 'timeout');
});

test('one loaded tile out of many is "partial", not "failed"', () => {
  assert.equal(tileLoadOutcome({ tileCount: 12, loadedCount: 1, timedOut: false }), 'partial');
});

// ── tileLoadPayload ─────────────────────────────────────────────────────────

test('payload includes outcome, timed_out, and rounds load_ms', () => {
  const payload = tileLoadPayload({
    step: 'seed',
    tileCount: 6,
    loadedCount: 6,
    startMs: 1000,
    endMs: 2500.7,
    timedOut: false,
  });
  assert.deepEqual(payload, {
    step: 'seed',
    tile_count: 6,
    loaded_count: 6,
    load_ms: 1501,
    outcome: 'ok',
    timed_out: false,
  });
});

test('payload shows timeout outcome with timed_out true', () => {
  const payload = tileLoadPayload({
    step: 'seed',
    tileCount: 6,
    loadedCount: 3,
    startMs: 0,
    endMs: 10000,
    timedOut: true,
  });
  assert.equal(payload.outcome, 'timeout');
  assert.equal(payload.timed_out, true);
  assert.equal(payload.load_ms, 10000);
});

test('payload for items-never-arrived case (tileCount 0, timeout)', () => {
  const payload = tileLoadPayload({
    step: 'seed',
    tileCount: 0,
    loadedCount: 0,
    startMs: 100,
    endMs: 10100,
    timedOut: true,
  });
  assert.equal(payload.tile_count, 0);
  assert.equal(payload.loaded_count, 0);
  assert.equal(payload.outcome, 'timeout');
  assert.equal(payload.timed_out, true);
  assert.equal(payload.load_ms, 10000);
});

test('payload for all-errored case (tileCount > 0, loadedCount 0, no timeout)', () => {
  const payload = tileLoadPayload({
    step: 'seed',
    tileCount: 6,
    loadedCount: 0,
    startMs: 0,
    endMs: 3000,
    timedOut: false,
  });
  assert.equal(payload.outcome, 'failed');
  assert.equal(payload.timed_out, false);
  assert.equal(payload.loaded_count, 0);
  assert.equal(payload.tile_count, 6);
});

test('payload for partial load (some errored, some loaded)', () => {
  const payload = tileLoadPayload({
    step: 'seed',
    tileCount: 6,
    loadedCount: 4,
    startMs: 0,
    endMs: 1800,
    timedOut: false,
  });
  assert.equal(payload.outcome, 'partial');
  assert.equal(payload.loaded_count, 4);
  assert.equal(payload.tile_count, 6);
});

// ── constants ───────────────────────────────────────────────────────────────

test('TILE_LOAD_TIMEOUT_MS is 10 seconds', () => {
  assert.equal(TILE_LOAD_TIMEOUT_MS, 10_000);
});

test('TILE_LOAD_OK_MS is 2 seconds', () => {
  assert.equal(TILE_LOAD_OK_MS, 2_000);
});
