import { assertEquals } from 'jsr:@std/assert@1';
import { CALLER_SECRET_HEADER, clientIp, FORWARDED_CLIENT_IP_HEADER } from './clientIp.ts';

const CLOUDFLARE_WORKER_IP = '2a06:98c0:3600::103';
const req = (headers: Record<string, string>) =>
  new Request('https://example.test/functions/v1/newsletter-subscribe', { method: 'POST', headers });

Deno.test('the Pages Function, proving itself with the secret, is keyed on the visitor it names', () => {
  const viaPages = (ip: string) => req({
    'cf-connecting-ip': CLOUDFLARE_WORKER_IP, [CALLER_SECRET_HEADER]: 's3cret-value', [FORWARDED_CLIENT_IP_HEADER]: ip,
  });
  assertEquals(clientIp(viaPages('192.0.2.1'), 's3cret-value'), '192.0.2.1');
  assertEquals(clientIp(viaPages('2001:db8::7'), 's3cret-value\n'), '2001:db8::7');
  // Two visitors no longer share Cloudflare's one address.
  assertEquals(clientIp(viaPages('192.0.2.1'), 's3cret-value') === clientIp(viaPages('192.0.2.2'), 's3cret-value'), false);
});

Deno.test('without the right secret a named address is ignored', () => {
  const direct = (secret?: string) => req({
    'cf-connecting-ip': '198.51.100.9', [FORWARDED_CLIENT_IP_HEADER]: '192.0.2.1',
    'x-forwarded-for': '192.0.2.1', ...(secret === undefined ? {} : { [CALLER_SECRET_HEADER]: secret }),
  });
  assertEquals(clientIp(direct(), 's3cret-value'), '198.51.100.9');
  assertEquals(clientIp(direct('wrong'), 's3cret-value'), '198.51.100.9');
  assertEquals(clientIp(direct(''), 's3cret-value'), '198.51.100.9');
  // No secret configured trusts nothing, even a request that sends an empty or any value.
  for (const unset of [undefined, '', '   ']) {
    assertEquals(clientIp(direct('anything'), unset ?? ''), '198.51.100.9');
  }
});

Deno.test('a named address that is not an IP literal falls back to the platform header', () => {
  for (const bad of ['', 'global', '192.0.2.1, 10.0.0.1', "1'; drop table", 'a'.repeat(46)]) {
    const r = req({ 'cf-connecting-ip': CLOUDFLARE_WORKER_IP, [CALLER_SECRET_HEADER]: 's3cret-value', [FORWARDED_CLIENT_IP_HEADER]: bad });
    assertEquals(clientIp(r, 's3cret-value'), CLOUDFLARE_WORKER_IP);
  }
});

Deno.test('no platform header and no trusted caller means no address', () => {
  assertEquals(clientIp(req({}), 's3cret-value'), null);
  assertEquals(clientIp(req({ 'x-forwarded-for': '192.0.2.1' }), ''), null);
});
