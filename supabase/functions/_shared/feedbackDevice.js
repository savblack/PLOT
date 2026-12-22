/**
 * The "Sent from" line: where a piece of feedback or a report came from, as
 * one plain phrase for the owner's email and the Linear issue, such as
 *
 *   iPhone app 1.10.0, iOS 18.2, Settings screen
 *   Website on desktop, Chrome on macOS, /search
 *
 * The fields are the device columns the apps save with the row
 * (packages/core/clientContext.js). They arrive through a database webhook, so
 * they are treated as untrusted text: flattened to one line and capped.
 * Returns null when the row carries none of them, which is every row saved
 * before these columns existed and every row from an older iPhone build.
 *
 * Pure: no platform APIs.
 */

function oneLine(value, max = 200) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** "/settings" reads better as "Settings screen" in the app. Anything deeper stays a path. */
function appScreen(path) {
  const single = /^\/([a-z][a-z-]*)$/i.exec(path);
  if (!single) return path;
  const words = single[1].replace(/-/g, ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} screen`;
}

/**
 * @param {Record<string, unknown> | null | undefined} row A feedback or report row.
 * @returns {string | null}
 */
export function sentFromLine(row) {
  const platform = oneLine(row?.platform);
  const deviceClass = oneLine(row?.device_class);
  const os = oneLine(row?.os, 40);
  const browser = oneLine(row?.browser, 40);
  const version = oneLine(row?.app_version, 20);
  const screen = oneLine(row?.screen);
  const parts = [];

  if (platform === 'ios') {
    parts.push(`iPhone app${version ? ` ${version}` : ''}${deviceClass === 'tablet' ? ' on an iPad' : ''}`);
    if (os) parts.push(os);
    if (screen) parts.push(appScreen(screen));
  } else if (platform === 'web') {
    parts.push(`Website${['desktop', 'phone', 'tablet'].includes(deviceClass) ? ` on ${deviceClass}` : ''}`);
    if (browser && os) parts.push(`${browser} on ${os}`);
    else if (browser || os) parts.push(browser || os);
    if (screen) parts.push(screen);
  } else {
    return null;
  }
  return parts.join(', ');
}

/** What to print when the row carries no device fields. */
export const SENT_FROM_UNKNOWN = 'Not recorded. They were using a version of Plot from before this was saved.';
