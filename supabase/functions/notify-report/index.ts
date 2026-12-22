/**
 * notify-report: send the urgent email for each abuse report and add it to
 * Linear as an issue (team SUH, project Plot; ids in _shared/linearConfig.js).
 * An abuse report is on the short list of things that email the owner straight
 * away (docs/ops/monitoring.md): the App Store requires reports to be acted on
 * within 24 hours. The email is built by _shared/urgentEmail.js, the same
 * module the Workers and workflows use, and is independent of Linear. Backfill
 * accepts {"backfill":true,"limit":25} from a service-role caller.
 * Linear is only written to from the production project
 * (_shared/productionOnly.ts): a test report on Staging is emailed, not filed.
 * Required secrets: LINEAR_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * RESEND_API_KEY enables the email alert.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { fileIntakeIssue, reportIssue } from '../_shared/linearIntake.js'
import { isProductionProject } from '../_shared/productionOnly.ts'
import { sentFromLine } from '../_shared/feedbackDevice.js'
import { reportError } from '../_shared/posthogLog.ts'
import { sendUrgentEmail } from '../_shared/urgentEmail.js'

const TO_EMAIL = 'sav.black@outlook.com'
const FROM_EMAIL = 'Plot Reports <feedback@theplot.tv>'
const BACKFILL_DEFAULT_LIMIT = 25
const BACKFILL_MAX_LIMIT = 100

const REASON_LABELS: Record<string, string> = {
  harassment: 'Harassment or bullying',
  hate: 'Hate or discrimination',
  sexual: 'Sexual content',
  impersonation: 'Impersonation',
  spam: 'Spam',
  other: 'Other',
}
const SURFACE_LABELS: Record<string, string> = {
  profile: 'Public profile',
  follow_request: 'Follow request',
  search_result: 'Search result',
  suggested_user: 'Suggested user',
}

type ReportRow = {
  id: string
  reporter_id: string | null
  reported_id: string
  surface: string
  reason: string
  detail: string | null
  created_at: string
  // Where it was sent from, saved by the app without asking (clientContext.js).
  platform?: string | null
  device_class?: string | null
  os?: string | null
  browser?: string | null
  app_version?: string | null
  notion_page_id?: string | null
  linear_issue_id?: string | null
}

const reportsTable = (db: SupabaseClient) => db.from('reports')
const label = (map: Record<string, string>, key: string) => map[key] ?? key
async function updateSyncState(db: SupabaseClient, reportId: string, updates: Record<string, unknown>) {
  const { error } = await reportsTable(db).update(updates).eq('id', reportId)
  if (error) throw new Error('Could not update report sync state')
}

/** How the email describes what happened to the report in Linear. */
type Filing = 'filed' | 'failed' | 'not-production'

