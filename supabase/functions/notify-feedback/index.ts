/**
 * notify-feedback: email the owner each in-app submission and add it to Linear
 * as an issue (team SUH, project Plot; ids in _shared/linearConfig.js). The
 * email is one per piece of feedback, subject
 * "Plot Feedback: <the start of what they wrote>", built by
 * _shared/feedbackEmail.js (docs/ops/monitoring.md). It names the person
 * (username and email) so she can reply; the Linear issue stays anonymised.
 * Both say where it was sent from (_shared/feedbackDevice.js).
 * A Linear failure never prevents the email. A submission that could not be
 * filed keeps `linear_sync_error` on its feedback row, which is what the
 * backfill below retries (a retry files the issue and sends no second email).
 * Backfill accepts {"backfill":true,"limit":25} from a service-role caller.
 * Linear is only written to from the production project
 * (_shared/productionOnly.ts): test feedback on Staging is emailed, not filed.
 * Required secrets: LINEAR_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * RESEND_API_KEY enables the email.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { feedbackIssue, fileIntakeIssue, findIntakeIssue } from '../_shared/linearIntake.js'
import { isProductionProject } from '../_shared/productionOnly.ts'
import { sentFromLine } from '../_shared/feedbackDevice.js'
import { attachmentPathsFrom, signedFeedbackUrl } from '../_shared/feedbackAttachments.ts'

// Db is the *default* instantiation
// (SupabaseClient<unknown, …, never, never>), so every row came back
// `never` and the real client was not even assignable to it. Bind it to
// the schema instead.
type Db = SupabaseClient
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { reportError } from '../_shared/posthogLog.ts'
import { feedbackEmail } from '../_shared/feedbackEmail.js'

// The owner's own mailbox, deliberately direct rather than the branded
// feedback@theplot.tv. That address is a Cloudflare Email Routing alias, so it
// adds a forwarding hop that fails silently when the destination is
// unverified. FROM_EMAIL stays on theplot.tv: Resend only sends from a
// verified domain.
const TO_EMAIL = 'sav.black@outlook.com'
const FROM_EMAIL = 'Plot Feedback <feedback@theplot.tv>'

// Backfill caps. A retry run walks rows one at a time against a rate-limited
// key, so the ceiling keeps one invocation inside the function timeout.
const BACKFILL_DEFAULT_LIMIT = 25
const BACKFILL_MAX_LIMIT = 100
const FEEDBACK_TYPE_LABELS: Record<string, string> = {
  bug: 'Bug report',
  feature: 'Feature request',
  general: 'General feedback',
}

function feedbackTypeLabel(type: string) {
  return FEEDBACK_TYPE_LABELS[type] || FEEDBACK_TYPE_LABELS.general
}

async function updateFeedbackSyncState(
  supabaseAdmin: Db,
  feedbackId: string,
  updates: Record<string, unknown>,
) {
  const { error } = await supabaseAdmin
    .from('feedback')
    .update(updates)
    .eq('id', feedbackId)

  if (error) {
    throw new Error(`Failed to update feedback sync state: ${error.message}`)
  }
}

async function archiveAttachments(supabaseAdmin: Db, feedbackId: string, attachments: unknown) {
  const sourcePaths = attachmentPathsFrom(attachments)
  if (sourcePaths.length === 0) return []

  const archivedUrls: string[] = []

  for (const [index, sourcePath] of sourcePaths.entries()) {
    const extIndex = sourcePath.lastIndexOf('.')
    const ext = extIndex >= 0 ? sourcePath.slice(extIndex) : ''
    // Renaming this prefix would leave every existing archive unreachable from
    // its issue, and a retry could not rebuild them: for a reporter who has
    // since deleted their account the archived copy is all that is left, the
    // source is gone. It survived the detour through GitHub for that reason.
    const archivedPath = `linear-archive/${feedbackId}/${index + 1}${ext}`

    const { error } = await supabaseAdmin
      .storage
      .from('feedback-attachments')
      .copy(sourcePath, archivedPath)

    if (error && !String(error.message || '').toLowerCase().includes('already exists')) {
      throw new Error(`Failed to archive feedback attachment: ${error.message}`)
    }

    // The bucket is private. A /object/public URL 403s, so the Linear issue
    // gets a signed URL for the archived copy. The bucket stays private: the
    // link works for one year for whoever holds it, and it is only ever put
    // in the private Linear workspace. The path check in attachmentPathsFrom
    // is what stops a crafted attachment string from being copied.
    archivedUrls.push(await signedFeedbackUrl(supabaseAdmin, archivedPath))
  }

  return archivedUrls
}

/** The sender's username, for the email only. Never throws: the email still goes without it. */
async function usernameFor(supabaseAdmin: Db, userId: string | null) {
  if (!userId) return null
  try {
    const { data } = await supabaseAdmin.from('profiles').select('username').eq('id', userId).maybeSingle()
    return typeof data?.username === 'string' && data.username.trim() ? data.username.trim() : null
  } catch {
    return null
  }
}

