import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyticsDecision, isConsentTimeZone } from '@plot/core/analyticsConsent.js';
import { ANALYTICS_CONSENT } from '@plot/core/copy/analyticsConsent.js';

/* Who is asked before analytics runs is decided in two places that cannot
 * share code: @plot/core/analyticsConsent.js (the web app and the iPhone app)
 * and apps/website/js/analytics-gate.js (a plain script for the marketing
 * site and the server-rendered pages). The public list page on
 * app.theplot.tv loads copies of the website files from /boot/, because the
 * app's CSP admits no script from another origin.
 *
 * If any of these drift, someone in Europe is counted without being asked on
 * one surface and not another, and nothing else would notice. So: run the
 * shipped gate, not a transcription of it, and hold it to core.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (path) => readFileSync(join(REPO_ROOT, path), 'utf8');
const GATE = read('apps/website/js/analytics-gate.js');

/** Run the gate as a browser would, in a page with this zone, host and cookie. */
function runGate({ timeZone = 'America/New_York', hostname = 'theplot.tv', cookie = '', search = '', gpc = undefined } = {}) {
  const jar = new Map(cookie ? cookie.split('; ').map((pair) => pair.split('=')) : []);
  const written = [];
  const appended = [];
  const document = {
    currentScript: { src: `https://${hostname}/js/analytics-gate.js` },
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(value) {
      written.push(value);
      const [pair, ...attrs] = value.split('; ');
      const [name, val] = pair.split('=');
      if (attrs.includes('max-age=0')) jar.delete(name); else jar.set(name, val);
    },
    createElement: () => ({}),
    head: { appendChild: (node) => appended.push(node) },
    dispatchEvent: () => true,
  };
  const window = { document };
  const sandbox = {
    window,
    document,
    location: { hostname, search },
    navigator: { globalPrivacyControl: gpc },
    localStorage: { length: 0, key: () => null, removeItem: () => {} },
    URLSearchParams,
    CustomEvent: class { constructor(type) { this.type = type; } },
    Intl: {
      DateTimeFormat: () => ({
        resolvedOptions: () => {
          if (timeZone instanceof Error) throw timeZone;
          return { timeZone };
        },
      }),
    },
  };
  vm.runInNewContext(GATE, sandbox);
  return { window, written, appended };
}

test('the gate asks exactly the time zones core asks', () => {
  const zones = [
    ...Intl.supportedValuesOf('timeZone'),
    'UTC', 'Etc/UTC', 'GMT', 'Etc/GMT+5', 'GB', 'Eire', 'CET', 'Atlantic/Jan_Mayen', 'europe/berlin', '', null,
  ];
  assert.ok(zones.length > 400, 'the runtime lists its time zones');
  for (const timeZone of zones) {
    const { window } = runGate({ timeZone });
    assert.equal(window.PLOT_CONSENT_PENDING, isConsentTimeZone(timeZone), `zone ${timeZone}`);
    assert.equal(
      !window.PLOT_ANALYTICS_OFF,
      analyticsDecision({ choice: null, timeZone }).enabled,
      `analytics for zone ${timeZone}`,
    );
  }
});

test('a time zone that cannot be read is asked', () => {
  const { window } = runGate({ timeZone: new Error('no Intl') });
  assert.equal(window.PLOT_CONSENT_PENDING, true);
  assert.equal(window.PLOT_ANALYTICS_OFF, true);
});

test('a saved answer wins over the region, both ways, as it does in core', () => {
  for (const timeZone of ['Europe/Berlin', 'America/New_York']) {
    for (const [cookie, choice] of [['plot_dnt=1', 'declined'], ['plot_dnt=0', 'allowed']]) {
      const { window } = runGate({ timeZone, cookie });
      const expected = analyticsDecision({ choice, timeZone });
      assert.equal(!window.PLOT_ANALYTICS_OFF, expected.enabled, `${timeZone} ${cookie}`);
      assert.equal(window.PLOT_CONSENT_PENDING, expected.needsPrompt, `${timeZone} ${cookie}`);
      assert.equal(window.PLOT_DNT, choice === 'declined');
    }
  }
});

