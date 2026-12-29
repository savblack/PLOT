/**
 * "That worked": the short confirmation after something a person did has
 * saved (Savannah, 26 Dec 2026: saving and other actions gave no sign they
 * had happened). One line in the notice toast (components/NoticeToast.tsx)
 * and a tap from the phone's Taptic Engine (expo-haptics).
 * Call it only once the save has succeeded; a failure already has its own
 * notice (@plot/core/actionFailures.js).
 *
 * The taps are the system's own, so they follow the phone's setting
 * (Settings, Sounds & Haptics, System Haptics) and do nothing when it is off.
 * A tap is never the only sign of anything, and a failed one is ignored.
 */
import * as Haptics from 'expo-haptics';
import { emit, NOTICE_EVENT } from '@plot/core/events.js';

const quiet = () => {};

/** The "done" tap: a save, a status change, a review saved. */
export function tapDone() {
  try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet); } catch { /* no Taptic Engine: nothing to do */ }
}

/** A light tap for a choice that changes at once: a star picked, new picks asked for. */
export function tapLight() {
  try { Haptics.selectionAsync().catch(quiet); } catch { /* no Taptic Engine: nothing to do */ }
}

export function confirmDone(message: string) {
  tapDone();
  emit(NOTICE_EVENT, { message, tone: 'done' });
}
