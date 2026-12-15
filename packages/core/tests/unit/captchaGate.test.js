import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CAPTCHA_INTERACTIVE_WAIT_MS,
  CAPTCHA_NO_FALLBACK_WAIT_MS,
  CAPTCHA_SCRIPT_LOAD_RETRIES,
  CAPTCHA_SCRIPT_LOAD_TIMEOUT_MS,
  CAPTCHA_SUBMIT_ATTEMPTS,
  CAPTCHA_TOKEN_WAIT_MS,
  captchaHasFallback,
  captchaSiteKeyForHost,
  captchaSubmitEnabled,
  isPreviewHostname,
  captchaRetryAfterWait,
  captchaSubmitPlan,
  captchaWaitOver,
  shouldResetCaptcha,
} from '../../captchaGate.js';

test('captcha is a no-op when no site key is configured', () => {
  assert.equal(captchaSubmitPlan({ siteKey: '', token: null, mode: 'signup' }), 'ready');
  assert.equal(captchaSubmitPlan({ token: null, mode: 'login' }), 'ready');
});

test('a token always takes the normal auth path', () => {
  assert.equal(
    captchaSubmitPlan({ siteKey: 'site', token: 'tok', mode: 'signup', blocked: true }),
    'ready',
  );
  assert.equal(captchaSubmitPlan({ siteKey: 'site', token: 'tok', mode: 'login' }), 'ready');
});

test('signup waits once, then bypasses if the token never arrives', () => {
  assert.equal(captchaSubmitPlan({ siteKey: 'site', token: null, mode: 'signup' }), 'wait');
  assert.equal(
    captchaSubmitPlan({ siteKey: 'site', token: null, mode: 'signup', waited: true }),
    'bypass',
  );
});

test('a widget failure skips the wait and bypasses signup immediately', () => {
  assert.equal(
    captchaSubmitPlan({ siteKey: 'site', token: null, mode: 'signup', blocked: true }),
    'bypass',
  );
});

test('login, reset, and magic link wait, then stop instead of posting an empty token', () => {
  for (const mode of ['login', 'forgot', 'magic']) {
    assert.equal(captchaSubmitPlan({ siteKey: 'site', token: null, mode }), 'wait');
    assert.equal(
      captchaSubmitPlan({ siteKey: 'site', token: null, mode, waited: true }),
      'unavailable',
    );
    assert.equal(
      captchaSubmitPlan({ siteKey: 'site', token: null, mode, blocked: true, waited: true }),
      'unavailable',
    );
  }
});

test('the wait is a few seconds, long enough for a healthy widget to win', () => {
  assert.ok(CAPTCHA_TOKEN_WAIT_MS >= 4000);
  assert.ok(CAPTCHA_TOKEN_WAIT_MS <= 10000);
});

test('a submit gets one retry before it gives up on the widget', () => {
  assert.equal(CAPTCHA_SUBMIT_ATTEMPTS, 2);
});

test('a timeout does not reset an interactive challenge; a widget error does', () => {
  assert.equal(shouldResetCaptcha({ attempt: 1, widgetErrored: false }), true);
  assert.equal(shouldResetCaptcha({ attempt: 2, widgetErrored: false }), false);
  // A widget that runs on load already has a challenge in flight.
  assert.equal(shouldResetCaptcha({ attempt: 1, widgetErrored: false, runsOnLoad: true }), false);
  assert.equal(shouldResetCaptcha({ attempt: 1, widgetErrored: true, runsOnLoad: true }), true);
  assert.equal(shouldResetCaptcha({ attempt: 2, widgetErrored: true, runsOnLoad: true }), true);
  assert.equal(shouldResetCaptcha({ attempt: 2, widgetErrored: true }), true);
});

test('signup and magic link stop waiting after CAPTCHA_TOKEN_WAIT_MS, then fall back', () => {
  for (const mode of ['signup', 'magic']) {
    assert.equal(captchaHasFallback(mode), true);
    assert.equal(captchaWaitOver({ token: null, mode, elapsedMs: CAPTCHA_TOKEN_WAIT_MS - 1 }), false);
    assert.equal(captchaWaitOver({ token: null, mode, elapsedMs: CAPTCHA_TOKEN_WAIT_MS }), true);
  }
});

