import assert from 'node:assert/strict';
import test from 'node:test';
import { simklAutoSyncDue, SIMKL_AUTO_SYNC_MIN_MS } from '../../simklSync.js';
import { SIMKL_AUTO_SYNC_MIN_MS as EDGE_MIN_MS } from '../../../../supabase/functions/_shared/simklSync.js';
import { upgradeSheetContent, upgradeSheetGateFeature } from '../../upgradeSheet.js';
import { IMPORT_VIEW } from '../../copy/importView.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';

const now = Date.parse('2026-12-26T12:00:00Z');
const ago = (ms) => new Date(now - ms).toISOString();

test('the apps and the edge function hold the same automatic sync window', () => {
  assert.equal(SIMKL_AUTO_SYNC_MIN_MS, EDGE_MIN_MS);
});

test('an automatic sync runs when nothing is recent', () => {
  assert.equal(simklAutoSyncDue({ now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: null, lastAskedAt: null, now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: 'not a date', now }), true);
  assert.equal(simklAutoSyncDue({ lastSyncAt: ago(SIMKL_AUTO_SYNC_MIN_MS), now }), true);
});

test('it waits when this device asked, or any device synced, inside the window', () => {
  assert.equal(simklAutoSyncDue({ lastAskedAt: now - 1000, now }), false);
  assert.equal(simklAutoSyncDue({ lastSyncAt: ago(SIMKL_AUTO_SYNC_MIN_MS - 1000), now }), false);
  // Asked long ago here, but Sync now ran a minute ago on another device.
  assert.equal(simklAutoSyncDue({ lastAskedAt: now - SIMKL_AUTO_SYNC_MIN_MS, lastSyncAt: ago(60_000), now }), false);
});

test('Simkl automatic sync has an upgrade sheet and reports its own gate', () => {
  const sheet = upgradeSheetContent('simklAutoSync');
  assert.ok(sheet);
  assert.match(sheet.body, /Sync now stays free/);
  assert.equal(upgradeSheetGateFeature('simklAutoSync'), 'simkl_auto_sync');
  // Automatic Plex and Trakt imports stay cut.
  assert.equal(upgradeSheetContent('autoImport'), null);
});

test('Simkl wording: Plot follows Simkl and sends nothing back', () => {
  for (const line of [
    IMPORT_VIEW.simklSyncHint, IMPORT_VIEW.simklConnectedReady, IMPORT_VIEW.simklSyncedSummary(2, 1),
    SETTINGS_VIEW.integrations.simklBlurb, SETTINGS_VIEW.sources.simklAutoOnHint, SETTINGS_VIEW.sources.simklAutoPremiumHint,
    SETTINGS_VIEW.sources.simklAutoNeedsPremiumMessage,
  ]) {
    assert.doesNotMatch(line, /exchange|two-way|sent to Simkl|—/i, line);
  }
});

// ── runSimklAutoSync, against a stand-in database client and fetch ──────────
import { configure } from '../../config.js';
import { runSimklAutoSync, resetSimklAutoSync } from '../../simklSync.js';
import { on, HISTORY_CHANGED_EVENT, LISTS_CHANGED_EVENT } from '../../events.js';
import { EVENTS } from '../../analyticsEvents.js';

/** A client that answers the one connection read and the session read. */
function standIn(integration) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: integration, error: null }) };
  return { from: () => query, auth: { getSession: async () => ({ data: { session: { access_token: 'stand-in' } } }) } };
}

/** Run one automatic sync with the edge function answering `answer`. */
async function runWith({ integration, answer, status = 200, userId = 'viewer' }) {
  const calls = [];
  const tracked = [];
  const failures = [];
  let historyChanged = 0;
  let listsChanged = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(answer), { status });
  };
  configure({ supabaseUrl: 'https://stand-in.invalid', supabaseClient: standIn(integration), onActionFailed: (props) => failures.push(props) });
  const offHistory = on(HISTORY_CHANGED_EVENT, () => { historyChanged += 1; });
  const offLists = on(LISTS_CHANGED_EVENT, () => { listsChanged += 1; });
  const off = () => { offHistory(); offLists(); };
  try {
    const result = await runSimklAutoSync({ userId, track: (event, props) => tracked.push([event, props]), now });
    return { result, calls, tracked, failures, historyChanged, listsChanged };
  } finally {
    off();
    globalThis.fetch = realFetch;
    configure({ supabaseClient: undefined, onActionFailed: undefined });
  }
}

test.beforeEach(() => resetSimklAutoSync());

test('a due sync asks for auto-sync, refreshes history and is counted once as automatic', async () => {
  const run = await runWith({ integration: { status: 'active', last_sync_at: ago(60 * 60 * 1000) }, answer: { ok: true, importedCount: 2, alreadyCount: 0 } });
  assert.deepEqual(run.calls, [{ action: 'auto-sync' }]);
  assert.equal(run.historyChanged, 1);
  assert.deepEqual(run.tracked, [[EVENTS.SIMKL_SYNCED, { imported: 2, watchlist: 0, trigger: 'automatic' }]]);
  assert.deepEqual(run.failures, []);
});

test('no Simkl connection, a broken one, or a recent sync never reaches the edge function', async () => {
  for (const integration of [null, { status: 'error', last_sync_at: null }, { status: 'active', last_sync_at: ago(60_000) }]) {
    resetSimklAutoSync();
    const run = await runWith({ integration, answer: { ok: true } });
    assert.deepEqual(run.calls, []);
    assert.equal(run.result, null);
  }
});

test('a sync the server skipped changes nothing and is not counted', async () => {
  const run = await runWith({ integration: { status: 'active', last_sync_at: null }, answer: { ok: true, skipped: 'recent' } });
  assert.equal(run.calls.length, 1);
  assert.equal(run.historyChanged, 0);
  assert.deepEqual(run.tracked, []);
});

test('the same device does not ask twice inside the window', async () => {
  const integration = { status: 'active', last_sync_at: null };
  assert.equal((await runWith({ integration, answer: { ok: true, importedCount: 0 } })).calls.length, 1);
  assert.equal((await runWith({ integration, answer: { ok: true, importedCount: 0 } })).calls.length, 0);
});

test('a refusal is not a failure; anything else is reported without a notice', async () => {
  const integration = { status: 'active', last_sync_at: null };
  const refused = await runWith({ integration, answer: { error: 'premium_required' }, status: 403 });
  assert.equal(refused.result, null);
  assert.deepEqual(refused.failures, []);
  resetSimklAutoSync();
  const broken = await runWith({ integration, answer: { error: 'Internal error' }, status: 500 });
  assert.equal(broken.result, null);
  assert.equal(broken.failures.length, 1);
  assert.equal(broken.failures[0].source, 'simkl');
});

test('plan-to-watch titles the sync added make the watchlist read itself again', async () => {
  const run = await runWith({ integration: { status: 'active', last_sync_at: null }, answer: { ok: true, importedCount: 0, watchlistCount: 4 } });
  assert.equal(run.historyChanged, 0);
  assert.equal(run.listsChanged, 1);
  assert.deepEqual(run.tracked, [[EVENTS.SIMKL_SYNCED, { imported: 0, watchlist: 4, trigger: 'automatic' }]]);
});
