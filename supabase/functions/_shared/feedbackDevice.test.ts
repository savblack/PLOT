import { sentFromLine } from './feedbackDevice.js';

function equal(actual: unknown, expected: unknown, what: string) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

Deno.test('the website on a desktop: device, browser, system and path', () => {
  equal(
    sentFromLine({ platform: 'web', device_class: 'desktop', os: 'macOS', browser: 'Chrome', screen: '/search' }),
    'Website on desktop, Chrome on macOS, /search',
    'desktop',
  );
  equal(
    sentFromLine({ platform: 'web', device_class: 'phone', os: 'iOS', browser: 'Safari', screen: '/settings' }),
    'Website on phone, Safari on iOS, /settings',
    'the website on a phone is not the iPhone app',
  );
});

Deno.test('the iPhone app: version, system and screen', () => {
  equal(
    sentFromLine({ platform: 'ios', device_class: 'phone', os: 'iOS 18.2', app_version: '1.10.0', screen: '/settings' }),
    'iPhone app 1.10.0, iOS 18.2, Settings screen',
    'phone',
  );
  equal(
    sentFromLine({ platform: 'ios', device_class: 'tablet', os: 'iPadOS 18.2', app_version: '1.10.0', screen: '/title/tv/12' }),
    'iPhone app 1.10.0 on an iPad, iPadOS 18.2, /title/tv/12',
    'tablet, and a deeper path stays a path',
  );
});

Deno.test('missing pieces are left out, not invented', () => {
  equal(sentFromLine({ platform: 'web' }), 'Website', 'platform only');
  equal(sentFromLine({ platform: 'web', device_class: 'desktop', browser: 'Firefox' }), 'Website on desktop, Firefox', 'no system');
  equal(sentFromLine({ platform: 'ios' }), 'iPhone app', 'no version');
});

Deno.test('a row with no device columns gives nothing', () => {
  equal(sentFromLine({ id: 'f-1', message: 'hello' }), null, 'old row');
  equal(sentFromLine(null), null, 'no row');
  equal(sentFromLine({ platform: 'android', os: 'Android' }), null, 'an unknown platform is not described');
});

Deno.test('a crafted value cannot add a line or run long', () => {
  const line = sentFromLine({ platform: 'web', device_class: 'desktop', os: 'mac\nOS', browser: 'x'.repeat(500), screen: '/a\r\nBcc: x@example.com' }) ?? '';
  equal(/[\r\n]/.test(line), false, 'one line');
  equal(line.length < 320, true, 'capped');
});
