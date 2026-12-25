/**
 * notify-signup
 *
 * Triggered by a Supabase Database Webhook on INSERT to auth.users.
 * Upserts the new user into Brevo as a contact and sends the welcome email,
 * both best-effort, and only on the production project: on Staging it does
 * nothing (see _shared/signupBrevoGate.ts).
 *
 * Until 2026-12-22 it also emailed the owner about every signup (through
 * Resend, to SIGNUP_NOTIFY_TO_EMAIL). That email is gone: signups are counted
 * in the weekly report instead (docs/ops/monitoring.md). The name stays
 * because the database webhook calls this function by it. The
 * SIGNUP_NOTIFY_TO_EMAIL secret is no longer read and can be deleted.
 *
 * Fires on the auth.users insert, i.e. the moment someone signs up — for
 * email/password signups this is before they confirm their address. profiles
 * doesn't exist yet at this point (see supabase/functions/profiles-changed
 * for username/first_name/is_premium, which only exist post-onboarding).
 *
 * Optional secrets:
 *   BREVO_API_KEY             - Brevo API key; unset skips the Brevo sync entirely
 *   BREVO_LIST_ID             - Brevo "PLOT App Users" list id
 *   BREVO_MARKETING_LIST_ID   - Brevo "PLOT Marketing Subscribers" list id (opted-in only)
 *   BREVO_WELCOME_TEMPLATE_ID - Brevo template for the welcome email. Unset sends
 *                               no welcome (see _shared/signupWelcome.ts)
 *   EMAIL_PREFS_SECRET        - signs the welcome's Unsubscribe link and
 *                               List-Unsubscribe header (_shared/emailUnsubscribe.js)
 *
 * LIFECYCLE_EMAILS on the contact is set to false when the person ticked
 * "Don't email me tips and updates" at sign-up (raw_user_meta_data.
 * lifecycle_emails), and left alone otherwise (missing means on). The lifecycle-mail Worker reads it. The welcome goes either way.
 */

import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts'
import { upsertBrevoContact } from '../_shared/brevo.ts'
import { sendSignupWelcome } from '../_shared/signupWelcome.ts'
import { signupBrevoAllowed } from '../_shared/signupBrevoGate.ts'
import { adminClient } from '../_shared/supabaseAdmin.ts'
import { reportError } from '../_shared/posthogLog.ts'
import { LIFECYCLE_PREF_ATTRIBUTE } from '../_shared/emailUnsubscribe.js'

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  if (!hasServiceRoleBearer(req)) {
    return new Response('Forbidden', { status: 403 })
  }

  let body: { record?: Record<string, unknown> }
  try {
    body = await req.json()
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  const record = body?.record
  if (!record) {
    return new Response('No record in payload', { status: 400 })
  }

  const userId = record.id ? String(record.id) : ''
  if (!userId) {
    return new Response('User record is missing an id', { status: 400 })
  }

  const email = record.email ? String(record.email) : ''

  // Best-effort Brevo contact sync, never throws. USERNAME/FIRSTNAME aren't knowable yet: profiles
  // doesn't exist until onboarding finishes (see profiles-changed).
  // Production only: a Staging account must never become a Brevo contact or
  // be sent the welcome (see _shared/signupBrevoGate.ts).
  const brevoKey = signupBrevoAllowed(Deno.env.get('SUPABASE_URL')) ? Deno.env.get('BREVO_API_KEY') : undefined
  const brevoListId = Deno.env.get('BREVO_LIST_ID')
  const brevoMarketingListId = Deno.env.get('BREVO_MARKETING_LIST_ID')
  if (brevoKey && brevoListId && email) {
    try {
      const { data: subscriber } = await adminClient()
        .from('marketing_subscribers')
        .select('status')
        .eq('email', email.toLowerCase())
        .maybeSingle()
      const optedIn = subscriber?.status === 'active'
      const listIds = [Number(brevoListId)]
      if (optedIn && brevoMarketingListId) listIds.push(Number(brevoMarketingListId))

      // Brevo's "date" attribute type expects YYYY-MM-DD; anything else is
      // silently dropped, not stored wrong, but keep this consistent with
      // the backfill script's SIGNUP_DATE format regardless.
      const signupDate = record.created_at ? String(record.created_at).slice(0, 10) : undefined
      // The sign-up choice. Only an explicit false turns tips off, the same
      // rule as the profiles trigger (20261224150000). Only false is ever
      // written: a missing attribute already means on, and writing true here
      // could land after a Google or Apple sign-up's "no" (saved a moment
      // later through profiles-changed) and undo it.
      const metadata = record.raw_user_meta_data as Record<string, unknown> | null | undefined
      const noTips = metadata?.lifecycle_emails === false || metadata?.lifecycle_emails === 'false'

      await upsertBrevoContact({
        apiKey: brevoKey,
        email,
        attributes: { SIGNUP_DATE: signupDate, IS_PREMIUM: false, OPT_IN: optedIn, ...(noTips ? { [LIFECYCLE_PREF_ATTRIBUTE]: false } : {}) },
        listIds,
      })
    } catch (error) {
      // A 401 is a dead BREVO_API_KEY. The trigger is still running.
      reportError('notify-signup', 'Failed to sync signup to Brevo:', error instanceof Error ? error.message : error)
    }
  }

  // The welcome email, best-effort and after the contact sync so the contact
  // it records on exists. sendSignupWelcome never throws and has its own
  // deadline. If it fails, the daily lifecycle-mail Worker sends the welcome.
  if (brevoKey && email && Deno.env.get('BREVO_WELCOME_TEMPLATE_ID')) {
    try {
      const prefsSecret = Deno.env.get('EMAIL_PREFS_SECRET')
      const outcome = await sendSignupWelcome({
        apiKey: brevoKey,
        templateId: Deno.env.get('BREVO_WELCOME_TEMPLATE_ID'),
        email,
        unsubscribe: prefsSecret
          ? {
            secret: prefsSecret,
            functionUrl: `${Deno.env.get('SUPABASE_URL')}/functions/v1/email-preferences`,
            appUrl: Deno.env.get('APP_URL') || 'https://app.theplot.tv',
          }
          : undefined,
      })
      if (outcome.result === 'failed' || outcome.result === 'sent-not-recorded') {
        reportError('notify-signup', `Welcome email ${outcome.result}:`, outcome.detail ?? '', { userId })
      }
    } catch (error) {
      reportError('notify-signup', 'Welcome email failed:', error instanceof Error ? error.message : error, { userId })
    }
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
