/**
 * "That worked": the short confirmation after something a person did has
 * saved (Savannah, 26 Dec 2026: saving and other actions gave no sign they
 * had happened). One line in the notice toast (components/NoticeToast.tsx).
 * Call it only once the save has succeeded; a failure already has its own
 * notice (@plot/core/actionFailures.js).
 */
import { emit, NOTICE_EVENT } from '@plot/core/events.js';

export function confirmDone(message: string) {
  emit(NOTICE_EVENT, { message, tone: 'done' });
}
