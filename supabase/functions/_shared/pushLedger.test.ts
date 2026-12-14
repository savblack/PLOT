// writeDeliveries: one statement for a batch, and one plain update per row
// when that statement is refused, so a single deleted row cannot leave a batch
// of accepted pushes unrecorded.
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { writeDeliveries } from './pushLedger.ts';

type Call = { kind: 'upsert'; rows: unknown[]; options: unknown } | { kind: 'update'; patch: unknown; where: Record<string, unknown> };

function fakeDb({ upsertFails = false, updateFails = false } = {}) {
  const calls: Call[] = [];
  const db = {
    from: (_table: string) => ({
      upsert: (rows: unknown[], options: unknown) => {
        calls.push({ kind: 'upsert', rows, options });
        return Promise.resolve({ error: upsertFails ? { message: 'violates foreign key constraint' } : null });
      },
      update: (patch: unknown) => {
        const where: Record<string, unknown> = {};
        const chain = {
          eq: (column: string, value: unknown) => { where[column] = value; return chain; },
          then: (resolve: (r: { error: { message: string } | null }) => unknown) => {
            calls.push({ kind: 'update', patch, where });
            return resolve({ error: updateFails ? { message: 'down' } : null });
          },
        };
        return chain;
      },
    }),
  };
  // deno-lint-ignore no-explicit-any
  return { calls, db: db as any };
}

const rows = [
  { notification_id: 'n1', token: 't1', status: 'sent', provider_ref: 'r1' },
  { notification_id: 'n2', token: 't2', status: 'sent', provider_ref: 'r2' },
];

Deno.test('a batch is one upsert on the primary key', async () => {
  const { calls, db } = fakeDb();
  await writeDeliveries(db, rows);
  assertEquals(calls, [{ kind: 'upsert', rows, options: { onConflict: 'notification_id,token' } }]);
});

Deno.test('nothing to write makes no call', async () => {
  const { calls, db } = fakeDb();
  await writeDeliveries(db, []);
  assertEquals(calls.length, 0);
});

Deno.test('a refused batch is written row by row, keyed on both columns, without the key in the patch', async () => {
  const { calls, db } = fakeDb({ upsertFails: true });
  await writeDeliveries(db, rows);
  assertEquals(calls.slice(1), [
    { kind: 'update', patch: { status: 'sent', provider_ref: 'r1' }, where: { notification_id: 'n1', token: 't1' } },
    { kind: 'update', patch: { status: 'sent', provider_ref: 'r2' }, where: { notification_id: 'n2', token: 't2' } },
  ]);
});

Deno.test('it throws when a row cannot be recorded either way', async () => {
  const { db } = fakeDb({ upsertFails: true, updateFails: true });
  await assertRejects(() => writeDeliveries(db, rows), Error, 'delivery status failed: down');
});

Deno.test('more than 500 rows go in several statements', async () => {
  const { calls, db } = fakeDb();
  await writeDeliveries(db, Array.from({ length: 1201 }, (_, i) => ({ notification_id: `n${i}`, token: 't' })));
  assertEquals(calls.map(c => c.kind === 'upsert' ? c.rows.length : 0), [500, 500, 201]);
});
