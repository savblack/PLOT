import test from 'node:test';
import assert from 'node:assert/strict';
import { configure } from '../../config.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';
import { clientContextFields, parseUserAgent, screenField } from '../../clientContext.js';
import { FEEDBACK_MAX, feedbackRow, submitFeedback } from '../../feedback.js';
import { reportRow } from '../../useReport.js';

// Real User-Agent strings, one per case the owner asked to tell apart.
const UA = {
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  winFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.7 Mobile/15E148 Safari/604.1',
  androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

test('a User-Agent is reduced to desktop / phone / tablet and two family names', () => {
  assert.deepEqual(parseUserAgent(UA.macChrome), { deviceClass: 'desktop', os: 'macOS', browser: 'Chrome' });
  assert.deepEqual(parseUserAgent(UA.macSafari), { deviceClass: 'desktop', os: 'macOS', browser: 'Safari' });
  assert.deepEqual(parseUserAgent(UA.winEdge), { deviceClass: 'desktop', os: 'Windows', browser: 'Edge' });
  assert.deepEqual(parseUserAgent(UA.winFirefox), { deviceClass: 'desktop', os: 'Windows', browser: 'Firefox' });
  assert.deepEqual(parseUserAgent(UA.linuxFirefox), { deviceClass: 'desktop', os: 'Linux', browser: 'Firefox' });
  assert.deepEqual(parseUserAgent(UA.iphoneSafari), { deviceClass: 'phone', os: 'iOS', browser: 'Safari' });
  assert.deepEqual(parseUserAgent(UA.iphoneChrome), { deviceClass: 'phone', os: 'iOS', browser: 'Chrome' });
  assert.deepEqual(parseUserAgent(UA.ipad), { deviceClass: 'tablet', os: 'iPadOS', browser: 'Safari' });
  assert.deepEqual(parseUserAgent(UA.androidPhone), { deviceClass: 'phone', os: 'Android', browser: 'Chrome' });
  assert.deepEqual(parseUserAgent(UA.androidTablet), { deviceClass: 'tablet', os: 'Android', browser: 'Chrome' });
});

test('an iPad asking for the desktop site is still a tablet', () => {
  assert.deepEqual(parseUserAgent(UA.macSafari, { maxTouchPoints: 5 }), { deviceClass: 'tablet', os: 'iPadOS', browser: 'Safari' });
});

test('an unreadable User-Agent gives no names rather than a guess', () => {
  assert.deepEqual(parseUserAgent(''), { deviceClass: 'desktop', os: null, browser: null });
  assert.deepEqual(parseUserAgent(undefined), { deviceClass: 'desktop', os: null, browser: null });
});

test('nothing more precise than the family is kept: no version, no model', () => {
  for (const ua of Object.values(UA)) {
    const { os, browser } = parseUserAgent(ua);
    assert.doesNotMatch(`${os} ${browser}`, /\d|Pixel|SM-|Intel/);
  }
});

test('the screen is the path only: a search typed into the address is dropped', () => {
  assert.equal(screenField('/search?q=something+private#top'), '/search');
  assert.equal(screenField('/settings'), '/settings');
  assert.equal(screenField(''), null);
  assert.equal(screenField(null), null);
  assert.equal(screenField(`/${'a'.repeat(500)}`).length, 200);
});

test('device fields are null until an app says what it is, and are checked when it does', () => {
  configure({ clientInfo: undefined });
  assert.deepEqual(clientContextFields(), { platform: null, device_class: null, os: null, browser: null, app_version: null });

  configure({ clientInfo: () => ({ platform: 'ios', deviceClass: 'phone', os: 'iOS 18.2', appVersion: '1.10.0' }) });
  assert.deepEqual(clientContextFields(), { platform: 'ios', device_class: 'phone', os: 'iOS 18.2', browser: null, app_version: '1.10.0' });

  // A value the database's check constraint would refuse is sent as null, so
  // the feedback is saved rather than lost.
  configure({ clientInfo: () => ({ platform: 'android', deviceClass: 'watch', os: 'x'.repeat(100), browser: 'a\nb' }) });
  const fields = clientContextFields();
  assert.equal(fields.platform, null);
  assert.equal(fields.device_class, null);
  assert.equal(fields.os.length, 40);
  assert.equal(fields.browser, 'a b');

  configure({ clientInfo: () => { throw new Error('no navigator'); } });
  assert.equal(clientContextFields().platform, null);
});

test('submitFeedback saves what was typed with the device fields and nothing the server owns', async () => {
  const db = createInMemorySupabase({ tables: { feedback: [] } });
  configure({
    supabaseClient: db,
    clientInfo: () => ({ platform: 'web', ...parseUserAgent(UA.macChrome) }),
  });
  const { error } = await submitFeedback({
    userId: 'u-1', userEmail: 'fan@example.com', type: 'bug',
    message: `  ${'x'.repeat(FEEDBACK_MAX + 50)}  `, attachments: [], screen: '/search?q=secret',
  });
  assert.equal(error, null);
  const { data } = await db.from('feedback').select('*');
  assert.equal(data.length, 1);
  const { id: _id, ...saved } = data[0];
  assert.deepEqual(saved, {
    user_id: 'u-1', user_email: 'fan@example.com', type: 'bug',
    message: 'x'.repeat(FEEDBACK_MAX), attachments: null,
    platform: 'web', device_class: 'desktop', os: 'macOS', browser: 'Chrome', app_version: null,
    screen: '/search',
  });
});

test('a report carries the same device fields', () => {
  configure({ clientInfo: () => ({ platform: 'ios', deviceClass: 'tablet', os: 'iPadOS 18.2', appVersion: '1.10.0' }) });
  assert.deepEqual(
    reportRow({ reported_id: 'b', reporter_id: 'a', surface: 'profile', reason: 'spam', detail: null }),
    { reported_id: 'b', reporter_id: 'a', surface: 'profile', reason: 'spam', detail: null,
      platform: 'ios', device_class: 'tablet', os: 'iPadOS 18.2', browser: null, app_version: '1.10.0' },
  );
  assert.equal('screen' in feedbackRow({ userId: 'a', userEmail: null, type: 'bug', message: 'x' }), true);
});
