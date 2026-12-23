/**
 * The phone's side of Home's hints (@plot/core/appHints.js decides which one
 * shows; this only remembers). Put away, done and the session count are per
 * account and per phone, in AsyncStorage under core's appHintsKey.
 *
 * One copy in memory, so opening Themes from Settings puts "Make Plot yours"
 * away on Home at once, without Home reading storage again.
 */
import { useSyncExternalStore } from 'react';
import {
  appHintsKey, countAppHintSession, markAppHintDone, parseAppHints, serialiseAppHints,
  type AppHintId, type AppHintsState,
} from '@plot/core/appHints.js';
import { readStorage, writeStorage } from './storage';

let current: { userId: string; state: AppHintsState } | null = null;
const listeners = new Set<() => void>();
// Accounts whose session was counted in this app process (one launch).
const counted = new Set<string>();
const loading = new Map<string, Promise<void>>();

function notifyHints() { listeners.forEach(fn => fn()); }

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Read the saved state once per account, counting this launch as a session. */
function loadHints(userId: string): Promise<void> {
  const pending = loading.get(userId);
  if (pending) return pending;
  const run = readStorage(appHintsKey(userId)).then(raw => {
    let state = parseAppHints(raw);
    if (!counted.has(userId)) {
      counted.add(userId);
      state = countAppHintSession(state);
      void writeStorage(appHintsKey(userId), serialiseAppHints(state));
    }
    current = { userId, state };
    notifyHints();
  }).finally(() => { loading.delete(userId); });
  loading.set(userId, run);
  return run;
}

/** This account's hint state, or null until it has been read. */
export function useAppHintsState(userId: string | null): AppHintsState | null {
  const snapshot = useSyncExternalStore(subscribe, () => current);
  if (!userId) return null;
  if (!snapshot || snapshot.userId !== userId) {
    void loadHints(userId);
    return null;
  }
  return snapshot.state;
}

/** Change and save this account's hint state (dismissAppHint, markAppHintDone). */
export async function updateAppHints(userId: string, change: (state: AppHintsState) => AppHintsState): Promise<void> {
  if (!current || current.userId !== userId) await loadHints(userId);
  const before = current && current.userId === userId ? current.state : parseAppHints(await readStorage(appHintsKey(userId)));
  const next = change(before);
  if (next === before) return;
  current = { userId, state: next };
  notifyHints();
  await writeStorage(appHintsKey(userId), serialiseAppHints(next));
}

/** The thing a hint points at was done somewhere else (Themes opened from Settings). */
export function noteAppHintDone(userId: string | null, id: AppHintId): void {
  if (!userId) return;
  void updateAppHints(userId, state => markAppHintDone(state, id)).catch(() => {});
}
