import { assertEquals } from 'jsr:@std/assert@1';
import {
  dateStamp,
  handleMarketingCardUpload,
  hasUploadSecretBearer,
  publicUrl,
  requestedOwner,
  sanitizeFilename,
  storagePath,
} from './marketingCardUpload.ts';

const SECRET = 'test-upload-secret-not-real';
const URL = 'https://mkegtssedjyqldysvzga.supabase.co';
const NOW = new Date('2026-11-29T13:00:00Z'); // 30 Nov 2026 00:00 AEDT

const jpeg: Uint8Array<ArrayBuffer> = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

const post = (init?: {
  auth?: string | null;
  name?: string;
  type?: string;
  body?: Uint8Array<ArrayBuffer>;
  url?: string;
  owner?: string;
}) => {
  const headers: Record<string, string> = {};
  if (init?.auth !== null) headers.Authorization = init?.auth ?? `Bearer ${SECRET}`;
  if (init?.type !== null) headers['Content-Type'] = init?.type ?? 'image/jpeg';
  if (init?.name) headers['x-filename'] = init.name;
  const params = new URLSearchParams();
  if (init?.name && !init.url) params.set('name', init.name);
  if (!init?.name && !init?.url) params.set('name', 'frostbite-landscape.jpg');
  if (init?.owner !== undefined) params.set('owner', init.owner);
  const url = init?.url ?? `https://example.test/marketing-card-upload?${params.toString()}`;
  return new Request(url, { method: 'POST', headers, body: new Blob([init?.body ?? jpeg]) });
};

const handle = (req: Request, upload: (path: string, body: Uint8Array, type: string) => Promise<void> = () => Promise.resolve()) =>
  handleMarketingCardUpload(req, { secret: SECRET, supabaseUrl: URL, upload, now: NOW });

Deno.test('dateStamp uses Australia/Sydney, not UTC', () => {
  // 29 Nov 12:59 UTC is still 29 Nov 23:59 in Sydney; 13:00 UTC is 30 Nov.
  assertEquals(dateStamp(new Date('2026-11-29T12:59:59Z')), '2026-11-29');
  assertEquals(dateStamp(new Date('2026-11-29T13:00:00Z')), '2026-11-30');
});

Deno.test('sanitizeFilename accepts a matching raster name and rejects escapes', () => {
  assertEquals(sanitizeFilename('frostbite-landscape.jpg', 'image/jpeg'), 'frostbite-landscape.jpg');
  assertEquals(sanitizeFilename('Card_01.JPEG', 'image/jpeg'), 'Card_01.JPEG');
  assertEquals(sanitizeFilename('poster.png', 'image/png'), 'poster.png');
  assertEquals(sanitizeFilename('poster.webp', 'image/webp'), 'poster.webp');
  assertEquals(sanitizeFilename('../frostbite.jpg', 'image/jpeg'), null);
  assertEquals(sanitizeFilename('alix/frostbite.jpg', 'image/jpeg'), null);
  assertEquals(sanitizeFilename('frostbite.jpg', 'image/png'), null);
  assertEquals(sanitizeFilename('frostbite.svg', 'image/svg+xml'), null);
  assertEquals(sanitizeFilename('frostbite.gif', 'image/gif'), null);
  assertEquals(sanitizeFilename('.jpg', 'image/jpeg'), null);
  assertEquals(sanitizeFilename('has space.jpg', 'image/jpeg'), null);
});

Deno.test('storagePath is always under <owner>/<Sydney date>/', () => {
  assertEquals(storagePath('frostbite-landscape.jpg', NOW), 'alix/2026-11-30/frostbite-landscape.jpg');
  assertEquals(storagePath('frostbite-landscape.jpg', NOW, 'kaia'), 'kaia/2026-11-30/frostbite-landscape.jpg');
});

Deno.test('requestedOwner allowlists alix and kaia, and defaults to alix', () => {
  const req = (url: string) => new Request(url);
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload')), 'alix');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?name=x.jpg')), 'alix');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=')), 'alix');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=kaia')), 'kaia');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=Kaia')), 'kaia');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=alix')), 'alix');
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=jacob')), null);
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=alix/../kaia')), null);
  assertEquals(requestedOwner(req('https://example.test/marketing-card-upload?owner=..')), null);
});

