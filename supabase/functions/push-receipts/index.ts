/** Check Expo receipts after delivery; disable unregistered devices. */
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from '../_shared/database.types.ts';
import { serviceKey } from '../_shared/serviceKey.ts';
import { hasServiceRoleBearer } from '../_shared/internalWebhook.ts';
import { reportError } from '../_shared/posthogLog.ts';
import { receiptUpdate, receiptWindow } from '../_shared/pushDelivery.js';
import { writeDeliveries, type DeliveryPatch } from '../_shared/pushLedger.ts';

type Row = Pick<Database['public']['Tables']['push_deliveries']['Row'], 'notification_id' | 'token' | 'provider_ref' | 'sent_at'>;

const PAGE = 1000;
// Expo refuses a request for more than 1000 receipts; its own server SDK asks
// for 300 at a time, so this does too.
const RECEIPT_ID_CHUNK = 300;
// send-push sends at most 500 messages an hour and this runs every 6 hours
// (20261222100000), so at most 3,000 are waiting: receipts cannot fall behind.
const MAX_ROWS = 10_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!hasServiceRoleBearer(req)) return json({ error: 'Forbidden' }, 403);
  const db = createClient<Database>(Deno.env.get('SUPABASE_URL')!, serviceKey());
  const now = new Date();
  const window = receiptWindow(now.getTime());
  try {
    // Read every waiting ticket first, in a stable order, and only then write:
    // marking rows while paging would shift the pages under the reads. Reading
    // them all (not just the 100 oldest) is what stops tickets Expo has no
    // receipt for from sitting at the head and hiding everything behind them.
    const rows: Row[] = [];
    let capped = false;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from('push_deliveries')
        .select('notification_id,token,provider_ref,sent_at')
        .eq('status', 'sent').is('receipted_at', null).not('provider_ref', 'is', null)
        .lte('sent_at', window.to).gte('sent_at', window.from)
        .order('sent_at').order('notification_id').order('token')
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`deliveries read failed: ${error.message}`);
      rows.push(...(data ?? []).filter(r => r.provider_ref));
      if (!data || data.length < PAGE) break;
      if (rows.length >= MAX_ROWS) { capped = true; break; }
    }
    if (!rows.length) return json({ ok: true, checked: 0 });
    // A morning summary is one ticket shared by several rows, so ask once per ticket.
    const ids = [...new Set(rows.map(r => r.provider_ref!))];
    const receipts: Record<string, Parameters<typeof receiptUpdate>[0]> = {};
    let requestsFailed = 0;
    for (let i = 0; i < ids.length; i += RECEIPT_ID_CHUNK) {
      // One failed request must not lose the receipts already read: its tickets
      // are simply asked about again next run. There is no run-level deadline:
      // the oldest tickets are asked first every run, so stopping on a clock
      // could leave the same newest ones unasked each time. A failed request
      // (Expo down or slow) ends the asking instead, as it always ended the run.
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ids: ids.slice(i, i + RECEIPT_ID_CHUNK) }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) throw new Error(`Expo returned ${response.status}`);
        const body = await response.json();
        Object.assign(receipts, body?.data ?? {});
      } catch (error) {
        requestsFailed++;
        reportError('push-receipts', 'push-receipts request failed:', error instanceof Error ? error.message : 'error');
        break;
      }
    }
    const stamp = new Date().toISOString();
    const patches: DeliveryPatch[] = [];
    const deadTokens = new Set<string>();
    for (const row of rows) {
      // No receipt yet: leave the row alone. It is asked about again next run,
      // until it passes Expo's 24 hours and drops out of the window for good.
      const update = receiptUpdate(receipts[row.provider_ref!]);
      if (!update) continue;
      patches.push({ notification_id: row.notification_id, token: row.token, receipted_at: stamp, status: update.status, error: update.error });
      if (update.invalid) deadTokens.add(row.token);
    }
    await writeDeliveries(db, patches);
    const dead = [...deadTokens];
    for (let i = 0; i < dead.length; i += 50) {
      const { error: tokenError } = await db.from('push_tokens').update({ disabled_at: stamp }).in('token', dead.slice(i, i + 50));
      if (tokenError) throw new Error(`token disable failed: ${tokenError.message}`);
    }
    const checked = patches.length, disabled = dead.length;
    // Nothing read at all is the old hard failure; some read is a partial run.
    if (requestsFailed) return json({ ok: false, error: 'Some receipt requests failed', waiting: rows.length, checked, disabled, capped }, checked ? 200 : 500);
    return json({ ok: true, waiting: rows.length, checked, disabled, capped });
  } catch (error) {
    reportError('push-receipts', 'push-receipts failed:', error);
    return json({ ok: false, error: 'Push receipt check failed' }, 500);
  }
});