test('a token or a widget error ends the wait at once', () => {
  for (const mode of ['signup', 'login', 'forgot', 'magic']) {
    assert.equal(captchaWaitOver({ token: 'tok', mode, elapsedMs: 0 }), true);
    assert.equal(captchaWaitOver({ token: null, errored: true, mode, elapsedMs: 0 }), true);
    assert.equal(captchaWaitOver({ token: 'tok', interactive: true, mode, elapsedMs: 0 }), true);
  }
});

// 2026-11-07, iPhone 17 Pro simulator, Staging: Cloudflare decided it wanted
// its checkbox 12 seconds after Sign in on one run and 23 seconds on another.
// Sign-in gave up at 16 seconds with "The security check did not finish",
// and sign-in has no fallback, so the person could not get in at all.
test('sign-in and password reset keep waiting while the invisible check runs', () => {
  for (const mode of ['login', 'forgot']) {
    assert.equal(captchaHasFallback(mode), false);
    assert.equal(captchaWaitOver({ token: null, mode, elapsedMs: 23000 }), false);
    assert.equal(captchaWaitOver({ token: null, mode, elapsedMs: CAPTCHA_NO_FALLBACK_WAIT_MS - 1 }), false);
    assert.equal(captchaWaitOver({ token: null, mode, elapsedMs: CAPTCHA_NO_FALLBACK_WAIT_MS }), true);
  }
});

test('the checkbox keeps the wait open long enough for someone to tap it', () => {
  assert.ok(CAPTCHA_INTERACTIVE_WAIT_MS >= 60000);
  for (const mode of ['signup', 'login', 'forgot', 'magic']) {
    assert.equal(captchaWaitOver({ token: null, interactive: true, mode, elapsedMs: 30000 }), false);
    assert.equal(
      captchaWaitOver({ token: null, interactive: true, mode, elapsedMs: CAPTCHA_INTERACTIVE_WAIT_MS }),
      true,
    );
  }
});

test('a second attempt runs after an error, never on an untapped checkbox', () => {
  for (const mode of ['signup', 'login', 'forgot', 'magic']) {
    assert.equal(captchaRetryAfterWait({ mode, errored: true }), true);
    assert.equal(captchaRetryAfterWait({ mode, interactive: true }), false);
  }
  assert.equal(captchaRetryAfterWait({ mode: 'signup' }), true);
  assert.equal(captchaRetryAfterWait({ mode: 'magic' }), true);
  assert.equal(captchaRetryAfterWait({ mode: 'login' }), false);
  assert.equal(captchaRetryAfterWait({ mode: 'forgot' }), false);
});

test('preview hostnames are local dev and per-branch Pages previews only', () => {
  assert.equal(isPreviewHostname('localhost'), true);
  assert.equal(isPreviewHostname('127.0.0.1'), true);
  assert.equal(isPreviewHostname('agent-2026-11-09-onboarding.plot-5wr.pages.dev'), true);
  assert.equal(isPreviewHostname('914f179d.plot-5wr.pages.dev'), true);
  assert.equal(isPreviewHostname('app.theplot.tv'), false);
  assert.equal(isPreviewHostname('theplot.tv'), false);
  assert.equal(isPreviewHostname('plot-5wr.pages.dev.evil.com'), false);
  assert.equal(isPreviewHostname(''), false);
  assert.equal(isPreviewHostname(undefined), false);
});

