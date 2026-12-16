// Double opt-in for the iPhone app waitlist (newsletter-subscribe,
// `list: 'mobile-app'`). Same promise as the digest's (newsletterConfirm.ts):
// an address is only added once its owner opens the emailed link and presses
// Confirm. Found in the 2026-12-14 audit: a single unauthenticated POST put any
// address in app_waitlist and on the Brevo waitlist list, so a third party
// could sign someone up for the launch email.
//
// Where the pending signup lives. The digest keeps a 'pending' row in
// marketing_subscribers. app_waitlist has no status or token column, and its
// rows are all treated as "email this address at launch", so a pending row
// there would be mailed. Borrowing marketing_subscribers does not work either:
// its email is unique and its status belongs to the digest, so a digest
// subscriber could not also be pending for the waitlist. So nothing is stored
// until confirmation: the link itself carries the signup (address, source,
// time), sealed with AES-GCM under a key derived from the service key. Nobody
// can read or forge one without that key, and an unconfirmed address leaves no
// row anywhere. No schema change, no new secret.
//
// Confirming twice is harmless: app_waitlist.email is unique and the write
// ignores duplicates.

import { CONFIRM_TTL_MS } from './newsletterConfirm.ts'

const PREFIX = 'w.'
const KEY_LABEL = 'plot:waitlist-confirm:v1:'
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export type WaitlistSignup = { email: string, source: string }
export type OpenedWaitlistToken =
  | ({ state: 'ok' } & WaitlistSignup)
  | { state: 'invalid' }
  | { state: 'expired' }

/** Digest tokens are 48 hex characters, so the prefix can never collide with one. */
export function isWaitlistToken(token: string): boolean {
  return token.startsWith(PREFIX)
}

async function sealKey(secret: string) {
  if (!secret) throw new Error('waitlist confirm key is not configured')
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(KEY_LABEL + secret))
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** The token for the confirmation link. `secret` is the service key. */
export async function sealWaitlistToken(secret: string, signup: WaitlistSignup, now = Date.now()): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const payload = encoder.encode(JSON.stringify({ e: signup.email, s: signup.source, t: now }))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(secret), payload))
  const out = new Uint8Array(iv.length + sealed.length)
  out.set(iv)
  out.set(sealed, iv.length)
  return PREFIX + toBase64Url(out)
}

/** Read a token back. Anything altered, truncated or sealed under another key is 'invalid'. */
export async function openWaitlistToken(secret: string, token: string, now = Date.now()): Promise<OpenedWaitlistToken> {
  if (!isWaitlistToken(token) || token.length > 1024) return { state: 'invalid' }
  try {
    const bytes = fromBase64Url(token.slice(PREFIX.length))
    if (bytes.length <= 12 + 16) return { state: 'invalid' }
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) }, await sealKey(secret), bytes.slice(12),
    )
    const data = JSON.parse(decoder.decode(opened)) as { e?: unknown, s?: unknown, t?: unknown }
    if (typeof data.e !== 'string' || !data.e || typeof data.s !== 'string' || typeof data.t !== 'number') return { state: 'invalid' }
    if (!Number.isFinite(data.t) || data.t > now + 60_000) return { state: 'invalid' }
    if (now - data.t >= CONFIRM_TTL_MS) return { state: 'expired' }
    return { state: 'ok', email: data.e, source: data.s }
  } catch {
    return { state: 'invalid' }
  }
}

/**
 * The key for the one-email-an-hour gate on an address. The limiter table
 * (auth_fail_attempts) stores this, not the address: an unconfirmed address
 * must not be kept anywhere.
 */
export async function waitlistAddressKey(email: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(`plot:waitlist:${email}`))
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Same page as the digest's link. `list=app` only picks the wording the page
 * shows before the button is pressed; the token alone decides what happens.
 */
export function waitlistConfirmUrl(appOrigin: string, token: string): string {
  const url = new URL('/newsletter/confirm', appOrigin.replace(/\/+$/, '') + '/')
  url.searchParams.set('token', token)
  url.searchParams.set('list', 'app')
  return url.toString()
}

// Plain text on purpose, like confirmMail: link tracking would rewrite the URL
// in an HTML body.
export function waitlistConfirmMail(link: string): { subject: string, text: string } {
  return {
    subject: 'Confirm your spot on the Plot app waitlist',
    text: [
      'Someone, hopefully you, asked us to email this address when the Plot iPhone app is ready.',
      '',
      'To get that email, confirm here:',
      '',
      link,
      '',
      'If this was not you, ignore this email and you will not be added to the list.',
    ].join('\n'),
  }
}
