import { assertEquals } from 'jsr:@std/assert@1';
import { SCREEN_READ_ONLY_MESSAGE, screenReadOnly } from './freeTypeGuard.ts';

// The suite runs with no permissions; error reports are best-effort and read env.
Deno.env.get = () => undefined;

// A stand-in for the service client: records the question, returns the answer.
// deno-lint-ignore no-explicit-any
const client = (answer: any, asked: unknown[] = []) => ({
  rpc: (name: string, args: unknown) => { asked.push([name, args]); return typeof answer === 'function' ? answer() : Promise.resolve(answer); },
});

Deno.test('screenReadOnly asks the database rule for that account', async () => {
  const asked: unknown[] = [];
  assertEquals(await screenReadOnly(client({ data: false, error: null }, asked), 'user-1', 'test'), true);
  assertEquals(asked, [['can_user_track_type', { p_user: 'user-1', p_type: 'screen' }]]);
  assertEquals(await screenReadOnly(client({ data: true, error: null }), 'user-1', 'test'), false);
});

Deno.test('when the rule cannot be read, the import is not stopped here', async () => {
  // The database trigger still refuses the rows; this must not block everyone.
  assertEquals(await screenReadOnly(client({ data: null, error: { message: 'timeout' } }), 'user-1', 'test'), false);
  assertEquals(await screenReadOnly(client(() => Promise.reject(new Error('network'))), 'user-1', 'test'), false);
  assertEquals(await screenReadOnly(client({ data: null, error: null }), 'user-1', 'test'), false);
});

Deno.test('the message names the things and never says "type"', () => {
  assertEquals(/type/i.test(SCREEN_READ_ONLY_MESSAGE), false);
  assertEquals(SCREEN_READ_ONLY_MESSAGE.includes('—'), false);
});
