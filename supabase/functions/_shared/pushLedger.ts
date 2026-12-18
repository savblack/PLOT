// One write for many push_deliveries outcomes.
//
// send-push and push-receipts used to make one database round trip per device
// per notification, one after another. This writes a whole batch in a single
// statement, the way alert-email-delivery records its sends.
//
// The batch is an upsert on the primary key (notification_id, token). Every row
// passed here was read or claimed moments ago, so the upsert always lands on
// the conflict and only updates the columns given; attempts and claimed_at are
// left alone. The one exception is a row deleted in between (a notification or
// a device removed, which cascades): the upsert then tries to insert it, the
// foreign key refuses, and the whole statement fails. So a refused batch falls
// back to one plain update per row, which simply skips a row that has gone.
// That keeps a single deleted row from leaving a hundred accepted pushes marked
// "pending", which would send them all again once the lease ran out.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Database } from './database.types.ts';

type Db = SupabaseClient<Database>;
type Insert = Database['public']['Tables']['push_deliveries']['Insert'];
/** The key and the columns to change. Every row in one call must carry the same columns. */
export type DeliveryPatch = Pick<Insert, 'notification_id' | 'token'> & Partial<Insert>;

const WRITE_CHUNK = 500;

/** Throws if a row could not be recorded either way. */
export async function writeDeliveries(db: Db, rows: DeliveryPatch[]): Promise<void> {
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const batch = rows.slice(i, i + WRITE_CHUNK);
    const { error } = await db.from('push_deliveries').upsert(batch, { onConflict: 'notification_id,token' });
    if (!error) continue;
    for (const { notification_id, token, ...patch } of batch) {
      const { error: rowError } = await db.from('push_deliveries').update(patch)
        .eq('notification_id', notification_id).eq('token', token);
      if (rowError) throw new Error(`delivery status failed: ${rowError.message}`);
    }
  }
}
