/* Tips and updates by email: the person's switch for the lifecycle emails.
 *
 * Everyone who signs up gets them (the welcome, then day 2 to day 30; owner
 * decision, 24 Dec 2026), with a clear way to say no in three places, all of
 * which end at profiles.lifecycle_emails = false:
 *   - at sign-up: "Don't email me tips and updates" (both apps)
 *   - in Settings: "Tips and updates" (both apps)
 *   - in every one of those emails: the Unsubscribe link and the one-click
 *     List-Unsubscribe header (supabase/functions/email-preferences)
 * profiles-changed copies the column to Brevo, where the lifecycle-mail Worker
 * reads it. The welcome goes to everyone; the rest need the switch on.
 *
 * Not the digest: that is profiles.marketing_emails, an express opt-in.
 */
import { updateProfile } from './profile.js';
import { getConfig } from './config.js';

/** The profile column, and the key in a new account's metadata. */
export const LIFECYCLE_EMAILS_FIELD = 'lifecycle_emails';

/** A missing value reads as on: only an explicit false is a no. */
export function lifecycleEmailsOn(profile) {
  return profile?.[LIFECYCLE_EMAILS_FIELD] !== false;
}

/**
 * The `data` for supabase.auth.signUp / signInWithOtp (and the
 * `lifecycleEmails` field for signup-bypass) when the box was ticked. The
 * profiles trigger in 20261224150000_lifecycle_email_preference.sql copies it
 * onto the new profile. Undefined when not ticked, so nothing extra is sent.
 * @param {boolean} refused "Don't email me tips and updates" is ticked
 * @returns {{ lifecycle_emails: false } | undefined}
 */
export function signupEmailMetadata(refused) {
  return refused ? { [LIFECYCLE_EMAILS_FIELD]: false } : undefined;
}

/**
 * Turn tips and updates on or off for this account. Sends only that one
 * column. Fires `lifecycle_emails_changed` once the save worked; a failed save
 * is reported as action_failed by updateProfile.
 * @param {{ userId: string, enabled: boolean, source: 'settings' | 'signup' }} args
 * @returns {Promise<{ error: any }>}
 */
export async function setLifecycleEmails({ userId, enabled, source }) {
  if (!userId) return { error: null };
  const { error } = await updateProfile({ userId, patch: { [LIFECYCLE_EMAILS_FIELD]: Boolean(enabled) } });
  if (!error) {
    try { getConfig().onLifecycleEmailsChange?.({ enabled: Boolean(enabled), source }); } catch { /* analytics is best-effort */ }
  }
  return { error };
}

/* Sign in with Google or Apple cannot carry metadata, and on the web it leaves
 * the page. A ticked box is remembered here and applied once the account is
 * signed in (setLifecycleEmails with source 'signup'). */
const PENDING_KEY = 'plot_signup_no_tips';

/**
 * @param {{ getItem?: (k: string) => string | null, setItem?: (k: string, v: string) => void, removeItem?: (k: string) => void } | null | undefined} store
 * @param {boolean} refused
 */
export function rememberSignupRefusal(store, refused) {
  try {
    if (refused) store?.setItem?.(PENDING_KEY, '1');
    else store?.removeItem?.(PENDING_KEY);
  } catch { /* private mode: the Settings switch still works */ }
}

/**
 * Apply a remembered refusal to the signed-in account, once. The flag is
 * cleared only after the save worked, so a failed save is tried again on the
 * next sign-in.
 * @param {{ userId: string, store: any }} args
 * @returns {Promise<boolean>} true when a refusal was applied
 */
export async function applyPendingSignupRefusal({ userId, store }) {
  let pending = false;
  try { pending = (await store?.getItem?.(PENDING_KEY)) === '1'; } catch { return false; }
  if (!pending || !userId) return false;
  const { error } = await setLifecycleEmails({ userId, enabled: false, source: 'signup' });
  if (error) return false;
  try { await store?.removeItem?.(PENDING_KEY); } catch { /* applied anyway */ }
  return true;
}
