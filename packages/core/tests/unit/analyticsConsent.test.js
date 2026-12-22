import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyticsChoiceCookie,
  analyticsDecision,
  isConsentTimeZone,
  readAnalyticsChoice,
} from '../../analyticsConsent.js';

test('EU, EEA, UK and Swiss time zones are asked first', () => {
  for (const zone of [
    'Europe/Berlin', 'Europe/Paris', 'Europe/Dublin', 'Europe/London', 'Europe/Zurich',
    'Europe/Oslo', 'Europe/Vaduz', 'Atlantic/Reykjavik', 'Asia/Nicosia', 'Atlantic/Canary',
    'Atlantic/Madeira', 'Africa/Ceuta', 'Indian/Reunion', 'America/Martinique', 'Arctic/Longyearbyen',
  ]) {
    assert.equal(isConsentTimeZone(zone), true, zone);
  }
});

test('zones outside Europe are not asked', () => {
  for (const zone of [
    'America/New_York', 'America/Los_Angeles', 'America/Toronto', 'Australia/Sydney',
    'Asia/Tokyo', 'Asia/Kolkata', 'Africa/Johannesburg', 'America/Sao_Paulo', 'Pacific/Auckland',
    // Shares a prefix with a consent zone but is not one.
    'Atlantic/Bermuda', 'Asia/Dubai', 'Indian/Maldives',
  ]) {
    assert.equal(isConsentTimeZone(zone), false, zone);
  }
});

test('a zone that says nothing about a place is asked', () => {
  for (const zone of [undefined, null, '', 42, 'UTC', 'Etc/UTC', 'GMT', 'Etc/GMT+5']) {
    assert.equal(isConsentTimeZone(zone), true, String(zone));
  }
});

test('zone names match whatever their casing', () => {
  assert.equal(isConsentTimeZone('europe/berlin'), true);
  assert.equal(isConsentTimeZone('ATLANTIC/CANARY'), true);
});

test('the saved answer is read from the cookie string', () => {
  assert.equal(readAnalyticsChoice(''), null);
  assert.equal(readAnalyticsChoice(undefined), null);
  assert.equal(readAnalyticsChoice('theme=dark; other=1'), null);
  assert.equal(readAnalyticsChoice('plot_dnt=1'), 'declined');
  assert.equal(readAnalyticsChoice('a=b; plot_dnt=1; c=d'), 'declined');
  assert.equal(readAnalyticsChoice('a=b; plot_dnt=0'), 'allowed');
  // Another cookie that merely ends in the same name is not the answer.
  assert.equal(readAnalyticsChoice('not_plot_dnt=1'), null);
  assert.equal(readAnalyticsChoice('plot_dnt=10'), null);
});

test('the cookie is shared on theplot.tv and stays on the host elsewhere', () => {
  assert.equal(
    analyticsChoiceCookie('declined', 'theplot.tv'),
    'plot_dnt=1; domain=.theplot.tv; path=/; max-age=31536000',
  );
  assert.equal(
    analyticsChoiceCookie('allowed', 'app.theplot.tv'),
    'plot_dnt=0; domain=.theplot.tv; path=/; max-age=31536000',
  );
  assert.equal(analyticsChoiceCookie('allowed', 'localhost'), 'plot_dnt=0; path=/; max-age=31536000');
  assert.equal(analyticsChoiceCookie('declined', 'eviltheplot.tv'), 'plot_dnt=1; path=/; max-age=31536000');
});

test('nothing runs in a consent region until the answer is yes', () => {
  assert.deepEqual(analyticsDecision({ choice: null, timeZone: 'Europe/Berlin' }), { enabled: false, needsPrompt: true });
  assert.deepEqual(analyticsDecision({ choice: 'allowed', timeZone: 'Europe/Berlin' }), { enabled: true, needsPrompt: false });
  assert.deepEqual(analyticsDecision({ choice: 'declined', timeZone: 'Europe/Berlin' }), { enabled: false, needsPrompt: false });
  assert.deepEqual(analyticsDecision({ choice: null, timeZone: null }), { enabled: false, needsPrompt: true });
});

test('everyone else is on unless they said no', () => {
  assert.deepEqual(analyticsDecision({ choice: null, timeZone: 'America/Chicago' }), { enabled: true, needsPrompt: false });
  assert.deepEqual(analyticsDecision({ choice: 'declined', timeZone: 'America/Chicago' }), { enabled: false, needsPrompt: false });
  assert.deepEqual(analyticsDecision({ choice: 'allowed', timeZone: 'America/Chicago' }), { enabled: true, needsPrompt: false });
});

test('Global Privacy Control is a no nobody is asked about, unless they answered', () => {
  for (const timeZone of ['Europe/Berlin', 'America/Chicago', null]) {
    assert.deepEqual(analyticsDecision({ choice: null, timeZone, globalPrivacyControl: true }), { enabled: false, needsPrompt: false });
    assert.deepEqual(analyticsDecision({ choice: 'allowed', timeZone, globalPrivacyControl: true }), { enabled: true, needsPrompt: false });
    assert.deepEqual(analyticsDecision({ choice: 'declined', timeZone, globalPrivacyControl: true }), { enabled: false, needsPrompt: false });
  }
  assert.deepEqual(analyticsDecision({ choice: null, timeZone: 'America/Chicago', globalPrivacyControl: false }), { enabled: true, needsPrompt: false });
});
