/* Reading and saving "Tips and updates by email" (profiles.lifecycle_emails).
 * The rules and the sign-up helpers are in lifecycleEmails.js; this half
 * needs the database client, so the public sign-up page does not import it.
 */
import { updateProfile } from './profile.js';
import { getConfig } from './config.js';
import { supabase } from './supabase.js';
import { FAILED_LOADS, reportLoadFailure } from './actionFailures.js';
import { LIFECYCLE_EMAILS_FIELD, SIGNUP_REFUSAL_KEY, SIGNUP_REFUSAL_MAX_AGE_MS, lifecycleEmailsOn } from './lifecycleEmails.js';

/**
 * Read the switch for Settings. Its own small read rather than a column in
 * each app's profile select: a select naming a column the database does not
 * have yet fails whole, and the apps deploy before the migration lands.
 * @param {string} userId
 * @returns {Promise<boolean | null>} null when it could not be read
 */
export async function loadLifecycleEmails(userId) {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(LIFECYCLE_EMAILS_FIELD)
      .eq('id', userId)
      .maybeSingle();
    if (error) { reportLoadFailure(FAILED_LOADS.LIFECYCLE_EMAILS, error); return null; }
    if (!data) return null;
    return lifecycleEmailsOn(data);
  } catch (error) {
    reportLoadFailure(FAILED_LOADS.LIFECYCLE_EMAILS, error);
    return null;
  }
}

/**
 * Turn tips and updates on or off for this account. Sends only that one
 * column. Fires `lifecycle_emails_changed` once the save worked; a failed save
 * is reported as action_failed (profile_update) by updateProfile, and a failed
 * read as load_failed (lifecycle_emails) by loadLifecycleEmails.
 * @param {{ userId: string, enabled: boolean, source: 'settings' | 'signup' }} args
 * @returns {Promise<{ error: any }>}
 */
export async function setLifecycleEmails({ userId, enabled, source }) {
  if (!userId) return { error: null };
  const { error } = await updateProfile({ userId, patch: { lifecycle_emails: Boolean(enabled) } });
  if (!error) {
    try { getConfig().onLifecycleEmailsChange?.({ enabled: Boolean(enabled), source }); } catch { /* analytics is best-effort */ }
  }
  return { error };
}

/**
 * Apply a box ticked on this device to the account that just signed in, once.
 * Called from each app's sign-in listener, so it covers every way in. The
 * flag is cleared after the save worked, or when it is too old to trust.
 * @param {{ userId: string, store: any, now?: number }} args
 * @returns {Promise<boolean>} true when a refusal was applied
 */
export async function applyPendingSignupRefusal({ userId, store, now = Date.now() }) {
  if (!userId || !store) return false;
  let raw;
  try { raw = await store.getItem?.(SIGNUP_REFUSAL_KEY); } catch { return false; }
  if (raw === null || raw === undefined) return false;
  const clear = async () => { try { await store.removeItem?.(SIGNUP_REFUSAL_KEY); } catch { /* next sign-in tries again */ } };
  const age = now - Number(raw);
  if (!(age >= 0 && age < SIGNUP_REFUSAL_MAX_AGE_MS)) { await clear(); return false; }
  const { error } = await setLifecycleEmails({ userId, enabled: false, source: 'signup' });
  if (error) return false;
  await clear();
  return true;
}
