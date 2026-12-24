/**
 * The welcome email, sent by notify-signup the moment an account is created.
 * It is the first of the lifecycle emails; the wording lives in
 * apps/web/workers/lifecycle-mail/emails/copy.mjs and Brevo stores it as a
 * template.
 *
 * After a successful send it adds `welcome` to the contact's LIFECYCLE_SENT
 * attribute. That is the same record the daily lifecycle-mail Worker reads, so
 * the Worker never sends a second welcome. If this send fails (Brevo down at
 * signup), nothing is recorded and the Worker's own welcome step sends it on
 * its next run instead.
 *
 * Nothing here may fail the signup webhook. The requests share one short
 * deadline and the function never throws: it returns what happened, and the
 * caller logs it.
 *
 * Off until BREVO_WELCOME_TEMPLATE_ID is set, so deploying this sends nothing.
 *
 * With `unsubscribe` (EMAIL_PREFS_SECRET is set) the send carries the signed
 * Unsubscribe link as the UNSUBSCRIBE_URL template param, and a one-click
 * List-Unsubscribe header (./emailUnsubscribe.js). Without it the send is the
 * same as before 24 Dec 2026, which suits the template Brevo holds until
 * apps/web/workers/lifecycle-mail/scripts/push-templates.mjs pushes the new
 * footer. Set the secret before pushing (docs/ops/gtm-automations.md).
 */
import { UNSUBSCRIBE_PARAM, unsubscribeLinks } from './emailUnsubscribe.js'

const API = 'https://api.brevo.com/v3'
// For all three requests together, not each.
const TIMEOUT_MS = 5000
const STEP = 'welcome'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type SignupWelcomeResult =
  | 'off'
  | 'sent'
  | 'unsubscribed'
  | 'already-sent'
  | 'sent-not-recorded'
  | 'failed'

/** LIFECYCLE_SENT is a comma-separated list of step keys. */
function sentSteps(value: unknown): string[] {
  return typeof value === 'string' ? value.split(',').map((key) => key.trim()).filter(Boolean) : []
}

export async function sendSignupWelcome({
  apiKey,
  templateId,
  email,
  unsubscribe,
  fetchImpl = fetch,
}: {
  apiKey: string | undefined
  templateId: string | undefined
  email: string
  unsubscribe?: { secret: string; functionUrl: string; appUrl: string }
  fetchImpl?: FetchLike
}): Promise<{ result: SignupWelcomeResult; detail?: string }> {
  const id = Number(templateId)
  if (!apiKey || !email || !Number.isInteger(id) || id <= 0) return { result: 'off' }

  const headers = { 'api-key': apiKey.trim(), 'Content-Type': 'application/json', Accept: 'application/json' }
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const call = (method: string, path: string, body?: unknown) =>
    fetchImpl(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })

  let sent = false
  try {
    // An address that unsubscribed before (a waitlist or newsletter reader)
    // gets no lifecycle email. And a webhook delivered twice sends once.
    let already: string[] = []
    const lookup = await call('GET', `/contacts/${encodeURIComponent(email)}`)
    if (lookup.ok) {
      const contact = await lookup.json()
      if (contact?.emailBlacklisted) return { result: 'unsubscribed' }
      already = sentSteps(contact?.attributes?.LIFECYCLE_SENT)
      if (already.includes(STEP)) return { result: 'already-sent' }
    } else {
      await lookup.body?.cancel()
      // 404: the contact sync just before this did not land. Still welcome them.
      if (lookup.status !== 404) return { result: 'failed', detail: `contact lookup ${lookup.status}` }
    }

    const message: Record<string, unknown> = { templateId: id, to: [{ email }], tags: ['lifecycle_welcome'] }
    if (unsubscribe?.secret) {
      const links = await unsubscribeLinks({ ...unsubscribe, email })
      message.params = { [UNSUBSCRIBE_PARAM]: links.pageUrl }
      message.headers = links.headers
    }
    const send = await call('POST', '/smtp/email', message)
    await send.body?.cancel()
    if (!send.ok) return { result: 'failed', detail: `send ${send.status}` }
    sent = true

    const record = await call('POST', '/contacts', {
      email,
      updateEnabled: true,
      attributes: { LIFECYCLE_SENT: [...already, STEP].join(',') },
    })
    await record.body?.cancel()
    return record.ok ? { result: 'sent' } : { result: 'sent-not-recorded', detail: `record ${record.status}` }
  } catch (error) {
    // Status and error name only: never the address.
    return { result: sent ? 'sent-not-recorded' : 'failed', detail: error instanceof Error ? error.name : 'error' }
  }
}
