import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { withinMs } from './withinMs.ts';

const after = <T>(ms: number, value: T, fail = false) =>
  new Promise<T>((resolve, reject) => setTimeout(() => (fail ? reject(new Error(String(value))) : resolve(value)), ms));

Deno.test('an answer inside the wait is passed through, and leaves no timer behind', async () => {
  let late = 0;
  assertEquals(await withinMs(after(5, 'books'), 200, () => { late += 1; }), 'books');
  assertEquals(late, 0);
});

Deno.test('a failure inside the wait is passed through as it was', async () => {
  await assertRejects(() => withinMs(after(5, 'openlibrary 503', true), 200), Error, 'openlibrary 503');
});

Deno.test('a source that is too slow is given up on at the limit, and its late answer or failure is dropped quietly', async () => {
  let late = 0;
  const started = Date.now();
  await assertRejects(() => withinMs(after(80, 'too late'), 20, () => { late += 1; }), Error, 'no answer in 20 ms');
  assertEquals(Date.now() - started < 70, true);
  assertEquals(late, 1);
  await assertRejects(() => withinMs(after(60, 'failed late', true), 20), Error, 'no answer in 20 ms');
  // Let both late settlements land: a late rejection must not fail the run.
  await new Promise((resolve) => setTimeout(resolve, 90));
  assertEquals(late, 1);
});
