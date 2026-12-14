// Onboarding step 1's tile timing, for the reliability gate
// (docs/analytics/README.md, criterion 2). Shared by the two versions of that
// step: the poster grid in pages/OnboardingScreen.jsx and Stage B's Pick 5 in
// pages/OnboardingPick5.jsx. It was written inline in the first; it moved here
// unchanged when the second needed it.
import { useEffect, useRef } from 'react';
import { TILE_LOAD_TIMEOUT_MS, tileLoadPayload } from '@plot/core/onboardingTileTimer.js';
import { EVENTS, track } from '../lib/analytics.js';

/**
 * @param {{ active: boolean, gridRef: { current: HTMLElement | null }, itemCount: number }} options
 *   `active`: the step is on screen. `gridRef`: the element holding the tiles'
 *   images. `itemCount`: how many titles the grid has (0 while they load).
 */
export function useSeedTileTimer({ active, gridRef, itemCount }) {
  // ── Tile load timing for reliability gate ──
  // Clock starts when the seed step mounts (before TMDB data arrives). Only
  // measures tiles whose <img> intersects the initial viewport (the grid uses
  // loading="lazy", so offscreen images never fire). loadedCount counts images
  // that loaded with pixels (naturalWidth > 0); errored images are settled but
  // not loaded. Emits once, with a 10 s hard timeout.
  const tileTimerRef = useRef({ started: false, fired: false, startMs: 0 });
  useEffect(() => {
    const timer = tileTimerRef.current;
    if (!active || timer.fired) return undefined;
    if (!timer.started) {
      timer.started = true;
      timer.startMs = performance.now();
    }
    const gridEl = gridRef.current;
    // Items not yet rendered: start (or continue) a timeout. When items arrive
    // React re-runs this effect, the cleanup clears this timeout, and the branch
    // below sets up per-image listeners.
    if (!gridEl || !itemCount) {
      const earlyTimeout = setTimeout(() => {
        if (!timer.fired) {
          timer.fired = true;
          track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
            step: 'seed', tileCount: 0, loadedCount: 0,
            startMs: timer.startMs, endMs: performance.now(), timedOut: true,
          }));
        }
      }, TILE_LOAD_TIMEOUT_MS);
      return () => clearTimeout(earlyTimeout);
    }
    // Measure only images visible in the initial viewport.
    const viewH = window.innerHeight;
    const viewW = window.innerWidth;
    const allImgs = gridEl.querySelectorAll('img');
    const imgs = [];
    for (const img of allImgs) {
      const r = img.getBoundingClientRect();
      if (r.bottom > 0 && r.top < viewH && r.right > 0 && r.left < viewW) imgs.push(img);
    }
    const tileCount = imgs.length;
    if (tileCount === 0) {
      // All tiles offscreen or no poster_path at all.
      timer.fired = true;
      track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
        step: 'seed', tileCount: 0, loadedCount: 0,
        startMs: timer.startMs, endMs: performance.now(), timedOut: false,
      }));
      return undefined;
    }
    let settled = 0;
    let loaded = 0;
    const check = (img) => {
      settled++;
      if (img.naturalWidth > 0) loaded++;
      if (settled >= tileCount && !timer.fired) {
        timer.fired = true;
        track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
          step: 'seed', tileCount, loadedCount: loaded,
          startMs: timer.startMs, endMs: performance.now(), timedOut: false,
        }));
      }
    };
    for (const img of imgs) {
      if (img.complete) { check(img); }
      else {
        img.addEventListener('load', () => check(img), { once: true });
        img.addEventListener('error', () => check(img), { once: true });
      }
    }
    const timeout = setTimeout(() => {
      if (!timer.fired) {
        timer.fired = true;
        track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
          step: 'seed', tileCount, loadedCount: loaded,
          startMs: timer.startMs, endMs: performance.now(), timedOut: true,
        }));
      }
    }, TILE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [active, gridRef, itemCount]);
}
