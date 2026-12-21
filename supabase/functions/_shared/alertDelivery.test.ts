// What alert-email-delivery does with a send whose result it cannot see.
// The node tests (apps/web/tests/unit/alertDelivery.test.js) cover the rest of
// alertDelivery.js; these run under Deno, as the function does.
import { assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';
import { MAX_ATTEMPTS, PENDING_LEASE_MINUTES, batchIdempotencyKey, deliveryAction, sendOutcome } from './alertDelivery.js';

const NOW = '2026-12-20T10:00:00.000Z';
const minutesAgo = (m: number) => new Date(Date.parse(NOW) - m * 60000).toISOString();

Deno.test('a timeout or dropped request is unknown, not a failure', () => {
  assertEquals(sendOutcome(null), 'unknown');
});

Deno.test('a 5xx, 408 or 409 is unknown; a 4xx refusal is a failure; 2xx is sent', () => {
  for (const s of [500, 503, 504, 408, 409]) assertEquals(sendOutcome(s), 'unknown');
  for (const s of [400, 422, 429]) assertEquals(sendOutcome(s), 'failed');
  assertEquals(sendOutcome(200), 'sent');
});

Deno.test('an unknown send (left pending) waits out the lease, then is bounded by the attempt limit', () => {
  const pending = (attempts: number, ago: number) => ({ status: 'pending' as const, attempts, claimedAt: minutesAgo(ago) });
  assertEquals(deliveryAction(pending(1, 1), NOW), 'wait');
  assertEquals(deliveryAction(pending(1, PENDING_LEASE_MINUTES + 1), NOW), 'reclaim');
  assertEquals(deliveryAction(pending(MAX_ATTEMPTS, PENDING_LEASE_MINUTES + 1), NOW), 'give_up');
});

Deno.test('the idempotency key follows the alerts, not the order or the run', async () => {
  const key = await batchIdempotencyKey(['b', 'a', 'c']);
  assertEquals(key, await batchIdempotencyKey(['a', 'c', 'b']));
  assertNotEquals(key, await batchIdempotencyKey(['a', 'b']));
  assertMatch(key, /^alert-email\/[0-9a-f]{64}$/);
});
