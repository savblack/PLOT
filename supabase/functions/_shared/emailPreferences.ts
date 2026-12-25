/**
 * What the email-preferences function does with a request, with its two
 * outside effects passed in so supabase/functions/_shared/
 * emailPreferences.test.ts can pin every rule.
 *
 *   GET  ?e&t  -> 302 to the app's /email/unsubscribe page. A GET never
 *                 unsubscribes anyone: mail scanners and link previews open
 *                 links. The page asks once, then POSTs here.
 *   POST ?e&t  -> checks the signature, then turns tips and updates off:
 *                 Brevo's LIFECYCLE_EMAILS attribute (what the lifecycle-mail
 *                 Worker reads) and profiles.lifecycle_emails (what Settings
 *                 shows). This is also the one-click List-Unsubscribe target
 *                 (RFC 8058), which Gmail and Yahoo POST to with the body
 *                 "List-Unsubscribe=One-Click".
 *
 * Only ever turns emails off. It changes nothing else: the digest
 * (marketing_emails), password resets and receipts are untouched.
 */
import { decodeEmailParam, verifyUnsubscribeToken } from './emailUnsubscribe.js'

export type EmailPreferencesDeps = {
  secret: string | undefined
  appUrl: string
  /** Brevo LIFECYCLE_EMAILS = false. Resolves false when Brevo has no such contact. */
  setBrevoOptOut: (email: string) => Promise<boolean>
  /** profiles.lifecycle_emails = false. Resolves false when no account has this address. */
  setProfileOptOut: (email: string) => Promise<boolean>
  log: (message: string) => void
}

export type EmailPreferencesResult =
  | { status: 302; location: string }
  | { status: 200 | 404 | 405 | 500 | 503; body: Record<string, unknown> }

export async function handleEmailPreferences(
  method: string,
  url: URL,
  deps: EmailPreferencesDeps,
): Promise<EmailPreferencesResult> {
  const e = url.searchParams.get('e') ?? ''
  const t = url.searchParams.get('t') ?? ''

  if (method === 'GET') {
    const query = new URLSearchParams({ e, t }).toString()
    return { status: 302, location: `${deps.appUrl.replace(/\/+$/, '')}/email/unsubscribe?${query}` }
  }
  if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } }

  // No secret means no link can be checked. Say so rather than pretend.
  if (!deps.secret) {
    deps.log('EMAIL_PREFS_SECRET is not set, so no unsubscribe link can be checked.')
    return { status: 503, body: { error: 'unavailable' } }
  }

  const email = decodeEmailParam(e)
  if (!email || !(await verifyUnsubscribeToken(deps.secret, email, t))) {
    return { status: 404, body: { error: 'invalid' } }
  }

  // Both, even if one fails: Brevo is what stops the next email, the profile
  // is what Settings shows. profiles-changed would copy the profile to Brevo
  // anyway, but an address with no account (or a missed webhook) would then
  // keep getting emails.
  const [brevo, profile] = await Promise.allSettled([deps.setBrevoOptOut(email), deps.setProfileOptOut(email)])
  for (const [name, outcome] of [['Brevo', brevo], ['profile', profile]] as const) {
    if (outcome.status === 'rejected') {
      const reason = outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)
      deps.log(`Unsubscribe could not update the ${name}: ${reason}`)
    }
  }
  // Brevo is the one that decides whether an email goes out. If it failed,
  // the person must be told to try again, even if the profile saved.
  if (brevo.status === 'rejected') return { status: 500, body: { error: 'failed' } }
  return { status: 200, body: { ok: true } }
}
