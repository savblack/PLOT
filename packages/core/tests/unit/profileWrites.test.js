import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { configure } from '../../config.js';
import { updateProfile, upsertProfile } from '../../profile.js';
import {
  validateAvatarFile, isDuplicateUsernameError, isScreenedTextError, AVATAR_MAX_MB,
} from '../../profileFields.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

/* Settings and the public profile page both wrote `profiles` directly, to the
 * same columns, with different rules. These pin the two that diverged in ways
 * a user could feel: which files are accepted as an avatar, and how a taken
 * username is recognised. */

const MB = 1024 * 1024;

/* ── Avatar validation ── */

test('validateAvatarFile accepts a normal image', () => {
  assert.deepEqual(validateAvatarFile({ type: 'image/png', size: 2 * MB }), { ok: true });
});

test('validateAvatarFile rejects a file over the cap', () => {
  // The gap that mattered: Settings rejected this, the profile page uploaded it.
  const result = validateAvatarFile({ type: 'image/heic', size: 20 * MB });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'too-large');
  assert.equal(result.maxMb, AVATAR_MAX_MB);
});

test('validateAvatarFile rejects a non-image', () => {
  const result = validateAvatarFile({ type: 'application/pdf', size: 1024 });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not-image');
});

test('validateAvatarFile rejects a missing file rather than throwing', () => {
  assert.equal(validateAvatarFile(null).reason, 'missing');
  assert.equal(validateAvatarFile(undefined).reason, 'missing');
});

test('validateAvatarFile treats a file with no type as not an image', () => {
  assert.equal(validateAvatarFile({ size: 10 }).reason, 'not-image');
});

test('validateAvatarFile honours a caller-supplied cap', () => {
  assert.equal(validateAvatarFile({ type: 'image/jpeg', size: 2 * MB }, { maxMb: 1 }).reason, 'too-large');
});

/* ── Duplicate username ── */

test('isDuplicateUsernameError recognises the Postgres unique-violation code', () => {
  assert.equal(isDuplicateUsernameError({ code: '23505', message: 'whatever' }), true);
});

test('isDuplicateUsernameError still recognises the message when no code is given', () => {
  // The profile page only ever saw the message, so both shapes must work.
  assert.equal(isDuplicateUsernameError({ message: 'duplicate key value violates unique constraint' }), true);
});

