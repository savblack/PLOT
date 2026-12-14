/**
 * Premium push delivery for existing title notifications. Safe to schedule
 * before release: PUSH_DELIVER_ENABLED must be true before it claims or sends.
 * A row in push_deliveries represents one notification on one device.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from '../_shared/database.types.ts';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts';
import { errorText, reportLog } from '../_shared/posthogLog.ts';
import {
  PUSH_LOOK_BACK_DAYS, PUSH_TYPES, PUSH_UNKNOWN_ERROR, groupPushes, inQuietHours, pushAction, pushBlocked,
  pushMessageFor, pushSendFailure, unknownAttempts,
} from '../_shared/pushDelivery.js';
import { writeDeliveries, type DeliveryPatch } from '../_shared/pushLedger.ts';

type Db = SupabaseClient<Database>;
type Notification = Pick<Database['public']['Tables']['notifications']['Row'],
  'id' | 'user_id' | 'type' | 'created_at' | 'tmdb_id' | 'media_type' | 'media_title' |
  'season_number' | 'episode_number' | 'episode_count' | 'release_kind' | 'provider_name'>;
type Token = Pick<Database['public']['Tables']['push_tokens']['Row'], 'token' | 'user_id'>;
type Delivery = Pick<Database['public']['Tables']['push_deliveries']['Row'],
  'notification_id' | 'token' | 'status' | 'attempts' | 'claimed_at' | 'error'>;
type Candidate = { notification: Notification; token: Token; delivery: Delivery | null; action: 'claim' | 'retry' | 'reclaim' };

const DB_URL = Deno.env.get('SUPABASE_URL')!;
const SEND_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;
const PAGE = 1000;
const MAX_MESSAGES = 500;
const MAX_RUN_MS = 100_000;
const CLAIM_CHUNK = 500;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const chunks = <T>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
const key = (id: string, token: string) => `${id}:${token}`;

async function preferences(db: Db) {
  const out = new Map<string, Database['public']['Tables']['notification_preferences']['Row']>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('notification_preferences')
      .select('*').eq('push_enabled', true).order('user_id').range(from, from + PAGE - 1);
    if (error) throw new Error(`preferences read failed: ${error.message}`);
    for (const row of data ?? []) out.set(row.user_id, row);
    if (!data || data.length < PAGE) return out;
  }
}

/** Each person's saved time zone, for quiet hours. Missing means Eastern (pushDelivery.js). */
async function timeZones(db: Db, users: string[]) {
  const out = new Map<string, string | null>();
  for (const group of chunks(users, 100)) {
    const { data, error } = await db.from('profiles').select('id,timezone').in('id', group);
    if (error) throw new Error(`profiles read failed: ${error.message}`);
    for (const row of data ?? []) out.set(row.id, row.timezone ?? null);
  }
  return out;
}

async function tokens(db: Db, users: string[]) {
  const out = new Map<string, Token[]>();
  for (const group of chunks(users, 100)) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('push_tokens')
        .select('token,user_id').in('user_id', group).is('disabled_at', null)
        .order('token').range(from, from + PAGE - 1);
      if (error) throw new Error(`tokens read failed: ${error.message}`);
      for (const row of data ?? []) out.set(row.user_id, [...(out.get(row.user_id) ?? []), row]);
      if (!data || data.length < PAGE) break;
    }
  }
  return out;
}

async function notifications(db: Db, users: string[], since: string) {
  const out: Notification[] = [];
  for (const group of chunks(users, 100)) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('notifications')
        .select('id,user_id,type,created_at,tmdb_id,media_type,media_title,season_number,episode_number,episode_count,release_kind,provider_name')
        .in('user_id', group).in('type', [...PUSH_TYPES]).gte('created_at', since)
        .order('created_at').order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(`notifications read failed: ${error.message}`);
      out.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }
  }
  return out;
}

async function muted(db: Db, rows: Notification[]) {
  const out = new Set<string>();
  const kinds = [
    { type: 'new_episode', table: 'episode_alert_mutes' as const },
    { type: 'streaming_arrival', table: 'movie_streaming_alert_mutes' as const },
  ];
  for (const kind of kinds) {
    const relevant = rows.filter(r => r.type === kind.type && r.tmdb_id != null);
    const ids = [...new Set(relevant.map(r => r.tmdb_id!))];
    const users = new Set(relevant.map(r => r.user_id));
    for (const group of chunks(ids, 100)) {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from(kind.table).select('user_id,tmdb_id')
          .in('tmdb_id', group).order('user_id').order('tmdb_id').range(from, from + PAGE - 1);
        if (error) throw new Error(`mutes read failed: ${error.message}`);
        for (const row of data ?? []) if (users.has(row.user_id)) out.add(`${kind.type}:${row.user_id}:${row.tmdb_id}`);
        if (!data || data.length < PAGE) break;
      }
    }
  }
  return out;
}

