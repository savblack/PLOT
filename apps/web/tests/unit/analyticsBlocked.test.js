import assert from 'node:assert/strict';
import test from 'node:test';
import { _setAnalyticsBlocked, _setPostHogClient, track } from '../../src/lib/analytics.js';

// A no can arrive after analytics has started: the switch in Settings, the
// privacy page, or another tab. The running client has to stop, not only the
// calls that had not been sent yet.
test('a no given after analytics started stops the running client, and a yes starts it again', () => {
  const calls = [];
  let optedOut = false;
  const client = {
    capture: (event) => calls.push(['capture', event]),
    opt_out_capturing: () => { optedOut = true; calls.push(['opt_out']); },
    opt_in_capturing: () => { optedOut = false; calls.push(['opt_in']); },
    has_opted_out_capturing: () => optedOut,
    stopSessionRecording: () => calls.push(['stop_recording']),
  };
  _setAnalyticsBlocked(false);
  _setPostHogClient(client);
  track('before_no');
  assert.deepEqual(calls, [['capture', 'before_no']]);

  _setAnalyticsBlocked(true);
  assert.deepEqual(calls.slice(1), [['opt_out'], ['stop_recording']]);
  track('after_no');
  assert.equal(calls.some(call => call[1] === 'after_no'), false, 'nothing is sent through the client after a no');

  _setAnalyticsBlocked(false);
  assert.deepEqual(calls.at(-1), ['opt_in']);
  track('after_yes');
  assert.deepEqual(calls.at(-1), ['capture', 'after_yes']);
  // What was done during the no is not sent after the yes.
  assert.equal(calls.some(call => call[1] === 'after_no'), false);
});

test('a client that finishes loading after a no is opted out at once', () => {
  const calls = [];
  _setAnalyticsBlocked(true);
  _setPostHogClient({ capture: () => calls.push('capture'), opt_out_capturing: () => calls.push('opt_out') });
  track('anything');
  assert.deepEqual(calls, ['opt_out']);
  _setAnalyticsBlocked(false);
});
