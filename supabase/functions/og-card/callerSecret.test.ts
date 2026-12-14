import { assertEquals } from 'jsr:@std/assert@1';
import { callerAllowed, callerRefused, CALLER_SECRET_HEADER } from './callerSecret.ts';
import * as titlePageCopy from '../title-page/callerSecret.ts';

const req = (secret?: string) =>
  new Request('https://example.test/functions/v1/og-card?u=example', {
    headers: secret === undefined ? {} : { [CALLER_SECRET_HEADER]: secret },
  });

Deno.test('the gate is off until a secret is configured', () => {
  for (const unset of ['', '   ']) {
    assertEquals(callerAllowed(req(), unset), true);
    assertEquals(callerAllowed(req('anything'), unset), true);
  }
});

Deno.test('with a secret configured, only the matching header passes', () => {
  assertEquals(callerAllowed(req('s3cret-value'), 's3cret-value'), true);
  assertEquals(callerAllowed(req(' s3cret-value '), 's3cret-value\n'), true);
  assertEquals(callerAllowed(req(), 's3cret-value'), false);
  assertEquals(callerAllowed(req(''), 's3cret-value'), false);
  assertEquals(callerAllowed(req('s3cret-valuE'), 's3cret-value'), false);
  assertEquals(callerAllowed(req('s3cret-value-and-more'), 's3cret-value'), false);
  assertEquals(callerAllowed(req('s3cret'), 's3cret-value'), false);
});

Deno.test('a refusal is a 403 that nothing may cache', () => {
  const res = callerRefused();
  assertEquals(res.status, 403);
  assertEquals(res.headers.get('cache-control'), 'no-store');
});

Deno.test('title-page carries the same gate', () => {
  assertEquals(titlePageCopy.CALLER_SECRET_ENV, 'PLOT_PAGES_SHARED_SECRET');
  assertEquals(titlePageCopy.CALLER_SECRET_HEADER, CALLER_SECRET_HEADER);
  assertEquals(titlePageCopy.callerAllowed(req('a'), 'b'), false);
  assertEquals(titlePageCopy.callerAllowed(req('b'), 'b'), true);
  assertEquals(titlePageCopy.callerAllowed(req(), ''), true);
});
