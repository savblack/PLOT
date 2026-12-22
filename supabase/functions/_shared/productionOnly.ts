/**
 * Whether this edge function is running on the production project.
 *
 * Used to keep test data from Staging out of the outside services that hold
 * real records: Brevo contacts (signupBrevoGate.ts) and Linear issues
 * (notify-feedback, notify-report). Staging accounts are testers and throwaway
 * logins, and a secret set on Staging by mistake must not be enough to start
 * filing their feedback next to real people's.
 *
 * The host must be exactly <production ref>.supabase.co. Anything else
 * (Staging, a local stack, an unset or unreadable URL) is refused.
 */
import { PRODUCTION_PROJECT_REF } from './signupBypass.ts';

export function isProductionProject(supabaseUrl: string | undefined | null): boolean {
  if (!supabaseUrl) return false;
  try {
    return new URL(supabaseUrl).hostname === `${PRODUCTION_PROJECT_REF}.supabase.co`;
  } catch {
    return false;
  }
}
