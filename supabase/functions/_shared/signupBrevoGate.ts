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
 * The host check itself lives in productionOnly.ts, which the feedback
 * functions share: exactly <production ref>.supabase.co, anything else refused.
 */
import { isProductionProject } from './productionOnly.ts';

export function signupBrevoAllowed(supabaseUrl: string | undefined | null): boolean {
  return isProductionProject(supabaseUrl);
}