test('Turnstile stays on in production and turns off on preview hosts', () => {
  assert.equal(captchaSiteKeyForHost({ siteKey: '0xREAL', hostname: 'app.theplot.tv' }), '0xREAL');
  assert.equal(captchaSiteKeyForHost({ siteKey: '0xREAL', hostname: 'localhost' }), undefined);
  assert.equal(captchaSiteKeyForHost({ siteKey: '0xREAL', hostname: 'x.plot-5wr.pages.dev' }), undefined);
  // Testing Turnstile itself on localhost.
  assert.equal(captchaSiteKeyForHost({ siteKey: '3x00000000000000000000FF', hostname: 'localhost', forceOnPreview: true }), '3x00000000000000000000FF');
  // forceOnPreview never matters in production, and no key is still no key.
  assert.equal(captchaSiteKeyForHost({ siteKey: '0xREAL', hostname: 'app.theplot.tv', forceOnPreview: false }), '0xREAL');
  assert.equal(captchaSiteKeyForHost({ siteKey: '', hostname: 'app.theplot.tv' }), undefined);
});

test('submit waits for the token, then gives up waiting rather than staying grey', () => {
  const base = { siteKey: '0xREAL', mode: 'login' };
  assert.equal(captchaSubmitEnabled({ ...base, siteKey: undefined, token: null, elapsedMs: 0 }), true);
  assert.equal(captchaSubmitEnabled({ ...base, token: null, elapsedMs: 0 }), false);
  assert.equal(captchaSubmitEnabled({ ...base, token: 'tok', elapsedMs: 0 }), true);
  // A widget error hands over to the submit path's retry and error message.
  assert.equal(captchaSubmitEnabled({ ...base, token: null, errored: true, elapsedMs: 0 }), true);
  // Sign-in waits the long no-fallback limit, signup the short one.
  assert.equal(captchaSubmitEnabled({ ...base, token: null, elapsedMs: CAPTCHA_NO_FALLBACK_WAIT_MS - 1 }), false);
  assert.equal(captchaSubmitEnabled({ ...base, token: null, elapsedMs: CAPTCHA_NO_FALLBACK_WAIT_MS }), true);
  assert.equal(captchaSubmitEnabled({ ...base, mode: 'signup', token: null, elapsedMs: CAPTCHA_TOKEN_WAIT_MS }), true);
  // An on-screen checkbox keeps the button off while the person taps it.
  assert.equal(captchaSubmitEnabled({ ...base, token: null, interactive: true, elapsedMs: CAPTCHA_NO_FALLBACK_WAIT_MS }), false);
  assert.equal(captchaSubmitEnabled({ ...base, token: null, interactive: true, elapsedMs: CAPTCHA_INTERACTIVE_WAIT_MS }), true);
});

test('the submit button stays on until the check has started', () => {
  // The check waits for the first interaction, and pressing the button is one.
  // A grey button there could never be pressed to start it.
  const base = { siteKey: 'site-key', token: null, mode: 'signup', elapsedMs: 0 };
  assert.equal(captchaSubmitEnabled({ ...base, started: false }), true);
  assert.equal(captchaSubmitEnabled({ ...base, started: true }), false);
  assert.equal(captchaSubmitEnabled(base), false, 'started defaults to true for older callers');
});

test('script load timeout is long enough for a slow CDN and short enough to not hang', () => {
  assert.ok(CAPTCHA_SCRIPT_LOAD_TIMEOUT_MS >= 10000);
  assert.ok(CAPTCHA_SCRIPT_LOAD_TIMEOUT_MS <= 30000);
});

test('script load gets at least one retry', () => {
  assert.ok(CAPTCHA_SCRIPT_LOAD_RETRIES >= 1);
  assert.ok(CAPTCHA_SCRIPT_LOAD_RETRIES <= 5);
});

test('a script load failure that marks blocked+waited goes straight to bypass for signup', () => {
  // This is the path resolveCaptchaPlan takes when captchaScriptFailedRef is true.
  assert.equal(
    captchaSubmitPlan({ siteKey: 'site', token: null, mode: 'signup', blocked: true, waited: true }),
    'bypass',
  );
});

test('a script load failure that marks blocked+waited goes to unavailable for login', () => {
  for (const mode of ['login', 'forgot']) {
    assert.equal(
      captchaSubmitPlan({ siteKey: 'site', token: null, mode, blocked: true, waited: true }),
      'unavailable',
    );
  }
});
