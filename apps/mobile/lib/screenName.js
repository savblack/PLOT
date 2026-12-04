// Pure naming and de-duplication for mobile screen views. No React Native or
// Expo imports so node --test can exercise it
// (packages/core/tests/unit/screenName.test.js). lib/analytics.ts owns the
// PostHog side; app/_layout.tsx is the one caller.
//
// The name is the route PATTERN, built from expo-router's useSegments(), which
// returns the file path's own segments: `/u/[username]`, never `/u/sam`. The
// filled-in path and its query string (usernames, list keys, invite tokens,
// search text, ids) are never read here, so they cannot reach an event.

// Routes that only redirect. Nobody sees them, so they are not screen views;
// the screen they hand over to is counted instead.
// /history hands over to Library (/my-lists), where History now lives.
const PASS_THROUGH = new Set(['/list', '/save', '/not-found', '/history']);

// A static segment as it appears in a route file name.
const STATIC_SEGMENT = /^[a-z0-9][a-z0-9-]*$/;
// A dynamic one: [id] or [...rest]. The brackets are the placeholder itself.
const DYNAMIC_SEGMENT = /^\[(\.\.\.)?[A-Za-z0-9_]+\]$/;

/**
 * Turn expo-router segments into a screen name.
 *
 * - `(app)` is dropped: it is the signed-in shell, not part of the address.
 *   Other groups keep their name without the brackets, so `(auth)` reads
 *   `/auth` and the sign-in screen is not confused with Home.
 * - A trailing `index` is dropped. Home (`(app)/index`) is `/home`, the name
 *   web's router gives the same page.
 * - Anything that is not a plain route-file segment becomes `[unknown]`. That
 *   cannot happen with useSegments() today; it is there so a future caller
 *   passing a real path fails closed instead of sending what was in it.
 *
 * @param {readonly string[] | null | undefined} segments
 * @returns {string | null} null when there is no screen to count.
 */
export function screenNameFromSegments(segments) {
  if (!Array.isArray(segments)) return null;
  const parts = [];
  for (const raw of segments) {
    if (typeof raw !== 'string' || raw === '' || raw === '(app)') continue;
    const group = /^\((.+)\)$/.exec(raw);
    const segment = (group ? group[1] : raw).replace(/^\+/, '');
    if (STATIC_SEGMENT.test(segment) || DYNAMIC_SEGMENT.test(segment)) parts.push(segment);
    else parts.push('[unknown]');
  }
  if (parts[parts.length - 1] === 'index') parts.pop();
  const name = parts.length ? `/${parts.join('/')}` : '/home';
  return PASS_THROUGH.has(name) ? null : name;
}

// posthog-react-native starts a new session after 30 minutes without an event
// (sessionExpirationTimeSeconds, default 1800).
export const RESUME_AFTER_MS = 30 * 60 * 1000;

/**
 * Decides when a screen view is sent. One per change of screen name:
 *
 * - The same name again (a re-render, a second effect run, another profile or
 *   list under the same pattern, a panel or sheet opening on top) sends nothing.
 * - Coming back to the app sends nothing after a short absence: that is a task
 *   switch, already counted by "Application Became Active". After
 *   `resumeAfterMs` away it sends the current screen once more, because that
 *   return is a new session and would otherwise have no screen view of its
 *   own until the person navigated.
 *
 * @param {{ send: (name: string) => void, now?: () => number, resumeAfterMs?: number }} options
 */
export function createScreenTracker({ send, now = Date.now, resumeAfterMs = RESUME_AFTER_MS }) {
  /** @type {string | null} */
  let current = null;
  /** @type {number | null} */
  let backgroundedAt = null;
  return {
    /** @param {string | null | undefined} name */
    view(name) {
      if (!name || name === current) return;
      current = name;
      send(name);
    },
    background() {
      if (backgroundedAt === null) backgroundedAt = now();
    },
    foreground() {
      const since = backgroundedAt;
      backgroundedAt = null;
      if (since === null || !current) return;
      if (now() - since >= resumeAfterMs) send(current);
    },
  };
}