test('in a consent region nothing starts, and no cookie is written, before Accept', () => {
  const { window, written, appended } = runGate({ timeZone: 'Europe/Paris' });
  let started = 0;
  window.plotAnalytics(() => { started += 1; });
  assert.equal(started, 0);
  assert.deepEqual(written, []);
  // The only thing loaded is the question itself.
  assert.deepEqual(appended.map((node) => node.src), ['https://theplot.tv/js/analytics-consent.js']);

  window.plotAnalyticsChoice.allow();
  assert.equal(started, 1);
  assert.deepEqual(written, ['plot_dnt=0; domain=.theplot.tv; path=/; max-age=31536000']);
  assert.equal(window.plotAnalyticsChoice.state(), 'on');
});

test('Decline starts nothing, then or later', () => {
  const { window, written } = runGate({ timeZone: 'Europe/London' });
  let started = 0;
  window.plotAnalytics(() => { started += 1; });
  window.plotAnalyticsChoice.deny();
  window.plotAnalytics(() => { started += 1; });
  assert.equal(started, 0);
  assert.deepEqual(written, ['plot_dnt=1; domain=.theplot.tv; path=/; max-age=31536000']);
  assert.equal(window.PLOT_DNT, true);
  assert.equal(window.plotAnalyticsChoice.state(), 'off');
});

test('outside the consent regions analytics starts at once and nobody is asked', () => {
  const { window, written, appended } = runGate({ timeZone: 'America/Chicago' });
  let started = 0;
  window.plotAnalytics(() => { started += 1; });
  assert.equal(started, 1);
  assert.deepEqual(written, []);
  assert.deepEqual(appended, []);
});

test('Global Privacy Control is a no without a question, and a saved answer still wins, as in core', () => {
  for (const timeZone of ['Europe/Berlin', 'America/Chicago']) {
    for (const [cookie, choice] of [['', null], ['plot_dnt=1', 'declined'], ['plot_dnt=0', 'allowed']]) {
      const { window, appended, written } = runGate({ timeZone, cookie, gpc: true });
      const expected = analyticsDecision({ choice, timeZone, globalPrivacyControl: true });
      let started = 0;
      window.plotAnalytics(() => { started += 1; });
      assert.equal(started, expected.enabled ? 1 : 0, `${timeZone} ${cookie}`);
      assert.equal(window.PLOT_CONSENT_PENDING, expected.needsPrompt, `${timeZone} ${cookie}`);
      assert.equal(window.plotAnalyticsChoice.state(), expected.enabled ? 'on' : 'off', `${timeZone} ${cookie}`);
      if (choice === null) {
        // Nobody is asked, and the signal alone writes no cookie.
        assert.deepEqual(appended, []);
        assert.deepEqual(written, []);
        assert.equal(expected.enabled, false);
      }
    }
  }
  // Turning analytics on from the privacy page is an explicit yes.
  const { window } = runGate({ timeZone: 'America/Chicago', gpc: true });
  let started = 0;
  window.plotAnalytics(() => { started += 1; });
  window.plotAnalyticsChoice.allow();
  assert.equal(started, 1);
  // A browser that does not send the signal is unchanged.
  assert.equal(runGate({ timeZone: 'America/Chicago', gpc: false }).window.PLOT_ANALYTICS_OFF, false);
});

test('the ?dnt=1 link still turns analytics off', () => {
  const { window, written } = runGate({ timeZone: 'America/Chicago', search: '?dnt=1' });
  let started = 0;
  window.plotAnalytics(() => { started += 1; });
  assert.equal(started, 0);
  assert.equal(written[0], 'plot_dnt=1; domain=.theplot.tv; path=/; max-age=31536000');
});

test('saying no removes the PostHog and Google Analytics identifiers, not the answer', () => {
  const { window, written } = runGate({
    timeZone: 'America/Chicago',
    cookie: '_ga=GA1.1.1; _ga_PYLHY9JMK1=GS1; ph_phc_x_posthog=abc; theme=dark',
  });
  window.plotAnalyticsChoice.deny();
  const cleared = written.filter((value) => value.includes('max-age=0')).map((value) => value.split('=')[0]);
  assert.deepEqual([...new Set(cleared)].sort(), ['_ga', '_ga_PYLHY9JMK1', 'ph_phc_x_posthog']);
  assert.ok(!cleared.includes('plot_dnt') && !cleared.includes('theme'));
});

