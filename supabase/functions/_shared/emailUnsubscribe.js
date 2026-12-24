/**
 * The unsubscribe link in the lifecycle emails (welcome, then day 2 to day 30).
 *
 * Everyone who signs up gets that series, with a clear way out at sign-up and
 * in every email (owner decision, 24 Dec 2026). The way out in an email is a
 * signed link: the address plus an HMAC of it, keyed by EMAIL_PREFS_SECRET,
 * which only the senders and the email-preferences edge function hold. Nobody
 * can unsubscribe an address they do not have a real email for.
 *
 * Two links come out of one token:
 *   - `pageUrl`: the visible "Unsubscribe" link in the footer. It opens a page
 *     on app.theplot.tv that asks once and then POSTs. A GET never
 *     unsubscribes anyone, because mail scanners open links.
 *   - `oneClickUrl`: the List-Unsubscribe header (RFC 8058). Gmail, Yahoo and
 *     Apple Mail POST to it from their own "Unsubscribe" button.
 *
 * Plain JavaScript with Web Crypto only, because two runtimes import it:
 *   - the lifecycle-mail Worker (apps/web/workers/lifecycle-mail/src), by
 *     relative path. .github/workflows/workers-deploy.yml redeploys it when
 *     this file changes.
 *   - the edge functions (Deno): notify-signup (the welcome) and
 *     email-preferences (the unsubscribe itself).
 * Change the token format and every link already in an inbox stops working.
 */

const PURPOSE = 'plot-lifecycle-unsubscribe:v1';
const encoder = new TextEncoder();

/** @param {Uint8Array} bytes */
function base64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} value @returns {Uint8Array | null} */
function fromBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]*$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The one form of an address that is signed and looked up. */
export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

/**
 * The address as it travels in the link. Not secret, only kept out of plain
 * sight in request logs.
 * @param {string} email
 */
export function encodeEmailParam(email) {
  return base64url(encoder.encode(normalizeEmail(email)));
}

/** @param {string} param @returns {string | null} */
export function decodeEmailParam(param) {
  const bytes = fromBase64url(param);
  if (!bytes || bytes.length === 0 || bytes.length > 320) return null;
  const email = normalizeEmail(new TextDecoder().decode(bytes));
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

async function hmac(secret, email) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${PURPOSE}:${normalizeEmail(email)}`));
  return new Uint8Array(signature);
}

/**
 * @param {string} secret EMAIL_PREFS_SECRET
 * @param {string} email
 * @returns {Promise<string>}
 */
export async function unsubscribeToken(secret, email) {
  if (!secret) throw new Error('EMAIL_PREFS_SECRET is not set.');
  return base64url(await hmac(secret, email));
}

/**
 * True only for the token this secret makes for this address. Compares every
 * byte, so the time taken does not say how much of a guess was right.
 * @param {string} secret
 * @param {string} email
 * @param {string} token
 */
export async function verifyUnsubscribeToken(secret, email, token) {
  if (!secret || !email) return false;
  const given = fromBase64url(token);
  const expected = await hmac(secret, email);
  if (!given || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= given[i] ^ expected[i];
  return diff === 0;
}

/**
 * Both links for one address.
 * @param {{ secret: string, email: string, functionUrl: string, appUrl: string }} options
 *   `functionUrl` is the email-preferences function's full URL; `appUrl` is
 *   the web app's origin (https://app.theplot.tv).
 * @returns {Promise<{ pageUrl: string, oneClickUrl: string, headers: Record<string, string> }>}
 */
function trimTrailingSlashes(url) {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

export async function unsubscribeLinks({ secret, email, functionUrl, appUrl }) {
  if (!functionUrl || !appUrl) throw new Error('The unsubscribe link needs EMAIL_PREFS_URL and APP_URL.');
  const query = `e=${encodeEmailParam(email)}&t=${await unsubscribeToken(secret, email)}`;
  const oneClickUrl = `${trimTrailingSlashes(functionUrl)}?${query}`;
  return {
    pageUrl: `${trimTrailingSlashes(appUrl)}/email/unsubscribe?${query}`,
    oneClickUrl,
    headers: {
      'List-Unsubscribe': `<${oneClickUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

/** The Brevo contact attribute that holds the preference. False means no tips. */
export const LIFECYCLE_PREF_ATTRIBUTE = 'LIFECYCLE_EMAILS';

/** The Brevo template param the footer's Unsubscribe link reads. */
export const UNSUBSCRIBE_PARAM = 'UNSUBSCRIBE_URL';
