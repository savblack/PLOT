import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAutoMergeMinute, startAutoMerge } from '../src/autoMerge.js';

const at = (hhmm) => Date.parse(`2026-12-20T${hhmm}:00Z`);
const env = { AUTO_MERGE_WORKFLOW: 'auto-merge.yml', GITHUB_REPO: 'o/r', GITHUB_DISPATCH_TOKEN: 'tok' };

test('of the twelve 5-minute firings in an hour, exactly four are a quarter hour', () => {
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  const due = minutes.filter((m) => isAutoMergeMinute(at(`07:${String(m).padStart(2, '0')}`)));
  assert.deepEqual(due, [0, 15, 30, 45]);
});

test('dispatches the workflow on main on a quarter hour, and only then', async () => {
  const calls = [];
  const http = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(null, { status: 204 }); };
  assert.deepEqual(await startAutoMerge(env, { now: at('07:05'), http }), { started: false, skipped: 'not a quarter hour' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await startAutoMerge(env, { now: at('07:15'), http }), { started: true, status: 204 });
  assert.equal(calls[0].url, 'https://api.github.com/repos/o/r/actions/workflows/auto-merge.yml/dispatches');
  assert.deepEqual(calls[0].body, { ref: 'main' });
});

test('off, unconfigured, refused and unreachable never throw and never claim a start', async () => {
  const now = at('07:30');
  assert.equal((await startAutoMerge({ ...env, AUTO_MERGE_WORKFLOW: '' }, { now })).skipped, 'AUTO_MERGE_WORKFLOW unset');
  assert.match((await startAutoMerge({ ...env, GITHUB_DISPATCH_TOKEN: '' }, { now })).reason, /unset/);
  const refused = await startAutoMerge(env, { now, http: async () => new Response('', { status: 403 }) });
  assert.equal(refused.started, false);
  assert.match(refused.reason, /403/);
  const down = await startAutoMerge(env, { now, http: async () => { throw new Error('boom'); } });
  assert.equal(down.started, false);
  assert.match(down.reason, /boom/);
});