test('localhost and previews never report, whatever the answer', () => {
  for (const hostname of ['localhost', 'plot-site.pages.dev']) {
    const { window, written } = runGate({ timeZone: 'Europe/Berlin', hostname });
    let started = 0;
    window.plotAnalytics(() => { started += 1; });
    window.plotAnalyticsChoice.allow();
    assert.equal(started, 0, hostname);
    // The answer stays on that host: a browser refuses .theplot.tv there.
    assert.deepEqual(written, ['plot_dnt=0; path=/; max-age=31536000'], hostname);
  }
});

test('?consent=card shows the question without changing analytics', () => {
  const { window, appended } = runGate({ timeZone: 'America/Chicago', search: '?consent=card' });
  assert.equal(window.PLOT_ANALYTICS_OFF, false);
  assert.equal(appended.length, 1);
  // The slim bar was dropped on 2026-12-13; its switch does nothing now.
  assert.equal(runGate({ timeZone: 'America/Chicago', search: '?consent=bar' }).appended.length, 0);
});

test('the list page on app.theplot.tv ships the same gate and card', () => {
  for (const file of ['analytics-gate.js', 'analytics-consent.js', 'analytics-consent.css']) {
    assert.equal(
      read(`apps/web/public/boot/${file}`),
      read(`apps/website/js/${file}`),
      `apps/web/public/boot/${file} differs from apps/website/js/${file}. Copy the website file over it.`,
    );
  }
});

/** The `var COPY = {…}` object a plain script carries, evaluated as shipped. */
function copyOf(path) {
  const source = read(path);
  const start = source.indexOf('var COPY = {');
  assert.notEqual(start, -1, `${path} has no COPY object`);
  const end = source.indexOf('};', start);
  return new Function(`${source.slice(start, end + 2)} return COPY;`)();
}

test('the marketing site words the question as the catalog does', () => {
  const card = copyOf('apps/website/js/analytics-consent.js');
  for (const key of ['title', 'body', 'accept', 'decline', 'privacyLink', 'accepted', 'declined', 'label']) {
    assert.equal(card[key], ANALYTICS_CONSENT[key], `analytics-consent.js ${key}`);
  }
  const box = copyOf('apps/website/js/analytics-choice.js');
  for (const key of ['offStatus', 'turnOn', 'onStatus', 'turnOff']) {
    assert.equal(box[key], ANALYTICS_CONSENT[key], `analytics-choice.js ${key}`);
  }
  assert.ok(read('apps/website/privacy.html').includes(`<h3>${ANALYTICS_CONSENT.preferences}</h3>`));
});

test('no page loads an analytics vendor outside the gate', () => {
  // A bare <script src> or a <noscript> frame loads whatever surrounds it.
  const pages = ['404', 'about', 'changelog', 'community', 'index', 'pricing', 'privacy', 'support', 'terms']
    .map((name) => `apps/website/${name}.html`);
  const templates = ['supabase/functions/title-page/index.ts', 'supabase/functions/marketing-feed/index.ts'];
  for (const path of [...pages, ...templates]) {
    const source = read(path);
    assert.doesNotMatch(source, /<script[^>]+src="https:\/\/(www\.googletagmanager\.com|[^"]*posthog)/, path);
    assert.doesNotMatch(source, /<noscript>\s*<iframe[^>]+googletagmanager/, path);
  }
  for (const path of ['apps/website/js/config.js', 'apps/website/js/whats-on-head.js', 'apps/website/title-page.js', 'apps/web/public/boot/public-page.js']) {
    const source = read(path);
    assert.match(source, /window\.plotAnalytics\(/, `${path} starts analytics through the gate`);
    assert.doesNotMatch(source, /^if \(\[.*\]\.indexOf\(location\.hostname\)/m, `${path} has no gate of its own`);
  }
});
