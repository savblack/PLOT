import { assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';
import { CONFIRM_TTL_MS } from './newsletterConfirm.ts';
import {
  isWaitlistToken,
  openWaitlistToken,
  sealWaitlistToken,
  waitlistAddressKey,
  waitlistConfirmMail,
  waitlistConfirmUrl,
} from './waitlistConfirm.ts';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const SECRET = 'test-service-key';
const SIGNUP = { email: 'reader@example.com', source: 'website' };

Deno.test('a sealed link opens to the signup it was made for', async () => {
  const token = await sealWaitlistToken(SECRET, SIGNUP, NOW);
  assertEquals(await openWaitlistToken(SECRET, token, NOW + 60_000), { state: 'ok', ...SIGNUP });
});

Deno.test('the token is URL-safe, hides the address and differs each time', async () => {
  const a = await sealWaitlistToken(SECRET, SIGNUP, NOW);
  const b = await sealWaitlistToken(SECRET, SIGNUP, NOW);
  assertMatch(a, /^w\.[A-Za-z0-9_-]+$/);
  assertNotEquals(a, b);
  assertEquals(a.includes('reader'), false);
  assertEquals(atob(a.slice(2).replace(/-/g, '+').replace(/_/g, '/')).includes('reader@example.com'), false);
});

Deno.test('a digest token is never mistaken for a waitlist one', () => {
  assertEquals(isWaitlistToken('0123456789abcdef'.repeat(3)), false);
  assertEquals(isWaitlistToken('w.abc'), true);
});

Deno.test('a link is refused once it is 14 days old', async () => {
  const token = await sealWaitlistToken(SECRET, SIGNUP, NOW);
  assertEquals((await openWaitlistToken(SECRET, token, NOW + CONFIRM_TTL_MS - 1)).state, 'ok');
  assertEquals(await openWaitlistToken(SECRET, token, NOW + CONFIRM_TTL_MS), { state: 'expired' });
});

Deno.test('an altered, truncated, foreign or made-up link is invalid', async () => {
  const token = await sealWaitlistToken(SECRET, SIGNUP, NOW);
  // Flip the last character's top bit, which always carries data. Swapping it
  // for 'A' could leave the bytes unchanged: when the sealed bytes are not a
  // multiple of three the character's low bits are base64 padding, and its
  // data bits are sometimes already zero. The link then still opened, and this
  // test failed now and then (seen 2026-12-18).
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const flipped = token.slice(0, -1) + ALPHABET[ALPHABET.indexOf(token.at(-1)!) ^ 32];
  const midFlipped = token.slice(0, 20) + (token[20] === 'A' ? 'B' : 'A') + token.slice(21);
  for (const bad of [flipped, midFlipped, token.slice(0, 30), 'w.', 'w.!!!!', 'w.' + 'A'.repeat(80), '0123456789abcdef'.repeat(3), '']) {
    assertEquals(await openWaitlistToken(SECRET, bad, NOW), { state: 'invalid' }, bad);
  }
  // Sealed under a different key: someone without the service key cannot mint one.
  assertEquals(await openWaitlistToken('another-key', token, NOW), { state: 'invalid' });
  // Dated in the future.
  const future = await sealWaitlistToken(SECRET, SIGNUP, NOW + 3_600_000);
  assertEquals(await openWaitlistToken(SECRET, future, NOW), { state: 'invalid' });
  assertEquals(await openWaitlistToken(SECRET, 'w.' + 'A'.repeat(2000), NOW), { state: 'invalid' });
});

Deno.test('the hourly gate is keyed by a hash, not the address', async () => {
  const key = await waitlistAddressKey('reader@example.com');
  assertMatch(key, /^[0-9a-f]{64}$/);
  assertEquals(key, await waitlistAddressKey('reader@example.com'));
  assertNotEquals(key, await waitlistAddressKey('other@example.com'));
});

Deno.test('the link opens the same confirm page as the digest, marked as the app list', () => {
  assertEquals(
    waitlistConfirmUrl('https://app.theplot.tv/', 'w.abc'),
    'https://app.theplot.tv/newsletter/confirm?token=w.abc&list=app',
  );
});

Deno.test('the email carries the link, names the app and has no em dash', () => {
  const link = 'https://app.theplot.tv/newsletter/confirm?token=w.abc&list=app';
  const mail = waitlistConfirmMail(link);
  assertEquals(mail.text.includes(link), true);
  assertEquals(/—/.test(mail.subject + mail.text), false);
  assertEquals(mail.subject, 'Confirm your spot on the Plot app waitlist');
  assertEquals(mail.text.includes('Plot iPhone app'), true);
  assertEquals(/Digest/.test(mail.subject + mail.text), false);
});
