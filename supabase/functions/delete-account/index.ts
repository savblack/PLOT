import { createClient } from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@22.6.0'
import { removeAvatarObjects, runAccountCleanup } from './cleanup.js'
import { stopAccountBilling } from './billingCleanup.js'
import { deleteBrevoContact } from '../_shared/brevo.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { attachmentPathsFrom } from '../_shared/feedbackAttachments.ts'
import { reportError } from '../_shared/posthogLog.ts'

// The web app calls this from app.theplot.tv, a different origin, so a browser
// first sends an OPTIONS preflight and then reads these headers on the answer.
// This function had neither until 2026-11-16: the preflight got the 401 below,
// the browser never sent the POST, and deleting an account from web failed with
// "Failed to fetch" every time (#1711). The iPhone app sends no preflight and
// was unaffected. Every response must carry them, errors included, or the
// browser hides the error message from the app.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const JSON_HEADERS = { ...CORS_HEADERS, 'Content-Type': 'application/json' }

function jsonError(message: string, status = 500, extra: Record<string, unknown> = {}) {
  return new Response(JSON.stringify({ error: message, ...extra }), {
    status,
    headers: JSON_HEADERS,
  })
}

// A deletion that stops partway answers 500 and leaves the account in place.
// Report the step and the error's message so the backend error alert sees it:
// until 2026-11-16 only the billing and Brevo failures were reported, and a
// missing table failed every deletion on Staging with nothing recorded (#1711).
function failedStep(step: string, message: string, extra: Record<string, unknown> = {}) {
  reportError('delete-account', `delete-account: ${step} failed:`, message)
  return jsonError(message, 500, extra)
}

// deno-lint-ignore no-explicit-any
async function removeImportUploads(client: { storage: { from: (bucket: string) => any } }, userId: string): Promise<string | null> {
  const bucket = client.storage.from('import-uploads')
  const { data: folders, error } = await bucket.list(userId, { limit: 1000 })
  if (error) return error.message || 'Failed to list import files.'
  const paths: string[] = []
  for (const folder of (folders ?? []) as { name: string }[]) {
    const { data: files, error: listError } = await bucket.list(`${userId}/${folder.name}`, { limit: 1000 })
    if (listError) return listError.message || 'Failed to list import files.'
    for (const file of (files ?? []) as { name: string }[]) paths.push(`${userId}/${folder.name}/${file.name}`)
  }
  if (!paths.length) return null
  const { error: removeError } = await bucket.remove(paths)
  return removeError ? (removeError.message || 'Failed to delete import files.') : null
}