/**
 * The owner's email for one piece of feedback. Does not throw: a Resend outage
 * must not turn a filed submission into a 500.
 */
async function sendFeedbackEmail(resendKey: string, parts: Parameters<typeof feedbackEmail>[0]) {
  const { subject, html, text } = feedbackEmail(parts)
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM_EMAIL, to: [TO_EMAIL], subject, html, text }),
    })
    if (!res.ok) {
      // Resend validation errors can echo feedback text. Log only the status.
      reportError('notify-feedback', 'Resend error:', res.status)
      return false
    }
    return true
  } catch {
    reportError('notify-feedback', 'Resend request failed')
    return false
  }
}

type Issue = { id: string, url: string }
type FileResult =
  | { ok: true, issue: Issue }
  | { ok: false, error: string, issueUrl?: string }

const FEEDBACK_COLUMNS = 'id, type, message, created_at, attachments, user_id, user_email, platform, device_class, os, browser, app_version, screen'

async function fileFeedbackInLinear(supabaseAdmin: Db, apiKey: string, row: Record<string, unknown>): Promise<FileResult> {
  const feedbackId = String(row.id)
  let issue: Issue | null = null
  try {
    // Look before archiving: a retry of a row that was already filed must
    // not copy its screenshots a second time.
    issue = await findIntakeIssue(apiKey, feedbackId)
    if (!issue) {
      const screenshotLinks = await archiveAttachments(supabaseAdmin, feedbackId, row.attachments)
      issue = await fileIntakeIssue(apiKey, feedbackIssue({
        row,
        screenshots: attachmentPathsFrom(row.attachments).length,
        screenshotLinks,
      }))
    }
    if (!issue) throw new Error('Linear returned no issue')
    await updateFeedbackSyncState(supabaseAdmin, feedbackId, {
      linear_issue_id: issue.id,
      linear_issue_url: issue.url,
      linear_synced_at: new Date().toISOString(),
      linear_sync_error: null,
    })
    return { ok: true, issue }
  } catch (error) {
    // API errors can echo the submitted text. Keep PII out of logs and sync state.
    const message = error instanceof Error && error.message.startsWith('Failed to update feedback sync state:')
      ? 'Could not save the Linear issue link on the feedback row'
      : 'Could not add feedback to Linear'
    reportError('notify-feedback', message, { feedbackId })
    try {
      await updateFeedbackSyncState(supabaseAdmin, feedbackId, { linear_sync_error: message })
    } catch { /* Already logged above. The lookup by id makes the next retry safe. */ }
    return { ok: false, error: message, issueUrl: issue?.url }
  }
}

