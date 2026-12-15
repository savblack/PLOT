import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUFFER_PUSH_SKIPPED_MESSAGE, bufferPushEnabled } from '../lib/bufferPush.mjs';

const here = dirname(fileURLToPath(import.meta.url));

test('BUFFER_PUSH_ENABLED is on when unset or empty, and off for 0/false/off/no', () => {
  assert.equal(bufferPushEnabled({}), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: undefined }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: '' }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: '   ' }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: '1' }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'true' }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'yes' }), true);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: '0' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'false' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'off' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'no' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'FALSE' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: ' Off ' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: 'NO' }), false);
  assert.equal(bufferPushEnabled({ BUFFER_PUSH_ENABLED: ' 0 ' }), false);
});

test('the skip message is explicit that nothing is written to Buffer', () => {
  assert.match(BUFFER_PUSH_SKIPPED_MESSAGE, /BUFFER_PUSH_ENABLED=0/);
  assert.match(BUFFER_PUSH_SKIPPED_MESSAGE, /skipping any Buffer write/i);
});

test('the daily reconcile workflow passes the switch into Buffer write steps only', () => {
  const yml = readFileSync(join(here, '../../.github/workflows/marketing-publish.yml'), 'utf8');
  const steps = {};
  let current = null;
  for (const line of yml.split('\n')) {
    const name = line.match(/^\s+- name: (.+)$/);
    if (name) {
      current = name[1];
      steps[current] = [];
      continue;
    }
    if (current) steps[current].push(line);
  }

  const flag = 'BUFFER_PUSH_ENABLED: ${{ vars.BUFFER_PUSH_ENABLED }}';
  for (const name of ['Re-push failed publications', 'Top up the Buffer queue']) {
    const body = (steps[name] || []).join('\n');
    assert.ok(steps[name], `missing step: ${name}`);
    assert.ok(body.includes(flag), `${name} must pass vars.BUFFER_PUSH_ENABLED`);
    assert.match(body, /node marketing\/publish\/schedule\.mjs/);
  }

  const reconcile = (steps['Reconcile the Buffer queue'] || []).join('\n');
  assert.ok(steps['Reconcile the Buffer queue'], 'missing reconcile step');
  assert.equal(
    reconcile.includes('BUFFER_PUSH_ENABLED'),
    false,
    'reconcile must keep reading Buffer even when the push switch is off',
  );
  assert.match(reconcile, /node marketing\/publish\/reconcile\.mjs/);
});

test('schedule.mjs logs and exits 0 without touching Buffer when the switch is off', () => {
  const script = join(here, '../publish/schedule.mjs');
  const env = { PATH: process.env.PATH, BUFFER_PUSH_ENABLED: '0' };
  for (const args of [[], ['--retry-failed']]) {
    const result = spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /skipping any Buffer write/i);
  }
});

test('schedule.mjs still tries to run when the switch is on', () => {
  const result = spawnSync(process.execPath, [join(here, '../publish/schedule.mjs')], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /Missing SUPABASE_URL/);
});
