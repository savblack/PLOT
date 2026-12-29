// "Your account has been deleted." The delete ends on a full page load (web)
// or a route change (iPhone), so the page it lands on cannot be told
// directly. The web leaves a one-shot flag in sessionStorage for the sign-in
// page to read. Storage is injected, so this stays platform-agnostic and kept
// apart from deleteAccount.js, which the public sign-in page must not load.

export const ACCOUNT_DELETED_NOTICE_KEY = 'plot.accountDeleted';

/** Leave the flag. Storage that refuses (private mode, quota) only loses the notice.
 * @param {Pick<Storage, 'setItem'> | null | undefined} store
 */
export function markAccountDeleted(store) {
  try { store?.setItem(ACCOUNT_DELETED_NOTICE_KEY, '1'); } catch { /* notice only */ }
}

/** @param {Pick<Storage, 'getItem'> | null | undefined} store */
export function accountDeletedNoticePending(store) {
  try { return store?.getItem(ACCOUNT_DELETED_NOTICE_KEY) === '1'; } catch { return false; }
}

/** Shown once: clear it after the page has read it.
 * @param {Pick<Storage, 'removeItem'> | null | undefined} store
 */
export function clearAccountDeletedNotice(store) {
  try { store?.removeItem(ACCOUNT_DELETED_NOTICE_KEY); } catch { /* nothing to clear */ }
}