test('isDuplicateUsernameError does not claim an unrelated failure is a taken username', () => {
  // /duplicate/i alone would have matched nothing here, but a permission error
  // must not be reported to the user as "that username is taken".
  assert.equal(isDuplicateUsernameError({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isDuplicateUsernameError(null), false);
  assert.equal(isDuplicateUsernameError({}), false);
});

/* ── Screened text ── */

test('isScreenedTextError recognises only the screening trigger\'s code', () => {
  assert.equal(isScreenedTextError({ code: 'PLT01', message: 'profile_text_not_allowed' }), true);
  // A taken username and a generic raise are different failures with their own wording.
  assert.equal(isScreenedTextError({ code: '23505' }), false);
  assert.equal(isScreenedTextError({ code: 'P0001', message: 'profile_text_not_allowed' }), false);
  assert.equal(isScreenedTextError(null), false);
});

/* ── The write ── */

function withProfiles(rows = []) {
  const client = createInMemorySupabase({ tables: { profiles: rows } });
  configure({ supabaseClient: client });
  return client;
}

test('updateProfile patches only the given user and returns the updated row', async () => {
  const client = withProfiles([
    { id: 'u1', display_name: 'Old', region: 'AU' },
    { id: 'u2', display_name: 'Other', region: 'US' },
  ]);

  const { data, error } = await updateProfile({ userId: 'u1', patch: { display_name: 'New' } });

  assert.equal(error, null);
  assert.equal(data.display_name, 'New');
  assert.equal(data.region, 'AU', 'unpatched columns are left alone');
  assert.equal(client.__db.tables.profiles.find(r => r.id === 'u2').display_name, 'Other');
});

test('updateProfile surfaces the error instead of reporting success', async () => {
  const client = withProfiles([{ id: 'u1' }]);
  client.failNext('profiles', 'update', { code: '23505', message: 'duplicate key' });

  const { data, error } = await updateProfile({ userId: 'u1', patch: { username: 'taken' } });

  assert.equal(data, null);
  assert.equal(isDuplicateUsernameError(error), true);
});

test('updateProfile does not write when there is nothing to change', async () => {
  const client = withProfiles([{ id: 'u1' }]);
  client.failNext('profiles', 'update', { message: 'should not run' });

  assert.deepEqual(await updateProfile({ userId: 'u1', patch: {} }), { data: null, error: null });
  assert.deepEqual(await updateProfile({ userId: null, patch: { a: 1 } }), { data: null, error: null });
});

test('upsertProfile updates onboarding fields without updating the profile id', async () => {
  const client = withProfiles([{ id: 'u1', region: 'AU', onboarding_complete: false }]);
  client.failNext('profiles', 'upsert', { code: '42501', message: 'id update denied' });

  const { data, error } = await upsertProfile({
    userId: 'u1', patch: { id: 'wrong', region: 'US', onboarding_complete: true },
  });

  assert.equal(error, null);
  assert.deepEqual(data, { id: 'u1', region: 'US', onboarding_complete: true });
});

test('upsertProfile inserts a missing signup profile', async () => {
  const client = withProfiles();
  const { data, error } = await upsertProfile({
    userId: 'u1', patch: { region: 'US', onboarding_complete: true },
  });

  assert.equal(error, null);
  assert.deepEqual(data, { id: 'u1', region: 'US', onboarding_complete: true });
  assert.equal(client.__db.tables.profiles.length, 1);
});

test('upsertProfile retries an update when the missing row is created concurrently', async () => {
  // Model the primary-key constraint that rejects the insert after the race.
  const uniqueClient = createInMemorySupabase({ tables: { profiles: [] }, unique: { profiles: ['id'] } });
  configure({ supabaseClient: uniqueClient });
  uniqueClient.beforeNext('profiles', 'insert', db => {
    db.tables.profiles.push({ id: 'u1', region: 'AU', onboarding_complete: false });
  });

  const { data, error } = await upsertProfile({
    userId: 'u1', patch: { region: 'US', onboarding_complete: true },
  });

  assert.equal(error, null);
  assert.deepEqual(data, { id: 'u1', region: 'US', onboarding_complete: true });
});

test('upsertProfile returns a failed update without attempting an insert', async () => {
  const client = withProfiles([{ id: 'u1' }]);
  client.failNext('profiles', 'update', { code: '42501', message: 'permission denied' });

  const { data, error } = await upsertProfile({ userId: 'u1', patch: { region: 'US' } });

  assert.equal(data, null);
  assert.equal(error.code, '42501');
  assert.equal(client.__db.tables.profiles.length, 1);
});

test('onboarding reports a rejected profile write and a later retry succeeds', async () => {
  const client = withProfiles([{ id: 'u1', onboarding_complete: false }]);
  const failures = [];
  configure({ onActionFailed: event => failures.push(event) });
  client.beforeNext('profiles', 'update', () => { throw new TypeError('Failed to fetch private profile'); });
  const args = { userId: 'u1', patch: { onboarding_complete: true } };

  const failed = await upsertProfile(args);
  assert.ok(failed.error);
  assert.equal(client.__db.tables.profiles[0].onboarding_complete, false);
  assert.deepEqual(failures, [{ action: 'profile_update', error_kind: 'network', fields: ['onboarding_complete'] }]);

  const recovered = await upsertProfile(args);
  assert.equal(recovered.error, null);
  assert.equal(recovered.data.onboarding_complete, true);
  assert.equal(failures.length, 1);
  configure({ onActionFailed: undefined });
});

test('onboarding does not claim success when the race retry returns no profile', async () => {
  const client = withProfiles();
  const failures = [];
  configure({ onActionFailed: event => failures.push(event) });
  client.failNext('profiles', 'insert', { code: '23505', message: 'private row' });

  const result = await upsertProfile({ userId: 'u1', patch: { onboarding_complete: true } });
  assert.equal(result.data, null);
  assert.ok(result.error);
  assert.deepEqual(failures, [{ action: 'profile_update', error_kind: 'no_data', fields: ['onboarding_complete'] }]);
  configure({ onActionFailed: undefined });
});

/* ── The structural half ──────────────────────────────────────────────────
   Same reasoning as the history-writer guard: concentrating the write only
   helps until the next screen open-codes its own. Thirty call sites drifted
   into two validation regimes precisely because nothing stopped them. */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const SANCTIONED = new Set(['packages/core/profile.js']);
const SCAN_ROOTS = ['apps/web/src', 'apps/mobile', 'packages/core'];
const SOURCE_EXT = /\.(js|jsx|ts|tsx)$/;
const SKIP_DIR = new Set(['node_modules', 'dist', 'ios', 'android', '.expo', 'tests']);

function sourceFiles(dir, acc = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return acc; }
  for (const entry of entries) {
    if (SKIP_DIR.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (SOURCE_EXT.test(entry)) acc.push(full);
  }
  return acc;
}

/** Find `.from('profiles')` followed by a write op within the next few lines. */
export function findProfileWrites(source) {
  const lines = source.split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (!/\.from\(\s*['"`]profiles['"`]\s*\)/.test(line)) return;
    if (/\.(insert|upsert|update|delete)\s*\(/.test(lines.slice(i, i + 4).join('\n'))) hits.push(i + 1);
  });
  return hits;
}

test('the profile-write detector recognises a write and ignores a read', () => {
  assert.deepEqual(findProfileWrites("supabase.from('profiles').update(p).eq('id', id)"), [1]);
  assert.deepEqual(findProfileWrites("supabase\n  .from('profiles')\n  .update(p)"), [2]);
  assert.deepEqual(findProfileWrites("supabase.from('profiles').select('*').eq('id', id)"), []);
});

test('no module outside packages/core/profile.js writes the profiles table directly', () => {
  const offenders = [];
  for (const root of SCAN_ROOTS) {
    for (const file of sourceFiles(join(REPO_ROOT, root))) {
      const rel = relative(REPO_ROOT, file);
      if (SANCTIONED.has(rel)) continue;
      for (const line of findProfileWrites(readFileSync(file, 'utf8'))) offenders.push(`${rel}:${line}`);
    }
  }
  assert.deepEqual(
    offenders, [],
    'Write profiles through updateProfile in @plot/core/profile.js:\n  ' + offenders.join('\n  '),
  );
});
