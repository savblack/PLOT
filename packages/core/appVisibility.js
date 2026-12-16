import { getConfig } from './config.js';

/* Is the app on screen? Polling hooks ask before reading, so a backgrounded
 * tab or a locked phone stops spending requests on a screen nobody can see.
 *
 * Core has no platform globals of its own. The app can inject
 * `appVisibility` through configure(); when it has not, the browser's
 * document is used if there is one (web), and anything without a document
 * (React Native before it wires AppState in, Node) counts as always visible,
 * which is how every caller behaved before this existed.
 */

/** @returns {any} the browser document, or undefined off the web */
function browserDocument() {
  return /** @type {any} */ (globalThis).document;
}

/** @returns {boolean} false only when the platform says the app is hidden */
export function isAppVisible() {
  const seam = getConfig().appVisibility;
  if (seam) return seam.isVisible() !== false;
  const doc = browserDocument();
  return !doc || doc.visibilityState !== 'hidden';
}

/**
 * Hear the app go to or from the background, or regain focus. The listener takes no arguments:
 * call isAppVisible() for the new state.
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function onAppVisibilityChange(listener) {
  const seam = getConfig().appVisibility;
  if (seam) return seam.subscribe(listener);
  const doc = browserDocument();
  if (!doc?.addEventListener) return () => {};
  // Focus as well: with two windows side by side, coming back to this one
  // never changes its visibility. Both can fire for one return; listeners
  // ask isAppVisible() and must be cheap to call twice.
  const win = /** @type {any} */ (globalThis).window;
  doc.addEventListener('visibilitychange', listener);
  win?.addEventListener?.('focus', listener);
  return () => {
    doc.removeEventListener('visibilitychange', listener);
    win?.removeEventListener?.('focus', listener);
  };
}
