import { assertEquals } from 'jsr:@std/assert@1';
import { labelRelease } from './countdownDate.ts';

Deno.test('a date later in the scheduled year keeps that year', () => {
  assertEquals(labelRelease('Wednesday, November 25', '2026-11-17'), '2026-11-25');
  assertEquals(labelRelease('Friday, December 4', '2026-11-04T09:00:00Z'), '2026-12-04');
});

Deno.test('a January release posted in late December rolls into the next year', () => {
  assertEquals(labelRelease('Friday, January 8', '2026-12-25'), '2027-01-08');
});

Deno.test('a date that already passed keeps the scheduled year', () => {
  // Both were on What's On's Coming soon list as JUL 17 and AUG 14 of the next year.
  assertEquals(labelRelease('Friday, July 17', '2026-08-24'), '2026-07-17');
  assertEquals(labelRelease('Friday, August 14', '2026-09-12'), '2026-08-14');
});

Deno.test('an explicit year wins', () => {
  assertEquals(labelRelease('July 17, 2027', '2026-08-24'), '2027-07-17');
});

Deno.test('unreadable labels and days give null', () => {
  assertEquals(labelRelease(null, '2026-08-24'), null);
  assertEquals(labelRelease('soon', '2026-08-24'), null);
  assertEquals(labelRelease('February 30', '2026-01-10'), null);
  assertEquals(labelRelease('July 17', 'not a date'), null);
});
