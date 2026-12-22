// Which app and what kind of device a piece of feedback or a report came from.
//
// The person is never asked. Each app tells core what it is once, through
// `configure({ clientInfo })`, and the two submit paths (feedback.js and
// useReport.js) attach the same few fields to the row they insert, so web and
// iPhone cannot drift.
//
// Kept deliberately small: which app, desktop / phone / tablet, the operating
// system and browser family, the app version and the screen. No IP address, no
// device model, no raw User-Agent string is stored. The browser's User-Agent is
// read here, reduced to those family names, and thrown away.
//
// The parsing happens in the app, not in the edge function, because the edge
// function never sees the person's request: a database trigger calls it with
// the saved row.
import { getConfig } from './config.js';

/** The values `feedback.platform` and `reports.platform` accept (a check constraint). */
export const CLIENT_PLATFORMS = Object.freeze(['web', 'ios']);
/** The values `device_class` accepts (a check constraint). */
export const DEVICE_CLASSES = Object.freeze(['desktop', 'phone', 'tablet']);

// Column limits, matched by the check constraints in
// 20261222150000_feedback_device_and_column_grants.sql. A value over its limit
// would make the insert fail and lose the feedback, so it is cut here first.
const MAX = Object.freeze({ os: 40, browser: 40, app_version: 20, screen: 200 });

/** One line, no control characters, at most `max` characters, or null. */
function clean(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const flat = String(value).replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();
  return flat ? flat.slice(0, max) : null;
}

/**
 * Reduce a browser User-Agent to family names. Order matters: Edge and Opera
 * also say "Chrome", and Chrome also says "Safari".
 *
 * @param {string | null | undefined} userAgent
 * @param {{ maxTouchPoints?: number }} [hints] An iPad asking for the desktop
 *   site calls itself a Mac. Touch points are the only way to tell them apart.
 * @returns {{ deviceClass: 'desktop' | 'phone' | 'tablet', os: string | null, browser: string | null }}
 */
export function parseUserAgent(userAgent, { maxTouchPoints = 0 } = {}) {
  const ua = typeof userAgent === 'string' ? userAgent : '';

  let os = null;
  /** @type {'desktop' | 'phone' | 'tablet'} */
  let deviceClass = 'desktop';
  if (/iPhone|iPod/.test(ua)) { os = 'iOS'; deviceClass = 'phone'; }
  else if (/iPad/.test(ua)) { os = 'iPadOS'; deviceClass = 'tablet'; }
  else if (/Macintosh/.test(ua) && maxTouchPoints > 1) { os = 'iPadOS'; deviceClass = 'tablet'; }
  else if (/Android/.test(ua)) { os = 'Android'; deviceClass = /Mobile/.test(ua) ? 'phone' : 'tablet'; }
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Macintosh|Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  let browser = null;
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser\//.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  return { deviceClass, os, browser };
}

/**
 * The device columns for a feedback or report row. Every value is checked
 * against what the database accepts; anything else is sent as null rather than
 * failing the insert. With no `clientInfo` configured, every field is null.
 *
 * @returns {{ platform: string | null, device_class: string | null, os: string | null, browser: string | null, app_version: string | null }}
 */
export function clientContextFields() {
  /** @type {any} */
  let info;
  // A browser with no navigator, say. The feedback matters more than this.
  try { info = getConfig().clientInfo?.(); } catch { info = null; }
  return {
    platform: CLIENT_PLATFORMS.includes(info?.platform) ? info.platform : null,
    device_class: DEVICE_CLASSES.includes(info?.deviceClass) ? info.deviceClass : null,
    os: clean(info?.os, MAX.os),
    browser: clean(info?.browser, MAX.browser),
    app_version: clean(info?.appVersion, MAX.app_version),
  };
}

/**
 * The screen or path, safe to store: the path only. A query string or fragment
 * can carry what someone searched for, so both are dropped.
 * @param {string | null | undefined} screen
 * @returns {string | null}
 */
export function screenField(screen) {
  const flat = clean(screen, 2000);
  if (!flat) return null;
  return clean(flat.split(/[?#]/)[0], MAX.screen);
}
