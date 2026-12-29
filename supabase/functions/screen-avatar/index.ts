/**
 * screen-avatar: check a profile photo when it is uploaded, and take it down
 * if it shows sexual content, gore or self-harm.
 *
 * App Store Guideline 1.2 asks for a method of filtering objectionable material
 * (docs/research/app-store-guideline-1-2.md, section 6). Text is screened in
 * the database (20261228140000); a photo needs something that can look at it.
 * Savannah chose OpenAI's moderation endpoint on 29 Dec 2026: it is free and
 * made for this.
 *
 * Called by the trigger `trg_screen_avatar` on storage.objects
 * (20261229110000), through notify_edge_function, for every insert or update
 * in the `avatars` bucket. On the object, not on profiles.avatar_url: a person
 * can replace the file at the same path without touching their profile row.
 *
 * The check runs after the upload, so a photo is public for the second or two
 * it takes. The trigger's caller (pg_net) hangs up after five seconds, so the
 * request is answered at once and the check runs as a background task. When it is flagged the file is deleted, profiles.avatar_url is
 * cleared, and one row is written to avatar_removals so there is a record if
 * the person writes in. The image is sent to OpenAI as bytes with nothing that
 * says whose it is.
 *
 * A check that cannot run removes nothing: no key, OpenAI down, or an answer
 * that cannot be read leaves the photo where it is and logs an error. Report
 * and Block are still there.
 *
 * Required secrets: OPENAI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { reportError } from '../_shared/posthogLog.ts'
import { avatarOwnerFromPath, avatarVerdict, bytesToBase64, moderationRequest, sameUpload } from '../_shared/avatarScreening.js'

const BUCKET = 'avatars'
const MODERATION_URL = 'https://api.openai.com/v1/moderations'

type Outcome = { ok: boolean, checked: boolean, removed?: boolean, skipped?: string, error?: string, categories?: string[] }

/** The eTag of the file at `path` right now, or null when it is not there. */
async function currentETag(db: SupabaseClient, path: string): Promise<string | null> {
  const slash = path.lastIndexOf('/')
  const folder = path.slice(0, slash)
  const file = path.slice(slash + 1)
  const { data } = await db.storage.from(BUCKET).list(folder, { search: file, limit: 100 })
  const match = (data ?? []).find((entry) => entry.name === file)
  const tag = (match?.metadata as { eTag?: unknown } | null | undefined)?.eTag
  return typeof tag === 'string' && tag ? tag : null
}

async function check(db: SupabaseClient, openaiKey: string, path: string, owner: string): Promise<Outcome> {
  const before = await currentETag(db, path)
  const file = await db.storage.from(BUCKET).download(path)
  // Gone already: removed by its owner, or by an earlier run of this check.
  if (file.error || !file.data) return { ok: true, checked: false, skipped: 'no-file' }
  const type = file.data.type?.startsWith('image/') ? file.data.type : 'image/jpeg'
  const dataUrl = `data:${type};base64,${bytesToBase64(new Uint8Array(await file.data.arrayBuffer()))}`

  let answer: unknown
  try {
    const res = await fetch(MODERATION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify(moderationRequest(dataUrl)),
      signal: AbortSignal.timeout(20_000),
    })
    if (!res.ok) {
      reportError('screen-avatar', 'Moderation request failed', { status: res.status })
      return { ok: false, checked: false, error: 'moderation-failed' }
    }
    answer = await res.json()
  } catch {
    reportError('screen-avatar', 'Moderation request did not complete')
    return { ok: false, checked: false, error: 'moderation-failed' }
  }

  const verdict = avatarVerdict(answer)
  if (!verdict.ok) {
    reportError('screen-avatar', 'Moderation answer could not be read')
    return { ok: false, checked: false, error: 'moderation-unreadable' }
  }
  if (!verdict.remove) return { ok: true, checked: true, removed: false }

  // A newer upload at the same path has its own check running.
  if (!sameUpload(before, await currentETag(db, path))) return { ok: true, checked: true, removed: false, skipped: 'replaced' }

  const removed = await db.storage.from(BUCKET).remove([path])
  if (removed.error) {
    reportError('screen-avatar', 'Flagged photo could not be deleted', { owner })
    return { ok: false, checked: true, removed: false, error: 'delete-failed' }
  }
  // Only when the profile points into this person's folder in this bucket.
  const cleared = await db.from('profiles').update({ avatar_url: null })
    .eq('id', owner).like('avatar_url', `%/${BUCKET}/${owner}/%`)
  if (cleared.error) reportError('screen-avatar', 'Flagged photo deleted but the profile still points at it', { owner })
  const logged = await db.from('avatar_removals').insert({ user_id: owner, categories: verdict.categories })
  if (logged.error) reportError('screen-avatar', 'Photo removal was not recorded', { owner })
  return { ok: true, checked: true, removed: true, categories: verdict.categories }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!hasServiceRoleBearer(req)) return new Response('Forbidden', { status: 403 })
  let body: { record?: Record<string, unknown>, wait?: unknown }
  try { body = await req.json() } catch { return new Response('Invalid JSON', { status: 400 }) }

  const record = body?.record
  if (!record) return new Response('No record in payload', { status: 400 })
  if (record.bucket_id !== BUCKET) return Response.json({ ok: true, skipped: 'not-an-avatar' })
  const path = typeof record.name === 'string' ? record.name : ''
  const owner = avatarOwnerFromPath(path)
  if (!owner) return Response.json({ ok: true, skipped: 'not-a-profile-photo' })

  const openaiKey = Deno.env.get('OPENAI_API_KEY')
  if (!openaiKey) {
    reportError('screen-avatar', 'OPENAI_API_KEY missing; photo not checked')
    return Response.json({ ok: false, checked: false, error: 'not-configured' })
  }

  const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceKey())
  const run = check(db, openaiKey, path, owner).catch(() => {
    reportError('screen-avatar', 'Photo check failed unexpectedly', { owner })
    return { ok: false, checked: false, error: 'unexpected' } as Outcome
  })
  // `wait: true` is for a person running it by hand, who wants the outcome.
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (body.wait === true || !runtime) return Response.json(await run)
  runtime.waitUntil(run)
  return Response.json({ ok: true, queued: true }, { status: 202 })
})
