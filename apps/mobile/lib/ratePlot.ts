/**
 * Mobile storage for Home's "Rate Plot" card. The key, the encoding and the
 * rule for when it may ask live in @plot/core/ratePlot.js; this file is only
 * the AsyncStorage side, like lib/finishingTouches.ts.
 */
import { parseRatePlot, ratePlotKey, serialiseRatePlot, type RatePlotState } from '@plot/core/ratePlot.js';
import { readStorage, writeStorage } from './storage';

export async function readRatePlot(userId: string): Promise<RatePlotState> {
  return parseRatePlot(await readStorage(ratePlotKey(userId)));
}

/** Read, change, write back. Returns what was stored. */
export async function updateRatePlot(userId: string, change: (state: RatePlotState) => RatePlotState): Promise<RatePlotState> {
  const state = await readRatePlot(userId);
  const next = change(state);
  if (next !== state) await writeStorage(ratePlotKey(userId), serialiseRatePlot(next));
  return next;
}