async function deliveries(db: Db, rows: Notification[]) {
  const out = new Map<string, Delivery>();
  for (const group of chunks(rows.map(r => r.id), 100)) {
    // One notification has a row per device, so 100 notifications can pass the
    // 1000 rows returned at once. A failed row cut off here would never be retried.
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('push_deliveries')
        .select('notification_id,token,status,attempts,claimed_at,error').in('notification_id', group)
        .order('notification_id').order('token').range(from, from + PAGE - 1);
      if (error) throw new Error(`deliveries read failed: ${error.message}`);
      for (const row of data ?? []) out.set(key(row.notification_id, row.token), row);
      if (!data || data.length < PAGE) break;
    }
  }
  return out;
}

/**
 * Take these deliveries for this run, as alert-email-delivery's claimItems does.
 * Returns the keys actually taken; one lost to a run going on at the same moment
 * is simply not returned, and is not sent here.
 *   claim    insert pending rows in one statement. The primary key lets exactly
 *            one run insert each row, and only inserted rows come back.
 *   retry    flip a failed row back to pending, only if its attempts are what we saw.
 *   reclaim  retake an abandoned pending row, only if its claim time is what we saw.
 * The last two are rare and each depends on that row's own earlier values, so
 * they stay one guarded update per row.
 */
async function claimAll(db: Db, candidates: Candidate[], nowIso: string): Promise<Set<string>> {
  const taken = new Set<string>();
  for (const batch of chunks(candidates.filter(c => c.action === 'claim'), CLAIM_CHUNK)) {
    const { data, error } = await db.from('push_deliveries').upsert(
      batch.map(c => ({ notification_id: c.notification.id, token: c.token.token, status: 'pending', attempts: 1, claimed_at: nowIso })),
      { onConflict: 'notification_id,token', ignoreDuplicates: true },
    ).select('notification_id,token');
    if (error) throw new Error(`delivery claim failed: ${error.message}`);
    for (const row of data ?? []) taken.add(key(row.notification_id, row.token));
  }
  for (const c of candidates.filter(c => c.action !== 'claim')) {
    if (await retake(db, c, nowIso)) taken.add(key(c.notification.id, c.token.token));
  }
  return taken;
}

