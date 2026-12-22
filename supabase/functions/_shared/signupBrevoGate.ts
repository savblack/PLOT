/**
 * Whether notify-signup may touch Brevo for a new account: only on the
 * production project.
 *
 * WHY: until 2026-12-22 notify-signup returned early, before its Brevo step,
 * whenever the owner's per-signup email was not configured (RESEND_API_KEY or
 * SIGNUP_NOTIFY_TO_EMAIL unset). That email is gone, and with it the early
 * return, which may have been the only thing keeping Staging accounts out of
 * Brevo. Staging accounts are testers and throwaway logins: they must never
 * become Brevo contacts or be sent the welcome email. This makes that rule
 * explicit instead of a side effect of an unrelated secret, and it holds even
 * if someone sets BREVO_API_KEY on Staging.
 *
 * The host must be exactly <production ref>.supabase.co. Anything else
 * (Staging, a local stack, an unset or unreadable URL) is refused.
 */
import { PRODUCTION_PROJECT_REF } from './signupBypass.ts';

export function signupBrevoAllowed(supabaseUrl: string | undefined | null): boolean {
  if (!supabaseUrl) return false;
  try {
    return new URL(supabaseUrl).hostname === `${PRODUCTION_PROJECT_REF}.supabase.co`;
  } catch {
    return false;
  }
}
