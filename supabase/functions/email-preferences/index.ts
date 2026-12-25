/**
 * email-preferences
 *
 * The Unsubscribe link in every lifecycle email (the welcome, then day 2 to
 * day 30), and the one-click List-Unsubscribe header beside it. The rules are
 * in ../_shared/emailPreferences.ts; the signed link is made by
 * ../_shared/emailUnsubscribe.js, which the lifecycle-mail Worker and
 * notify-signup also import.
 *
 *   GET  ?e&t -> 302 to app.theplot.tv/email/unsubscribe (asks once)
 *   POST ?e&t -> tips and updates off: Brevo LIFECYCLE_EMAILS = false and
 *                profiles.lifecycle_emails = false. JSON answer.
 *
 * Public: verify_jwt = false in supabase/config.toml. The signature is the
 * authority, so no session is needed and nobody can unsubscribe an address
 * they have not received a Plot email at.
 *
 * Required secrets:
 *   EMAIL_PREFS_SECRET - the key the links are signed with. The same value
 *                        goes on the lifecycle-mail Worker (wrangler secret).
 *                        Unset: every POST answers 503 and changes nothing.
 *   BREVO_API_KEY      - the existing project secret
 * Optional:
 *   APP_URL            - where a GET is sent; https://app.theplot.tv by default
 */
import { handleEmailPreferences } from '../_shared/emailPreferences.ts'
import { LIFECYCLE_PREF_ATTRIBUTE } from '../_shared/emailUnsubscribe.js'
import { adminClient } from '../_shared/supabaseAdmin.ts'
import { reportError } from '../_shared/posthogLog.ts'

const ALLOWED_ORIGINS = /^https:\/\/([a-z0-9-]+\.)?theplot\.tv$|^https:\/\/[a-z0-9-]+\.plot-5wr\.pages\.dev$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.test(origin) ? origin : 'https://app.theplot.tv',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  }
}

/** PUT, not the shared upsert: an address Brevo does not know is not added. */
async function setBrevoOptOut(email: string): Promise<boolean> {
  const apiKey = Deno.env.get('BREVO_API_KEY')
  if (!apiKey) throw new Error('BREVO_API_KEY is not set')
  const res = await fetch(`https://api.brevo.com/v3/contacts/${encodeURIComponent(email)}`, {
    method: 'PUT',
    headers: { 'api-key': apiKey.trim(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ attributes: { [LIFECYCLE_PREF_ATTRIBUTE]: false } }),
    signal: AbortSignal.timeout(5000),
  })
  await res.body?.cancel()
  if (res.status === 404) return false
  // Status only: Brevo can echo the address back in its body.
  if (!res.ok) throw new Error(`Brevo PUT /contacts answered ${res.status}`)
  return true
}

async function setProfileOptOut(email: string): Promise<boolean> {
  // Not in the generated Database types until the next gen:db-types.
  // deno-lint-ignore no-explicit-any
  const client = adminClient() as any
  const { data, error } = await client.rpc('unsubscribe_lifecycle_emails', { p_email: email })
  if (error) throw new Error(error.message)
  return data === true
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) })

  const result = await handleEmailPreferences(req.method, new URL(req.url), {
    secret: Deno.env.get('EMAIL_PREFS_SECRET'),
    appUrl: Deno.env.get('APP_URL') || 'https://app.theplot.tv',
    setBrevoOptOut,
    setProfileOptOut,
    log: (message) => reportError('email-preferences', message),
  })

  if (result.status === 302) {
    return new Response(null, { status: 302, headers: { ...cors(origin), Location: result.location } })
  }
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...cors(origin), 'Content-Type': 'application/json' },
  })
})
