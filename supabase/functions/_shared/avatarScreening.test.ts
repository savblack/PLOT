import { assertEquals } from 'jsr:@std/assert@1';
import { avatarOwnerFromPath, avatarVerdict, bytesToBase64, moderationRequest, sameUpload } from './avatarScreening.js';

const ID = '467ce784-39eb-480e-8593-4632667fc9c3';

Deno.test('a photo belongs to the folder it sits in', () => {
  assertEquals(avatarOwnerFromPath(`${ID}/avatar.jpg`), ID);
  assertEquals(avatarOwnerFromPath(`${ID.toUpperCase()}/avatar.png`), ID);
});

Deno.test('a file in a subfolder of the person\'s folder is theirs too', () => {
  assertEquals(avatarOwnerFromPath(`${ID}/a/b.jpg`), ID);
});

Deno.test('anything outside a user folder has no owner', () => {
  assertEquals(avatarOwnerFromPath('avatar.jpg'), null);
  assertEquals(avatarOwnerFromPath(`${ID}/`), null);
  assertEquals(avatarOwnerFromPath('not-a-user/avatar.jpg'), null);
  assertEquals(avatarOwnerFromPath(null), null);
});

const answer = (categories: Record<string, boolean>) => ({ results: [{ flagged: Object.values(categories).some(Boolean), categories }] });

Deno.test('sexual content, gore and self-harm take a photo down', () => {
  assertEquals(avatarVerdict(answer({ sexual: true, violence: false })), { ok: true, remove: true, categories: ['sexual'] });
  assertEquals(avatarVerdict(answer({ 'violence/graphic': true, 'self-harm': true })),
    { ok: true, remove: true, categories: ['violence/graphic', 'self-harm'] });
});

Deno.test('a film still with ordinary violence stays', () => {
  assertEquals(avatarVerdict(answer({ violence: true, sexual: false })), { ok: true, remove: false, categories: [] });
});

Deno.test('a clean photo stays', () => {
  assertEquals(avatarVerdict(answer({ sexual: false })), { ok: true, remove: false, categories: [] });
});

Deno.test('an answer that cannot be read removes nothing', () => {
  assertEquals(avatarVerdict(null), { ok: false });
  assertEquals(avatarVerdict({ error: { message: 'rate limited' } }), { ok: false });
  assertEquals(avatarVerdict({ results: [] }), { ok: false });
});

Deno.test('the request carries one image and the image model', () => {
  assertEquals(moderationRequest('data:image/jpeg;base64,AAAA'), {
    model: 'omni-moderation-latest',
    input: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }],
  });
});

Deno.test('a photo larger than one chunk encodes the same as the built-in', () => {
  const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  assertEquals(bytesToBase64(bytes), btoa(binary));
});

Deno.test('a verdict only applies to the upload it was made for', () => {
  assertEquals(sameUpload('"abc"', '"abc"'), true);
  assertEquals(sameUpload('"abc"', '"def"'), false);
  // No eTag either time means it cannot be told apart, so nothing is deleted.
  assertEquals(sameUpload(null, null), false);
  assertEquals(sameUpload('"abc"', undefined), false);
});