async function retryFailedFilings(supabaseAdmin: Db, apiKey: string, limit: number) {
  // Rows that were never filed anywhere and recorded a failure. The notion_*
  // and github_* columns are where feedback was filed before Linear: a row
  // that reached either is done, and one that failed there is retried here.
  const { data, error } = await supabaseAdmin.from('feedback')
    .select(FEEDBACK_COLUMNS)
    .is('notion_page_id', null)
    .is('linear_issue_id', null)
    .is('github_issue_number', null)
    .or('notion_sync_error.not.is.null,linear_sync_error.not.is.null,github_sync_error.not.is.null')
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) return { ok: false, error: 'Feedback retry query failed', attempted: 0, synced: 0, failed: 0 }
  const results = []
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const result = await fileFeedbackInLinear(supabaseAdmin, apiKey, row)
    results.push({ feedbackId: row.id, ok: result.ok })
  }
  const synced = results.filter((entry) => entry.ok).length
  return { ok: synced === results.length, attempted: results.length, synced, failed: results.length - synced, results }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!hasServiceRoleBearer(req)) return new Response('Forbidden', { status: 403 })

  let body: { record?: Record<string, unknown>, backfill?: unknown, limit?: unknown }
  try { body = await req.json() } catch { return new Response('Invalid JSON', { status: 400 }) }

  const apiKey = Deno.env.get('LINEAR_API_KEY') || ''
  // Only the live project files in Linear. On Staging the email still goes
  // (as it did before), and says no issue was made.
  const production = isProductionProject(Deno.env.get('SUPABASE_URL'))
  const configured = Boolean(apiKey)
  const notConfiguredMessage = 'Linear is not configured for feedback (LINEAR_API_KEY is not set).'
  const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey())

  if (body?.backfill) {
    if (!production) return Response.json({ ok: true, skipped: 'not-production' })
    if (!configured) return Response.json({ ok: false, error: notConfiguredMessage })
    const requestedLimit = Number(body.limit)
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.floor(requestedLimit), BACKFILL_MAX_LIMIT) : BACKFILL_DEFAULT_LIMIT
    return Response.json(await retryFailedFilings(supabaseAdmin, apiKey, limit))
  }

  const record = body?.record
  if (!record) return new Response('No record in payload', { status: 400 })
  const feedbackId = record.id ? String(record.id) : ''
  if (!feedbackId) return new Response('Feedback record is missing an id', { status: 400 })
  if (record.notion_page_id || record.linear_issue_id || record.github_issue_number) {
    return Response.json({ ok: true, skipped: 'already-synced' })
  }

  const type = String(record.type ?? 'general')
  const message = String(record.message ?? '')
  const userId = record.user_id ? String(record.user_id) : null
  const userEmail = record.user_email ? String(record.user_email) : null
  let filed: FileResult | null = null
  if (production && configured) {
    filed = await fileFeedbackInLinear(supabaseAdmin, apiKey, record)
  } else if (production) {
    filed = { ok: false, error: notConfiguredMessage }
    try { await updateFeedbackSyncState(supabaseAdmin, feedbackId, { linear_sync_error: notConfiguredMessage }) }
    catch { reportError('notify-feedback', 'Could not record feedback Linear configuration error', { feedbackId }) }
  }

  // The email is independent of the Linear write.
  const resendKey = Deno.env.get('RESEND_API_KEY')
  const issueUrl = filed ? (filed.ok ? filed.issue.url : filed.issueUrl ?? null) : null
  const emailed = resendKey ? await sendFeedbackEmail(resendKey, {
    kind: feedbackTypeLabel(type),
    message,
    signedIn: Boolean(userId),
    username: await usernameFor(supabaseAdmin, userId),
    email: userEmail,
    sentFrom: sentFromLine(record),
    attachments: attachmentPathsFrom(record.attachments).length,
    issueUrl,
    linearFailed: Boolean(filed && !filed.ok),
    linearSkipped: !production,
    feedbackId,
  }) : false
  if (!resendKey) reportError('notify-feedback', 'RESEND_API_KEY is not set; no feedback email was sent', { feedbackId })

  if (!filed) return Response.json({ ok: true, emailed, skipped: 'not-production' })
  return Response.json({
    ok: filed.ok, emailed,
    ...(filed.ok ? { issueUrl: filed.issue.url } : { error: filed.error, ...(filed.issueUrl ? { issueUrl: filed.issueUrl } : {}) }),
  }, { status: filed.ok || !configured ? 200 : 500 })
})
