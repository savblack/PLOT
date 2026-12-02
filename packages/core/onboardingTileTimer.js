/**
 * Timing helper for the onboarding tile grid: measures from step mount until
 * the first batch of visible poster images have settled (loaded or errored).
 * Used by both web and mobile to report the `onboarding_tiles_loaded` event.
 *
 * Pure, testable, no DOM dependency. The caller passes counts; this module
 * decides the outcome and elapsed time.
 *
 * "loaded" means the image arrived with pixels (web: naturalWidth > 0 after
 * the load event; mobile: Image onLoad). An errored image is settled but not
 * loaded. tileCount is the number of images the caller chose to measure
 * (viewport-visible on web, initially rendered on mobile).
 */

/** How long to wait before emitting 'timeout' (ms). */
export const TILE_LOAD_TIMEOUT_MS = 10_000;

/** The "within 2 s" threshold for the reliability gate. */
export const TILE_LOAD_OK_MS = 2_000;

/**
 * Determine the outcome of a tile grid load.
 *
 * @param {{ tileCount: number, loadedCount: number, timedOut: boolean }} state
 * @returns {'ok' | 'partial' | 'failed' | 'timeout'}
 */
export function tileLoadOutcome({ tileCount, loadedCount, timedOut }) {
  if (timedOut) return 'timeout';
  if (tileCount === 0) return 'failed';
  if (loadedCount === tileCount) return 'ok';
  if (loadedCount > 0) return 'partial';
  return 'failed';
}

/**
 * Build the event payload for `onboarding_tiles_loaded`.
 *
 * @param {{ step: string, tileCount: number, loadedCount: number, startMs: number, endMs: number, timedOut: boolean }} params
 * @returns {{ step: string, tile_count: number, loaded_count: number, load_ms: number, outcome: string, timed_out: boolean }}
 */
export function tileLoadPayload({ step, tileCount, loadedCount, startMs, endMs, timedOut }) {
  return {
    step,
    tile_count: tileCount,
    loaded_count: loadedCount,
    load_ms: Math.round(endMs - startMs),
    outcome: tileLoadOutcome({ tileCount, loadedCount, timedOut }),
    timed_out: timedOut,
  };
}
