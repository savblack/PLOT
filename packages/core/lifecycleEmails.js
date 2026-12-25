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
 *
 * This is the pure half: no database client, so the public sign-up page can
 * import it without pulling Supabase into its first load
 * (apps/web/tests/unit/publicPagesImports.test.js). Reading and saving the
 * switch is in lifecycleEmailsStore.js.
 */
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

/* The box shows on Sign up and Sign in, and an account can be made from
 * either (Google, Apple, a magic link). Google and Apple cannot carry
 * metadata, and a magic link to an existing account creates nothing. So a
 * ticked box is also remembered on the device at the moment of the attempt,
 * and each app's sign-in listener applies it to whoever signs in next
 * (applyPendingSignupRefusal in lifecycleEmailsStore.js). An unticked box
 * clears it. It expires, so an abandoned attempt cannot opt out the next
 * person to sign in on a shared device. */
export const SIGNUP_REFUSAL_KEY = 'plot_signup_no_tips';
export const SIGNUP_REFUSAL_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * @param {{ getItem?: (k: string) => any, setItem?: (k: string, v: string) => any, removeItem?: (k: string) => any } | null | undefined} store
 *   localStorage on the web, AsyncStorage on iPhone
 * @param {boolean} refused
 * @param {number} [now]
 * @returns {Promise<void>} await it before starting the sign-in, so the flag is
 *   written before the session arrives
 */
export async function rememberSignupRefusal(store, refused, now = Date.now()) {
  try {
    if (refused) await store?.setItem?.(SIGNUP_REFUSAL_KEY, String(now));
    else await store?.removeItem?.(SIGNUP_REFUSAL_KEY);
  } catch { /* private mode: the Settings switch still works */ }
}
