import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { isAppVisible, onAppVisibilityChange } from '../../appVisibility.js';
import { trackingDataRefresh, trackingJobActive, TRACKING_DATA_REFRESH_MS } from '../../useTrackingJobs.js';

/* During an import the job list is polled every 15 seconds. Each tick used to
 * tell history and lists to read themselves again whenever the imported count
 * had moved, which re-downloaded a person's whole history four times a minute.
 * trackingDataRefresh is the rule that replaced it.
 */

const T0 = Date.parse('2026-12-14T10:00:00Z');
const job = (id, status, imported, updated_at = null) => ({ id, status, imported, updated_at });

/** Feed a series of polls through the rule; returns which of them asked for a refresh. */
function run(polls) {
  let state = null;
  return polls.map(([at, jobs]) => {
    const result = trackingDataRefresh(state, jobs, T0 + at);
    state = result.state;
    return result.refresh;
  });
}

test('queued, running and retry_wait are the statuses worth polling for', () => {
  assert.deepEqual(['queued', 'running', 'retry_wait', 'paused', 'failed', 'cancelled', 'completed', undefined]
    .map(status => trackingJobActive({ status })), [true, true, true, false, false, false, false, false]);
  assert.equal(trackingJobActive(null), false);
});

test('opening the screen with nothing running and nothing recent refreshes nothing', () => {
  assert.deepEqual(run([[0, []]]), [false]);
  assert.deepEqual(run([[0, [job('a', 'completed', 40, '2026-12-01T00:00:00Z')]]]), [false]);
  assert.deepEqual(run([[0, [job('a', 'queued', 0)]]]), [false]);
});

test('opening the screen mid-import, or just after one finished, refreshes once', () => {
  assert.deepEqual(run([[0, [job('a', 'running', 40)]]]), [true]);
  assert.deepEqual(run([[0, [job('a', 'completed', 40, '2026-12-14T09:55:00Z')]]]), [true]);
});

test('a running import refreshes at most once a minute, not on every tick', () => {
  const polls = [];
  for (let i = 0; i <= 12; i += 1) polls.push([i * 15_000, [job('a', 'running', i * 10)]]);
  const refreshes = run(polls);
  // The first rows show on the tick that sees them (15s), then once a minute.
  assert.deepEqual(refreshes.flatMap((refresh, i) => (refresh ? [i * 15] : [])), [15, 75, 135]);
  assert.equal(TRACKING_DATA_REFRESH_MS, 60_000);
});

test('a job that stops always refreshes once, even inside the minute', () => {
  assert.deepEqual(run([
    [0, [job('a', 'running', 0)]],
    [15_000, [job('a', 'running', 10)]],
    [30_000, [job('a', 'running', 20)]],
    [45_000, [job('a', 'completed', 25)]],
    [60_000, [job('a', 'completed', 25)]],
  ]), [false, true, false, true, false]);
});

test('paused, failed and cancelled count as stopping', () => {
  for (const status of ['paused', 'failed', 'cancelled']) {
    assert.deepEqual(run([[0, [job('a', 'running', 0)]], [15_000, [job('a', status, 0)]]]), [false, true], status);
  }
});

test('progress held back by the minute is not lost when the count stops moving', () => {
  assert.deepEqual(run([
    [0, [job('a', 'running', 5)]],       // first read, mid-import: refresh
    [15_000, [job('a', 'running', 9)]],  // moved, but inside the minute: held
    [30_000, [job('a', 'retry_wait', 9)]],
    [45_000, [job('a', 'retry_wait', 9)]],
    [60_000, [job('a', 'retry_wait', 9)]], // the held progress is shown now
    [75_000, [job('a', 'retry_wait', 9)]],
  ]), [true, false, false, false, true, false]);
});

test('a job first seen with rows already imported counts as progress', () => {
  assert.deepEqual(run([
    [0, []],
    [90_000, [job('b', 'running', 12)]],
  ]), [false, true]);
});

test('visibility comes from the injected seam when the app provides one', () => {
  let visible = true;
  const listeners = new Set();
  configure({ appVisibility: {
    isVisible: () => visible,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  } });
  try {
    let heard = 0;
    const stop = onAppVisibilityChange(() => { heard += 1; });
    assert.equal(isAppVisible(), true);
    visible = false;
    listeners.forEach(listener => listener());
    assert.equal(isAppVisible(), false);
    assert.equal(heard, 1);
    stop();
    assert.equal(listeners.size, 0);
  } finally {
    configure({ appVisibility: undefined });
  }
});

test('with no seam and no document (React Native, Node) the app counts as visible', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(isAppVisible(), true);
  assert.equal(typeof onAppVisibilityChange(() => {}), 'function');
});

test('on the web the document decides, and its listener is removed again', () => {
  const calls = [];
  globalThis.document = {
    visibilityState: 'hidden',
    addEventListener: (name) => calls.push(`add:${name}`),
    removeEventListener: (name) => calls.push(`remove:${name}`),
  };
  try {
    assert.equal(isAppVisible(), false);
    globalThis.document.visibilityState = 'visible';
    assert.equal(isAppVisible(), true);
    onAppVisibilityChange(() => {})();
    assert.deepEqual(calls, ['add:visibilitychange', 'remove:visibilitychange']);
  } finally {
    delete globalThis.document;
  }
});

test('going hidden is heard but is not "visible": callers that check do nothing', () => {
  let visible = true;
  const listeners = new Set();
  configure({ appVisibility: {
    isVisible: () => visible,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  } });
  try {
    let acted = 0;
    const stop = onAppVisibilityChange(() => { if (isAppVisible()) acted += 1; });
    visible = false;
    listeners.forEach(listener => listener());
    assert.equal(acted, 0);
    visible = true;
    listeners.forEach(listener => listener());
    assert.equal(acted, 1);
    stop();
  } finally {
    configure({ appVisibility: undefined });
  }
});
