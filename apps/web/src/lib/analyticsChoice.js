import {
  analyticsChoiceCookie,
  analyticsDecision,
  deviceTimeZone,
  readAnalyticsChoice,
} from '@plot/core/analyticsConsent.js';

/**
 * The browser side of the analytics answer for the web app: reads and writes
 * the plot_dnt cookie that theplot.tv and app.theplot.tv share, and tells
 * main.jsx when the answer changes. The rules (who is asked, what the cookie
 * values mean) are in @plot/core/analyticsConsent.js.
 *
 * The marketing site does the same job in apps/website/js/analytics-gate.js,
 * so an answer given on either host holds on both.
 */

const listeners = new Set();
let choice = null;
let started = false;

function start() {
  if (started || typeof document === 'undefined') return;
  started = true;
  // The older opt-out link: any page visited once with ?dnt=1.
  if (new URLSearchParams(window.location.search).get('dnt') === '1') {
    document.cookie = analyticsChoiceCookie('declined', window.location.hostname);
  }
  choice = readAnalyticsChoice(document.cookie);
  if (choice === 'declined' || (choice === null && globalPrivacyControl())) forgetAnalyticsIdentifiers();
  // The answer can change while this tab sits in the background: the switch on
  // theplot.tv/privacy, or Settings in another tab, writes the same cookie.
  // Read it again each time the tab is looked at, so a no given elsewhere
  // stops this tab too instead of waiting for a reload.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

function notify() {
  const state = analyticsChoiceState();
  listeners.forEach((fn) => { try { fn(state); } catch { /* a listener must not block the answer */ } });
}

/** Take up an answer another tab or the marketing site saved since this one last looked. */
function refresh() {
  const next = readAnalyticsChoice(document.cookie);
  if (next === choice) return;
  choice = next;
  if (next === 'declined') forgetAnalyticsIdentifiers();
  notify();
}

/** The browser's Global Privacy Control signal: a no unless they answered. */
function globalPrivacyControl() {
  try { return window.navigator.globalPrivacyControl === true; } catch { return false; }
}

/**
 * What a no also removes: the identifiers PostHog and Google Analytics kept
 * in this browser from earlier visits. The choice cookie itself stays.
 */
function forgetAnalyticsIdentifiers() {
  try {
    const { hostname } = window.location;
    const shared = hostname === 'theplot.tv' || hostname.endsWith('.theplot.tv');
    for (const pair of document.cookie.split('; ')) {
      const name = pair.split('=')[0];
      if (!/^(_ga|_gid|_gat|_gcl|ph_|__ph_)/.test(name)) continue;
      document.cookie = `${name}=; path=/; max-age=0`;
      if (shared) document.cookie = `${name}=; domain=.theplot.tv; path=/; max-age=0`;
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (/^(ph_|__ph_)/.test(key)) window.localStorage.removeItem(key);
    }
  } catch { /* storage blocked: nothing was kept there either */ }
}

/**
 * @returns {{ enabled: boolean, needsPrompt: boolean }} `enabled`: this
 *   visitor's answer and region allow analytics. `needsPrompt`: ask first.
 */
export function analyticsChoiceState() {
  start();
  return analyticsDecision({ choice, timeZone: deviceTimeZone(), globalPrivacyControl: globalPrivacyControl() });
}

/**
 * Save the visitor's answer and tell whoever is listening.
 * @param {'allowed' | 'declined'} next
 */
export function setAnalyticsChoice(next) {
  start();
  choice = next;
  document.cookie = analyticsChoiceCookie(next, window.location.hostname);
  if (next === 'declined') forgetAnalyticsIdentifiers();
  notify();
}

/**
 * @param {(state: { enabled: boolean, needsPrompt: boolean }) => void} fn
 * @returns {() => void} unsubscribe
 */
export function onAnalyticsChoice(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
