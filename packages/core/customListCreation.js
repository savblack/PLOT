import { CUSTOM_LISTS } from './copy/customLists.js';
import { MODERATION } from './copy/moderation.js';
import { isScreenedTextError } from './profileFields.js';

export const CUSTOM_LIST_LIMIT_CODE = 'custom_list_limit_reached';
/** Raised by the database when someone without Premium writes smart list rules. */
export const SMART_LIST_PREMIUM_CODE = 'smart_list_premium_required';
/** Raised by the database at 1,000 lists, for every account (Premium does not
 * lift it, so callers never open the upgrade sheet for it). */
export const CUSTOM_LIST_CEILING_CODE = 'custom_list_ceiling_reached';

/** True when the server refused a new list because the Free cap is reached
 * (a stale tab can think it has room). Callers open the upgrade sheet for it. */
export function isCustomListLimitError(error) {
  return error?.code === CUSTOM_LIST_LIMIT_CODE;
}

/** True when the server refused a new list because the account already holds
 * 1,000. Accepts the database error itself (its message is the code) or the
 * error createCustomListRecord rethrows. */
export function isCustomListCeilingError(error) {
  return error?.code === CUSTOM_LIST_CEILING_CODE || error?.message === CUSTOM_LIST_CEILING_CODE;
}

/** Preserve the cap message across creation surfaces, including stale tabs,
 * and say so when the server refused the name (trigger
 * `trg_screen_custom_list_name`, migration 20261229100000). */
export function customListCreationError(error, fallback) {
  if (isCustomListLimitError(error)) return CUSTOM_LISTS.limitMessage;
  if (isCustomListCeilingError(error)) return CUSTOM_LISTS.ceilingMessage;
  if (isScreenedTextError(error)) return MODERATION.textNotAllowed;
  return fallback;
}

/** True when a create failed for a reason the person should read (the Free
 * cap, the smart-list Premium gate, the 1,000-list ceiling, or a name the
 * screening trigger refused), not a fault. The hook rethrows these for
 * customListCreationError and does not report them as action_failed.
 * @param {any} error
 * @param {{ smart?: boolean }} [options] smart adds the smart-list Premium gate.
 */
export function isListCreationRefusal(error, { smart = false } = {}) {
  return isCustomListLimitError(error)
    || isCustomListCeilingError(error)
    || isScreenedTextError(error)
    || (smart && isSmartListPremiumError(error));
}

/** create_shared_list inserts through the same cap, ceiling and name-screening
 * triggers as a plain create, but its error comes back raw (the message is the
 * code). Returns the error createCustomListRecord would have thrown for the
 * same refusal, so customListCreationError reads it the same way, or null when
 * the failure is a fault rather than a refusal.
 * @param {any} error
 * @returns {Error | any | null}
 */
export function sharedListCreationRefusal(error) {
  if (error?.message === CUSTOM_LIST_LIMIT_CODE) {
    return Object.assign(new Error(CUSTOM_LISTS.limitMessage), { code: CUSTOM_LIST_LIMIT_CODE });
  }
  if (error?.message === CUSTOM_LIST_CEILING_CODE) {
    return Object.assign(new Error(CUSTOM_LISTS.ceilingMessage), { code: CUSTOM_LIST_CEILING_CODE });
  }
  if (isScreenedTextError(error)) return error;
  return null;
}

/** True when a rename failed because the screening trigger refused the new
 * name (`trg_screen_custom_list_name` fires on update of name too). renameList
 * rethrows these and does not report them as action_failed. */
export function isListRenameRefusal(error) {
  return isScreenedTextError(error);
}

/** What a rename screen shows when the new name did not save: the refused-name
 * message, or the generic one for any other failure. */
export function customListRenameError(error) {
  return isListRenameRefusal(error) ? MODERATION.textNotAllowed : CUSTOM_LISTS.renameFailed;
}

/** Run a rename for a screen and say what to show: null when it saved, else
 * the message. renameList returns null for a fault (already reported) and
 * throws a refused name, so both land on a message here.
 * @param {(listId: string, name: string) => Promise<any>} renameList
 * @param {string} listId
 * @param {string} name
 * @returns {Promise<string | null>}
 */
export async function customListRenameMessage(renameList, listId, name) {
  try {
    return (await renameList(listId, name)) ? null : CUSTOM_LISTS.renameFailed;
  } catch (error) {
    return customListRenameError(error);
  }
}

/** True when the server refused smart list rules because the account is not
 * Premium (a stale tab can think it is). Callers open the upgrade sheet for it. */
export function isSmartListPremiumError(error) {
  return error?.code === SMART_LIST_PREMIUM_CODE;
}

/** Insert through the database cap; do not infer entitlement from a stale profile.
 * @param {any} client Supabase client, injected for isolated tests.
 * @param {string} userId
 * @param {string} name
 * @param {{ rules?: import('./smartLists.js').SmartListRules | null }} [options]
 *   rules makes it a smart list; the database only accepts them from Premium.
 * @returns {Promise<any>}
 */
export async function createCustomListRecord(client, userId, name, { rules = null } = {}) {
  const row = rules ? { user_id: userId, name: name.trim(), rules } : { user_id: userId, name: name.trim() };
  const { data, error } = await client.from('user_custom_lists')
    .insert(row).select().single();
  if (!error) return data;
  if (error.message === SMART_LIST_PREMIUM_CODE) {
    throw Object.assign(new Error(SMART_LIST_PREMIUM_CODE), { code: SMART_LIST_PREMIUM_CODE });
  }
  if (error.message === CUSTOM_LIST_CEILING_CODE) {
    throw Object.assign(new Error(CUSTOM_LISTS.ceilingMessage), { code: CUSTOM_LIST_CEILING_CODE });
  }
  let atLimit = error.message === CUSTOM_LIST_LIMIT_CODE;
  // Older servers report the RLS rejection instead of the explicit trigger error.
  if (!atLimit && error.code === '42501') {
    const result = await client.rpc('can_create_custom_list');
    atLimit = !result.error && result.data === false;
  }
  if (atLimit) throw Object.assign(new Error(CUSTOM_LISTS.limitMessage), { code: CUSTOM_LIST_LIMIT_CODE });
  throw error;
}

/** Delete one of the viewer's own lists, through the same table delete (and so
 * the same RLS and cascades) as "Delete list". Deleting a list that is already
 * gone is not an error.
 * @param {any} client Supabase client, injected for isolated tests.
 * @param {string} userId
 * @param {string} listId
 */
export async function deleteCustomListRecord(client, userId, listId) {
  const { error } = await client.from('user_custom_lists')
    .delete()
    .eq('id', listId)
    .eq('user_id', userId);
  if (error) throw error;
}

/**
 * Undo for "create a list": delete the list that was just made, then let the
 * caller put its screen back (drop the row, leave the new list's page).
 *
 * Offered for lists only their owner can see yet: a plain list and a smart
 * list. Never for a shared list: create_shared_list has already sent each
 * member a notification by the time it returns, and deleting the list would
 * leave those pointing at nothing.
 *
 * @param {{ client: any, userId: string, listId: string, onReverted?: () => void }} args
 * @returns {() => Promise<void>}
 */
export function createdListRevert({ client, userId, listId, onReverted }) {
  return async () => {
    await deleteCustomListRecord(client, userId, listId);
    onReverted?.();
  };
}