async function sendReportEmail(resendKey: string, report: ReportRow, issueUrl: string | null, filing: Filing, syncError: string | null) {
  const reason = label(REASON_LABELS, report.reason)
  const detail = report.detail?.trim()
  const sentFrom = sentFromLine(report)
  // The reporter's own words are shown, capped, because she needs them to
  // decide. Ids go in the small print: they mean nothing to the reader.
  const said = detail ? ` They wrote: "${detail.length > 600 ? `${detail.slice(0, 600)}...` : detail}"` : ' They gave no further detail.'
  const automatic = {
    filed: 'The report was added to Linear. Nothing was done to the reported account.',
    failed: 'Nothing was done to the reported account. Adding the report to Linear failed, so this email and the database are the only records.',
    'not-production': 'Nothing was done to the reported account. This came from the test copy of Plot, so no Linear issue was made for it.',
  }[filing]
  const result = await sendUrgentEmail({ apiKey: resendKey, from: FROM_EMAIL, to: TO_EMAIL }, {
    headline: `someone reported another person (${reason.toLowerCase()})`,
    happened: `A person using Plot reported another account for: ${reason}. It was reported from: ${label(SURFACE_LABELS, report.surface)}.${said}`,
    users: 'One person asked for help. Nobody else is affected, and nothing is broken.',
    automatic,
    todo: `Read the report and act on it within 24 hours (an App Store rule): decide whether to remove the content or the account, and note what you did${issueUrl ? ' on the Linear issue' : ''}.`,
    detail: `Report ${report.id}. Reported user ${report.reported_id}. Reported by ${report.reporter_id ?? 'a deleted account'}.${sentFrom ? ` Sent from: ${sentFrom}.` : ''}${syncError ? ` Linear: ${syncError}.` : ''}`,
    link: issueUrl ?? undefined,
    linkLabel: 'Open in Linear',
  })
  if (!result.sent) reportError('notify-report', 'Report email was not sent:', result.error ?? 'unknown')
  return result.sent
}
async function fileInLinear(db: SupabaseClient, report: ReportRow, apiKey: string) {
  let issue: { id: string, url: string } | null = null
  try {
    // fileIntakeIssue looks the report up by its id first, so a retry finds
    // the issue instead of opening a second one.
    issue = await fileIntakeIssue(apiKey, reportIssue({
      row: report,
      reason: label(REASON_LABELS, report.reason),
      surface: label(SURFACE_LABELS, report.surface),
    }))
    await updateSyncState(db, report.id, {
      linear_issue_id: issue.id,
      linear_issue_url: issue.url,
      linear_synced_at: new Date().toISOString(),
      linear_sync_error: null,
    })
    return { ok: true as const, issue }
  } catch {
    // A Linear validation error can contain the submitted text. Keep it private.
    const error = 'Could not add report to Linear'
    reportError('notify-report', error, { reportId: report.id })
    try { await updateSyncState(db, report.id, { linear_sync_error: error }) } catch { /* Retry can recover. */ }
    return { ok: false as const, error, issueUrl: issue?.url }
  }
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null)

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!hasServiceRoleBearer(req)) return new Response('Forbidden', { status: 403 })
  let body: { record?: Record<string, unknown>, backfill?: unknown, limit?: unknown }
  try { body = await req.json() } catch { return new Response('Invalid JSON', { status: 400 }) }

  const apiKey = Deno.env.get('LINEAR_API_KEY') || ''
  // Only the live project files in Linear. On Staging the email still goes.
  const production = isProductionProject(Deno.env.get('SUPABASE_URL'))
  const configured = Boolean(apiKey)
  const notConfiguredMessage = 'Linear is not configured for reports (LINEAR_API_KEY is not set).'
  const resendKey = Deno.env.get('RESEND_API_KEY')
  const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey())

  if (body?.backfill) {
    if (!production) return Response.json({ ok: true, skipped: 'not-production' })
    if (!configured) return Response.json({ ok: false, error: notConfiguredMessage })
    const requested = Number(body.limit)
    const limit = Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), BACKFILL_MAX_LIMIT) : BACKFILL_DEFAULT_LIMIT
    // notion_page_id is where reports were filed before Linear: a row that
    // has one is done.
    const { data, error } = await reportsTable(db)
      .select('id, reporter_id, reported_id, surface, reason, detail, created_at, platform, device_class, os, browser, app_version, notion_page_id, linear_issue_id')
      .is('notion_page_id', null)
      .is('linear_issue_id', null)
      .order('created_at', { ascending: true })
      .limit(limit)
    if (error) return Response.json({ ok: false, error: 'Report retry query failed' }, { status: 500 })
    let mirrored = 0
    let failed = 0
    for (const row of (data ?? []) as ReportRow[]) {
      const result = await fileInLinear(db, row, apiKey)
      result.ok ? mirrored++ : failed++
    }
    return Response.json({ ok: failed === 0, considered: data?.length ?? 0, mirrored, failed })
  }

  const record = body?.record
  if (!record) return new Response('No record in payload', { status: 400 })
  const reportId = record.id ? String(record.id) : ''
  if (!reportId) return new Response('Report record is missing an id', { status: 400 })
  if (record.notion_page_id || record.linear_issue_id) return Response.json({ ok: true, skipped: 'already-synced' })

  const report: ReportRow = {
    id: reportId,
    reporter_id: record.reporter_id ? String(record.reporter_id) : null,
    reported_id: String(record.reported_id ?? ''),
    surface: String(record.surface ?? 'profile'),
    reason: String(record.reason ?? 'other'),
    detail: record.detail ? String(record.detail) : null,
    created_at: String(record.created_at ?? new Date().toISOString()),
    platform: text(record.platform),
    device_class: text(record.device_class),
    os: text(record.os),
    browser: text(record.browser),
    app_version: text(record.app_version),
  }
  let result: Awaited<ReturnType<typeof fileInLinear>> | { ok: false, error: string, issueUrl?: string } | null = null
  if (production && configured) {
    result = await fileInLinear(db, report, apiKey)
  } else if (production) {
    result = { ok: false, error: notConfiguredMessage }
    try { await updateSyncState(db, reportId, { linear_sync_error: notConfiguredMessage }) } catch { /* Retry can recover. */ }
  }
  const issueUrl = result ? (result.ok ? result.issue.url : result.issueUrl ?? null) : null
  const filing: Filing = !result ? 'not-production' : result.ok ? 'filed' : 'failed'
  const emailed = resendKey
    ? await sendReportEmail(resendKey, report, issueUrl, filing, result && !result.ok ? result.error : null)
    : false
  if (!resendKey) reportError('notify-report', 'RESEND_API_KEY missing; report email not sent')
  if (!result) return Response.json({ ok: true, emailed, skipped: 'not-production' })
  return Response.json({ ok: result.ok, emailed, ...(result.ok ? { issueUrl: result.issue.url } : { error: result.error, ...(result.issueUrl ? { issueUrl: result.issueUrl } : {}) }) },
    { status: result.ok || !configured ? 200 : 500 })
})
