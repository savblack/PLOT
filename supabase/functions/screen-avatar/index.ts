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
 * it takes. When it is flagged the file is deleted, profiles.avatar_url is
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
import { createClient } from 'npm:@supabase/supabase-js@2'
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts'
import { serviceKey } from '../_shared/serviceKey.ts'
import { reportError } from '../_shared/posthogLog.ts'
import { avatarOwnerFromPath, avatarVerdict, bytesToBase64, moderationRequest } from '../_shared/avatarScreening.js'

const BUCKET = 'avatars'
const MODERATION_URL = 'https://api.openai.com/v1/moderations'

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!hasServiceRoleBearer(req)) return new Response('Forbidden', { status: 403 })
  let body: { record?: Record<string, unknown> }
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
  const file = await db.storage.from(BUCKET).download(path)
  // Gone already: removed by its owner, or by an earlier run of this check.
  if (file.error || !file.data) return Response.json({ ok: true, skipped: 'no-file' })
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
      return Response.json({ ok: false, checked: false, error: 'moderation-failed' })
    }
    answer = await res.json()
  } catch {
    reportError('screen-avatar', 'Moderation request did not complete')
    return Response.json({ ok: false, checked: false, error: 'moderation-failed' })
  }

  const verdict = avatarVerdict(answer)
  if (!verdict.ok) {
    reportError('screen-avatar', 'Moderation answer could not be read')
    return Response.json({ ok: false, checked: false, error: 'moderation-unreadable' })
  }
  if (!verdict.remove) return Response.json({ ok: true, checked: true, removed: false })

  const removed = await db.storage.from(BUCKET).remove([path])
  if (removed.error) {
    reportError('screen-avatar', 'Flagged photo could not be deleted', { owner })
    return Response.json({ ok: false, checked: true, removed: false }, { status: 500 })
  }
  // Only when the profile points at this bucket: an avatar_url from somewhere
  // else is not the file that was checked.
  const cleared = await db.from('profiles').update({ avatar_url: null })
    .eq('id', owner).like('avatar_url', `%/${BUCKET}/${owner}/%`)
  if (cleared.error) reportError('screen-avatar', 'Flagged photo deleted but the profile still points at it', { owner })
  const logged = await db.from('avatar_removals').insert({ user_id: owner, categories: verdict.categories })
  if (logged.error) reportError('screen-avatar', 'Photo removal was not recorded', { owner })

  return Response.json({ ok: true, checked: true, removed: true, categories: verdict.categories })
})
