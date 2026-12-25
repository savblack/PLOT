import assert from 'node:assert/strict';
import test from 'node:test';

import { configure } from '../../config.js';
import { lifecycleEmailsOn, rememberSignupRefusal, signupEmailMetadata } from '../../lifecycleEmails.js';
import { applyPendingSignupRefusal, loadLifecycleEmails, setLifecycleEmails } from '../../lifecycleEmailsStore.js';
import { createInMemorySupabase } from '../support/inMemorySupabase.js';

function memoryStore() {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

function setup(row = { id: 'u1', lifecycle_emails: true }) {
  const client = createInMemorySupabase({ tables: { profiles: [row] } });
  const changes = [];
  const updates = [];
  configure({ supabaseClient: client, onLifecycleEmailsChange: (p) => changes.push(p), onProfileUpdate: (p) => updates.push(p) });
  return { client, changes, updates };
}

test('only an explicit false is a no; everyone else gets the emails', () => {
  assert.equal(lifecycleEmailsOn({ lifecycle_emails: false }), false);
  for (const profile of [{ lifecycle_emails: true }, {}, null, undefined, { lifecycle_emails: null }]) {
    assert.equal(lifecycleEmailsOn(profile), true);
  }
});

test('sign-up sends metadata only when the box is ticked', () => {
  assert.deepEqual(signupEmailMetadata(true), { lifecycle_emails: false });
  assert.equal(signupEmailMetadata(false), undefined);
});

test('the Settings switch saves only its own column and reports once it worked', async () => {
  const { client, changes, updates } = setup();
  const { error } = await setLifecycleEmails({ userId: 'u1', enabled: false, source: 'settings' });
  assert.equal(error, null);
  assert.equal(client.__db.tables.profiles[0].lifecycle_emails, false);
  assert.deepEqual(updates, [{ fields: ['lifecycle_emails'] }]);
  assert.deepEqual(changes, [{ enabled: false, source: 'settings' }]);
  assert.equal(await loadLifecycleEmails('u1'), false);
});

test('a missing account reads as unknown, not on', async () => {
  setup();
  assert.equal(await loadLifecycleEmails('nobody'), null);
  assert.equal(await loadLifecycleEmails(''), null);
});

test('a box ticked on this device is applied to the next sign-in once, then forgotten', async () => {
  const { client, changes } = setup();
  const store = memoryStore();
  await rememberSignupRefusal(store, true, 1_000);
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store, now: 61_000 }), true);
  assert.equal(client.__db.tables.profiles[0].lifecycle_emails, false);
  assert.deepEqual(changes, [{ enabled: false, source: 'signup' }]);
  assert.equal(store.map.size, 0);
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store, now: 62_000 }), false);
});

test('an old flag is dropped, so an abandoned attempt cannot opt out the next person', async () => {
  const { client, changes } = setup();
  const store = memoryStore();
  await rememberSignupRefusal(store, true, 0);
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store, now: 2 * 60 * 60 * 1000 }), false);
  assert.equal(client.__db.tables.profiles[0].lifecycle_emails, true);
  assert.deepEqual(changes, []);
  assert.equal(store.map.size, 0);
});

test('a failed save keeps the flag for the next sign-in', async () => {
  const { client } = setup();
  const store = memoryStore();
  await rememberSignupRefusal(store, true, 0);
  client.failNext('profiles', 'update', { code: '57014', message: 'timeout' });
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store, now: 1 }), false);
  assert.equal(store.map.size, 1);
});

test('an unticked box remembers nothing and clears an old flag', async () => {
  setup();
  const store = memoryStore();
  await rememberSignupRefusal(store, true);
  await rememberSignupRefusal(store, false);
  assert.equal(store.map.size, 0);
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store }), false);
  // No store at all (private mode) is fine.
  await rememberSignupRefusal(null, true);
  assert.equal(await applyPendingSignupRefusal({ userId: 'u1', store: null }), false);
});
