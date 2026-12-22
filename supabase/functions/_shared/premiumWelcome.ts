/**
 * The Premium welcome email, sent by stripe-webhook when a subscription
 * starts. It is one of the seven lifecycle emails (the other six are timed and
 * sent by the lifecycle-mail Worker); the wording lives in
 * apps/web/workers/lifecycle-mail/emails/copy.mjs and Brevo stores it as a
 * template.
 *
 * It also marks the Brevo contact IS_PREMIUM, which is what makes the Worker
 * skip the emails that sell Premium.
 *
 * Nothing here may fail a billing event. The requests share one short
 * deadline and the function never throws: it returns what happened, and the caller logs it.
 *
 * Off until BREVO_PREMIUM_WELCOME_TEMPLATE_ID is set, so deploying this sends
 * nothing.
 */
const API = 'https://api.brevo.com/v3'
// For all three requests together, not each. The caller is a Stripe webhook
// that has already done its billing work and must still answer in time.
const TIMEOUT_MS = 5000

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type PremiumWelcomeResult =
  | 'off'
  | 'sent'
  | 'unsubscribed'
  | 'already-sent'
  | 'sent-not-recorded'
  | 'failed'

export async function sendPremiumWelcome({
  apiKey,
  templateId,
  email,
  fetchImpl = fetch,
}: {
  apiKey: string | undefined
  templateId: string | undefined
  email: string
  fetchImpl?: FetchLike
}): Promise<{ result: PremiumWelcomeResult; detail?: string }> {
  const id = Number(templateId)
  if (!apiKey || !Number.isInteger(id) || id <= 0) return { result: 'off' }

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
    // An unsubscribed reader gets no lifecycle email, this one included. And
    // someone who resubscribes later is not welcomed twice.
    const lookup = await call('GET', `/contacts/${encodeURIComponent(email)}`)
    if (lookup.ok) {
      const contact = await lookup.json()
      if (contact?.emailBlacklisted) return { result: 'unsubscribed' }
      if (contact?.attributes?.PREMIUM_WELCOME_SENT === true) return { result: 'already-sent' }
    } else {
      await lookup.body?.cancel()
      // 404 is an account Brevo has not heard of yet: still welcome them.
      if (lookup.status !== 404) return { result: 'failed', detail: `contact lookup ${lookup.status}` }
    }

    const send = await call('POST', '/smtp/email', { templateId: id, to: [{ email }], tags: ['lifecycle_premium_welcome'] })
    await send.body?.cancel()
    if (!send.ok) return { result: 'failed', detail: `send ${send.status}` }
    sent = true

    const record = await call('POST', '/contacts', {
      email,
      updateEnabled: true,
      attributes: { IS_PREMIUM: true, PREMIUM_WELCOME_SENT: true },
    })
    await record.body?.cancel()
    return record.ok ? { result: 'sent' } : { result: 'sent-not-recorded', detail: `record ${record.status}` }
  } catch (error) {
    // Status and error name only: never the address.
    return { result: sent ? 'sent-not-recorded' : 'failed', detail: error instanceof Error ? error.name : 'error' }
  }
}