Deno.test('hasUploadSecretBearer accepts only the exact secret', () => {
  const req = (authorization?: string) =>
    new Request('https://example.test', { headers: authorization ? { Authorization: authorization } : {} });
  assertEquals(hasUploadSecretBearer(req(`Bearer ${SECRET}`), SECRET), true);
  assertEquals(hasUploadSecretBearer(req(`bearer ${SECRET}`), SECRET), true);
  assertEquals(hasUploadSecretBearer(req(`Bearer ${SECRET}x`), SECRET), false);
  assertEquals(hasUploadSecretBearer(req('Bearer sb_secret_abc'), SECRET), false);
  assertEquals(hasUploadSecretBearer(req(), SECRET), false);
  assertEquals(hasUploadSecretBearer(req(`Bearer ${SECRET}`), ''), false);
});

Deno.test('refuses GET and an unconfigured or wrong secret', async () => {
  const get = await handle(new Request('https://example.test', { method: 'GET' }));
  assertEquals(get.status, 405);

  const missing = await handleMarketingCardUpload(post(), { secret: undefined, supabaseUrl: URL, upload: async () => {}, now: NOW });
  assertEquals(missing.status, 500);
  assertEquals((await missing.json()).error, 'Not configured');

  const wrong = await handle(post({ auth: 'Bearer other-secret' }));
  assertEquals(wrong.status, 401);

  const none = await handle(post({ auth: null }));
  assertEquals(none.status, 401);
});

Deno.test('refuses unsupported types, bad names, empty and oversized bodies', async () => {
  assertEquals((await handle(post({ type: 'image/svg+xml', name: 'x.svg' }))).status, 415);
  assertEquals((await handle(post({ type: 'image/gif', name: 'x.gif' }))).status, 415);
  assertEquals((await handle(post({ name: '../escape.jpg' }))).status, 400);
  assertEquals((await handle(post({ name: 'file.png' }))).status, 400);

  const empty = await handle(post({ body: new Uint8Array() }));
  assertEquals(empty.status, 400);

  const big = await handle(post({ body: new Uint8Array(5 * 1024 * 1024 + 1) as Uint8Array<ArrayBuffer> }));
  assertEquals(big.status, 413);
});

Deno.test('refuses a declared Content-Length over the cap without reading the body', async () => {
  const req = new Request('https://example.test/marketing-card-upload?name=frostbite-landscape.jpg', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'image/jpeg',
      'Content-Length': String(5 * 1024 * 1024 + 1),
    },
    body: new Blob([jpeg]),
  });
  const res = await handle(req);
  assertEquals(res.status, 413);
  assertEquals(req.bodyUsed, false);
});

Deno.test('uploads under alix/<date>/ by default and returns the public URL', async () => {
  const calls: { path: string; type: string; bytes: number }[] = [];
  const res = await handle(post({ name: 'frostbite-landscape.jpg' }), (path, body, type) => {
    calls.push({ path, type, bytes: body.byteLength });
    return Promise.resolve();
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.path, 'alix/2026-11-30/frostbite-landscape.jpg');
  assertEquals(
    body.url,
    publicUrl(URL, 'alix/2026-11-30/frostbite-landscape.jpg'),
  );
  assertEquals(calls, [{ path: 'alix/2026-11-30/frostbite-landscape.jpg', type: 'image/jpeg', bytes: jpeg.byteLength }]);
});

Deno.test('uploads under kaia/<date>/ when ?owner=kaia', async () => {
  const calls: { path: string; type: string; bytes: number }[] = [];
  const res = await handle(post({ name: 'frostbite-landscape.jpg', owner: 'kaia' }), (path, body, type) => {
    calls.push({ path, type, bytes: body.byteLength });
    return Promise.resolve();
  });
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.path, 'kaia/2026-11-30/frostbite-landscape.jpg');
  assertEquals(
    body.url,
    publicUrl(URL, 'kaia/2026-11-30/frostbite-landscape.jpg'),
  );
  assertEquals(calls, [{ path: 'kaia/2026-11-30/frostbite-landscape.jpg', type: 'image/jpeg', bytes: jpeg.byteLength }]);
});

Deno.test('refuses an owner outside the alix|kaia allowlist', async () => {
  const res = await handle(post({ name: 'frostbite-landscape.jpg', owner: 'jacob' }));
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, 'Invalid owner');
});

Deno.test('reads the filename from the x-filename header when the query is absent', async () => {
  const res = await handle(new Request('https://example.test/marketing-card-upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SECRET}`,
      'Content-Type': 'image/png',
      'x-filename': 'whalefall-portrait.png',
    },
    body: new Blob([jpeg]),
  }));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).path, 'alix/2026-11-30/whalefall-portrait.png');
});

Deno.test('maps a storage failure to 500 without leaking details', async () => {
  const res = await handle(post(), () => Promise.reject(new Error('should not appear in the response')));
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'Upload failed' });
});
