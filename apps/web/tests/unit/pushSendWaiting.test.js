// public.push_send_waiting() decides, in SQL, whether the hourly send-push job
// calls the edge function at all. It repeats numbers that live in
// supabase/functions/_shared/pushDelivery.js. If one side changes alone, the
// database would stop calling for alerts the function would have sent, and
// nothing else would notice. The behaviour itself is proven on Staging
// (scripts/staging-scheduled-wakeups-test.sql); this keeps the numbers in step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_TIME_ZONE, PUSH_LOOK_BACK_DAYS, PUSH_MAX_ATTEMPTS, PUSH_TYPES, QUIET_FROM_HOUR, QUIET_UNTIL_HOUR,
  RECEIPT_DELAY_MS, RECEIPT_RETENTION_MS,
} from '../../../../supabase/functions/_shared/pushDelivery.js';

const MIGRATIONS = join(import.meta.dirname, '../../../../supabase/migrations');

/** The newest definition of a function, comments removed. */
function latestBody(name) {
  const marker = `create or replace function public.${name}(`;
  const file = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort().reverse()
    .find(f => readFileSync(join(MIGRATIONS, f), 'utf8').includes(marker));
  assert.ok(file, `${name} is defined by a migration`);
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const start = sql.indexOf(marker);
  const body = sql.slice(start, sql.indexOf('$function$;', start));
  return body.split('\n').map(line => line.replace(/--.*$/, '')).join('\n');
}

test('push_send_waiting reads the same alert types, window and attempt limit as send-push', () => {
  const sql = latestBody('push_send_waiting');
  const types = PUSH_TYPES.map(type => `'${type}'`).join(', ');
  assert.ok(sql.includes(`n.type in (${types})`), `types are ${types}`);
  assert.ok(sql.includes(`interval '${PUSH_LOOK_BACK_DAYS} days'`), 'the look-back window matches');
  assert.ok(sql.includes(`d.attempts < ${PUSH_MAX_ATTEMPTS}`), 'the attempt limit matches');
});

test('push_send_waiting keeps the same quiet hours, and no zone means the same default', () => {
  const sql = latestBody('push_send_waiting');
  assert.ok(sql.includes(`between ${QUIET_UNTIL_HOUR} and ${QUIET_FROM_HOUR - 1}`), 'awake from 7 AM up to 11 PM');
  assert.ok(latestBody('push_local_hour').includes(`'${DEFAULT_TIME_ZONE}'`), 'a missing zone is Eastern in both');
});

test('run_push_job asks for receipts inside the window push-receipts reads', () => {
  const sql = latestBody('run_push_job');
  assert.ok(sql.includes(`interval '${RECEIPT_DELAY_MS / 60_000} minutes'`), 'waits for the receipt delay');
  assert.ok(sql.includes(`interval '${RECEIPT_RETENTION_MS / 3_600_000} hours'`), 'stops at the receipt retention');
  assert.ok(sql.includes('public.push_send_waiting()'), 'send-push is gated on a waiting alert');
});
