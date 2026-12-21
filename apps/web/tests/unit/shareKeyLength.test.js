import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/* The secret in a list invite link and in a Watch Together link comes from
 * public.new_watch_together_link_key(). It was the first 12 hex characters of a
 * UUID (48 bits). 20261220100200 made it the full 32. This guards the latest
 * definition: it must stay long and come from a secure random source. Lookups
 * must keep accepting old 12 character keys, so no lookup may add a length check. */

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../../../supabase/migrations');
const files = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort();
const sql = (f) => readFileSync(join(MIGRATIONS, f), 'utf8').replace(/--[^\n]*/g, '');

/** Body of the newest `create or replace function public.new_watch_together_link_key`. */
export function latestKeyGeneratorBody() {
  let body = null;
  for (const f of files) {
    const m = sql(f).match(/create\s+or\s+replace\s+function\s+public\.new_watch_together_link_key\s*\(\s*\)[\s\S]*?\$\$([\s\S]*?)\$\$/i);
    if (m) body = m[1];
  }
  return body;
}

test('share key generator: secure random, never Math.random or random()', () => {
  const body = latestKeyGeneratorBody();
  assert.ok(body, 'expected a definition of new_watch_together_link_key()');
  assert.match(body, /gen_random_uuid\(\)|gen_random_bytes\(/);
  assert.doesNotMatch(body, /\brandom\(\)|md5\(|now\(\)/i);
});

test('share key generator: at least 24 characters, no truncation to 12', () => {
  const body = latestKeyGeneratorBody();
  const substr = body.match(/substr(?:ing)?\s*\([^,]+,\s*\d+\s*,\s*(\d+)\s*\)/i);
  if (substr) assert.ok(Number(substr[1]) >= 24, `key truncated to ${substr[1]} characters`);
  const bytes = body.match(/gen_random_bytes\(\s*(\d+)\s*\)/i);
  if (bytes) assert.ok(Number(bytes[1]) * 2 >= 24, 'too few random bytes for a hex key');
  const uuids = (body.match(/gen_random_uuid\(\)/g) ?? []).length;
  if (uuids) assert.ok(uuids * 32 >= 24 || substr, 'too little randomness');
});

test('invite and link lookups accept keys of any length, so old 12 character keys keep working', () => {
  const offenders = [];
  for (const f of files) {
    for (const m of sql(f).matchAll(/(?:length|char_length)\s*\(\s*(?:p_key|\w+\.(?:invite_key|link_key)|invite_key|link_key)\s*\)\s*(?:=|<|>|<=|>=|<>)\s*\d+/gi)) {
      offenders.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});