async function retake(db: Db, candidate: Candidate, nowIso: string) {
  const { notification: n, token: t, delivery: d, action } = candidate;
  let query = db.from('push_deliveries').update({ status: 'pending', attempts: (d?.attempts ?? 0) + 1, claimed_at: nowIso, error: null })
    .eq('notification_id', n.id).eq('token', t.token).eq('attempts', d!.attempts);
  query = action === 'retry' ? query.eq('status', 'failed')
    : d!.claimed_at ? query.eq('status', 'pending').eq('claimed_at', d!.claimed_at)
      : query.eq('status', 'pending').is('claimed_at', null);
  const { data, error } = await query.select('notification_id');
  if (error) throw new Error(`delivery reclaim failed: ${error.message}`);
  return !!data?.length;
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!hasServiceRoleBearer(req)) return json({ error: 'Forbidden' }, 403);
  let dryRun = false;
  try { dryRun = (await req.json())?.dry_run === true; } catch { /* cron posts {} */ }
  const deliver = Deno.env.get('PUSH_DELIVER_ENABLED') === 'true' && !dryRun;
  const db = createClient<Database>(DB_URL, serviceKey());
  const started = Date.now();
  const nowIso = new Date(started).toISOString();
  const since = new Date(started - PUSH_LOOK_BACK_DAYS * 86_400_000).toISOString();
  try {
    const prefs = await preferences(db);
    // Push is Free: everyone who switched it on is eligible.
    const eligible = [...prefs.keys()];
    const devices = await tokens(db, eligible);
    const rows = await notifications(db, eligible.filter(id => devices.has(id)), since);
    const mutes = await muted(db, rows);
    const existing = await deliveries(db, rows);
    const zones = await timeZones(db, [...new Set(rows.map(r => r.user_id))]);
    const candidates: Candidate[] = [];
    let held = 0;
    for (const n of rows) {
      if (pushBlocked(prefs.get(n.user_id)!, n, true)) continue;
      if (mutes.has(`${n.type}:${n.user_id}:${n.tmdb_id}`)) continue;
      // Quiet hours: leave it unclaimed; the first run after 7 AM sends it.
      if (inQuietHours(started, zones.get(n.user_id))) { held++; continue; }
      for (const token of devices.get(n.user_id) ?? []) {
        const prior = existing.get(key(n.id, token.token)) ?? null;
        const action = pushAction(prior, started);
        if (action) candidates.push({ notification: n, token, delivery: prior, action });
      }
    }
    // One message per group: a morning summary covers several episodes.
    const byToken = new Map<string, Candidate[]>();
    for (const c of candidates) byToken.set(c.token.token, [...(byToken.get(c.token.token) ?? []), c]);
    const groups: Candidate[][] = [];
    for (const list of byToken.values()) groups.push(...groupPushes(list, started, zones.get(list[0].token.user_id)));
    const chosen = groups.slice(0, MAX_MESSAGES);
    if (!deliver) return json({ ok: true, dry_run: dryRun, delivery_enabled: false, candidates: candidates.length, messages: groups.length, held });
    let sent = 0, failed = 0, unknown = 0, disabled = 0;
    for (const group of chunks(chosen, CHUNK)) {
      if (Date.now() - started > MAX_RUN_MS) break;
      // One statement claims the whole chunk; a message keeps only what this run won.
      const taken = await claimAll(db, group.flat(), nowIso);
      const claimed = group.map(m => m.filter(c => taken.has(key(c.notification.id, c.token.token)))).filter(m => m.length);
      if (!claimed.length) continue;
      const mark = (list: Candidate[], patch: Omit<DeliveryPatch, 'notification_id' | 'token'>): DeliveryPatch[] =>
        list.map(c => ({ notification_id: c.notification.id, token: c.token.token, ...patch }));
      let tickets: Array<{ status: string; id?: string; details?: { error?: string } }> = [];
      // Set as soon as it is known whether a failure left the pushes unsent or in doubt.
      let failure = null as 'not_sent' | 'unknown' | null;
      try {
        let response: Response;
        try {
          response = await fetch(SEND_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(claimed.map(m => ({ to: m[0].token.token, sound: 'default', ...pushMessageFor(m.map(c => c.notification)) }))),
            signal: AbortSignal.timeout(30_000),
          });
        } catch (error) {
          failure = pushSendFailure(error);
          throw error;
        }
        if (!response.ok) {
          // Expo answered and refused the whole request. A 504 is a gateway that
          // stopped waiting, which says nothing about what Expo did with it.
          failure = response.status === 504 ? 'unknown' : 'not_sent';
          throw new Error(`Expo returned ${response.status}`);
        }
        // Expo took the request. If its answer cannot be read, the pushes may
        // still be on their way, so that is no reason to send them again.
        failure = 'unknown';
        const body = await response.json();
        if (!Array.isArray(body?.data) && Array.isArray(body?.errors)) {
          failure = 'not_sent';
          throw new Error('Expo refused the request');
        }
        tickets = Array.isArray(body?.data) ? body.data : [];
        if (tickets.length !== claimed.length) throw new Error('Expo ticket count mismatch');
        failure = null;
      } catch (error) {
        reportLog('send-push', 'error', `send-push request ${failure === 'unknown' ? 'outcome unknown, not retried' : 'failed'}: ${errorText(error)}`);
        // In doubt: one more try on a later run, then final (unknownAttempts). This
        // run cannot pick the row up again: its candidates were chosen before the
        // loop, and the row is 'failed', which the lease reclaim never touches.
        await writeDeliveries(db, failure === 'unknown'
          ? claimed.flat().map(c => ({
            notification_id: c.notification.id, token: c.token.token, status: 'failed', error: PUSH_UNKNOWN_ERROR,
            // What claimAll stored for this send: 1 for a fresh claim, one more than before for a retake.
            attempts: unknownAttempts(c.action === 'claim' ? 1 : (c.delivery?.attempts ?? 0) + 1),
          }))
          : mark(claimed.flat(), { status: 'failed', error: 'provider request failed' }));
        if (failure === 'unknown') unknown += claimed.length; else failed += claimed.length;
        continue;
      }
      const sentAt = new Date().toISOString();
      const sentRows: DeliveryPatch[] = [], failedRows: DeliveryPatch[] = [], deadTokens: string[] = [];
      for (let i = 0; i < claimed.length; i++) {
        const message = claimed[i], ticket = tickets[i];
        if (ticket.status === 'ok' && ticket.id) {
          // Every notification in a summary shares the one ticket.
          sentRows.push(...mark(message, { status: 'sent', provider_ref: ticket.id, sent_at: sentAt, receipted_at: null, error: null }));
          sent++;
        } else {
          const invalid = ticket.details?.error === 'DeviceNotRegistered';
          failedRows.push(...mark(message, { status: invalid ? 'disabled' : 'failed', error: ticket.details?.error ?? 'provider rejected' }));
          if (invalid) { deadTokens.push(message[0].token.token); disabled++; } else failed++;
        }
      }
      // Accepted pushes first: those are the rows that must never be sent again.
      await writeDeliveries(db, sentRows);
      await writeDeliveries(db, failedRows);
      for (const dead of chunks(deadTokens, 50)) {
        const { error } = await db.from('push_tokens').update({ disabled_at: sentAt }).in('token', dead);
        if (error) throw new Error(`token disable failed: ${error.message}`);
      }
    }
    return json({ ok: true, candidates: candidates.length, selected: chosen.length, held, sent, failed, unknown, disabled });
  } catch (error) {
    reportLog('send-push', 'error', `send-push failed: ${errorText(error)}`);
    return json({ ok: false, error: 'Push delivery failed' }, 500);
  }
});
