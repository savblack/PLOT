// The site-wide database budget for title pages, as a pure function so it can
// be tested without the runtime. A fixed one-minute window: up to CAP grants,
// then refusals until the window ends.
//
// CAP is set from production: title-page function calls ran at 3 a minute
// (median), 11 (99th percentile) and 20 at most on 17 Dec 2026. The 16 Dec
// outage began after about 20 minutes at 20 to 28 a minute.
export const WINDOW_MS = 60_000;
export const CAP = 15;

/**
 * @param {{ start: number, used: number } | null} previous
 * @param {number} now
 * @param {number} [cap]
 * @returns {{ granted: boolean, retryAfter: number, state: { start: number, used: number } }}
 */
export function grant(previous, now, cap = CAP) {
  const state = previous && now - previous.start < WINDOW_MS && now >= previous.start
    ? { ...previous }
    : { start: now, used: 0 };
  if (state.used < cap) {
    state.used += 1;
    return { granted: true, retryAfter: 0, state };
  }
  return { granted: false, retryAfter: Math.max(1, Math.ceil((state.start + WINDOW_MS - now) / 1000)), state };
}