async function handleRequest(req: Request): Promise<Response> {
  // Browsers send the preflight without a bearer token. It deletes nothing:
  // the POST below still needs a verified user and the typed phrase.
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (req.method !== 'POST') return jsonError('Method not allowed', 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return jsonError('Unauthorized', 401)

  // Client with user context (RLS enforced)
  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  )

  const { data: { user }, error: authError } = await supabaseClient.auth.getUser()
  if (authError || !user) {
    // The token is valid JWT but the user no longer exists in auth. This
    // happens on a retry after the first attempt already deleted the account
    // (the auth row is gone but the client still holds the old token). Treat
    // it as success so the caller can finish signing out instead of showing a
    // scary "Unauthorized" error on what is effectively a completed deletion.
    // GoTrue answers a token for a deleted user with code `user_not_found`
    // ("User from sub claim in JWT does not exist", status 403 or 404).
    const authMessage = authError?.message?.toLowerCase() ?? ''
    const isUserGone = (authError as { code?: string } | null)?.code === 'user_not_found'
      || authMessage.includes('user not found')
      || authMessage.includes('does not exist')
      || authError?.status === 404
    if (isUserGone) {
      return new Response(JSON.stringify({ success: true, already_deleted: true }), {
        headers: JSON_HEADERS,
      })
    }
    return jsonError('Unauthorized', 401)
  }

  // A guessed/typed phrase alone doesn't verify identity — a valid bearer
  // token already does that. This guards against a misclick or a UI bug
  // triggering deletion without the user having actually typed to confirm,
  // enforced server-side so it can't be skipped by calling the API directly.
  let confirmationPhrase = ''
  try {
    const body = await req.json()
    confirmationPhrase = String(body?.confirmationPhrase || '')
  } catch { /* missing/invalid body falls through to the check below */ }
  if (confirmationPhrase.trim().toLowerCase() !== 'delete account') {
    return jsonError('Type "delete account" to confirm.', 400)
  }

  const userId = user.id

  // The user token establishes identity. The service role can read and delete
  // account rows that have no user-facing SELECT or DELETE policy.
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    serviceKey()
  )

  const { data: feedbackRows, error: feedbackError } = await supabaseAdmin
    .from('feedback')
    .select('attachments')
    .eq('user_id', userId)

  if (feedbackError) return failedStep('feedback attachment lookup', feedbackError.message || 'Failed to load feedback attachments.')

  const attachmentPaths = (feedbackRows ?? [])
    .flatMap((row) => attachmentPathsFrom(row.attachments))
    .filter(Boolean)

  if (attachmentPaths.length > 0) {
    // Delete through the caller's authenticated client so Storage RLS verifies
    // object ownership. A service-role delete would turn a caller-controlled
    // URL in their feedback row into authority over somebody else's object.
    const { error: storageError } = await supabaseClient.storage.from('feedback-attachments').remove(attachmentPaths)
    if (storageError) return failedStep('feedback attachment removal', storageError.message || 'Failed to delete feedback attachments.')
  }

  // Background-import files (uploads still queued, review leftovers) live at
  // import-uploads/<user id>/<job id>/. The folder is the caller's own, and the
  // owner delete policy applies through their client.
  const importFilesError = await removeImportUploads(supabaseClient, userId)
  if (importFilesError) return failedStep('import file removal', importFilesError)

  const avatarError = await removeAvatarObjects(supabaseAdmin, userId)
  if (avatarError) return failedStep('profile photo removal', avatarError.message || 'Failed to delete profile photos.')

  // Billing stops after every storage step that can fail, so a failed attempt
  // never leaves a live account whose subscription is already canceled.
  try {
    await stopAccountBilling(supabaseAdmin, () => new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
      httpClient: Stripe.createFetchHttpClient(),
    }), userId)
  } catch (error) {
    reportError('delete-account', 'delete-account: billing cleanup failed:', error instanceof Error ? error.message : error)
    // The code lets the app show its own explanation (deleteAccountRefusalMessage
    // in packages/core/deleteAccount.js) instead of this sentence.
    return jsonError('Could not stop account billing. Please try again.', 503, { code: 'billing_cancel_failed' })
  }

  const cleanupError = await runAccountCleanup(supabaseAdmin, userId)
  if (cleanupError) {
    return failedStep(
      `cleanup of ${cleanupError.table}`,
      cleanupError.error?.message || `Failed to delete rows from ${cleanupError.table}.`,
      { table: cleanupError.table },
    )
  }

  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId)
  if (deleteError) return failedStep('auth user removal', deleteError.message)

  // Best-effort — the account is already gone either way, this just keeps a
  // deleted user's PII from lingering in the Brevo contact list.
  const brevoKey = Deno.env.get('BREVO_API_KEY')
  if (brevoKey && user.email) {
    try {
      await deleteBrevoContact({ apiKey: brevoKey, email: user.email })
    } catch (error) {
      reportError('delete-account', 'Failed to delete Brevo contact:', error instanceof Error ? error.message : error)
    }
  }

  return new Response(JSON.stringify({ success: true }), {
    headers: JSON_HEADERS,
  })
}

Deno.serve(async (req) => {
  try {
    return await handleRequest(req)
  } catch (error) {
    // Catch-all so an uncaught throw still returns CORS headers and a JSON
    // body instead of a bare 500 that the browser hides as "Failed to fetch".
    reportError('delete-account', 'delete-account: unhandled error:', error instanceof Error ? error.message : error)
    return jsonError('An unexpected error occurred. Please try again.', 500)
  }
})
