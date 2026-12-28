import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { traktSyncCounts, traktSyncSummary, traktLastSyncedLine, traktSyncFailed } from '../../traktSync.js';
import { simklSyncCounts, simklSyncSummary, simklSyncFailed } from '../../simklSync.js';
import { configure } from '../../config.js';
import { FREE_PLAN } from '../../copy/freePlan.js';
import { FAILED_ACTIONS, reportActionFailure } from '../../actionFailures.js';
import { on, NOTICE_EVENT } from '../../events.js';

test.afterEach(() => configure({ onActionFailed: undefined }));

test('traktSyncCounts reads the sync answer, missing counts as 0', () => {
  assert.deepEqual(traktSyncCounts({ watchedCount: 3, watchlistCount: 12, outboxProcessed: 1 }), { imported: 3, watchlist: 12, pushed: 1 });
  assert.deepEqual(traktSyncCounts(null), { imported: 0, watchlist: 0, pushed: 0 });
});

test('traktSyncSummary names what came in, and what went out only when something did', () => {
  assert.equal(traktSyncSummary({ watchedCount: 1, watchlistCount: 0, outboxProcessed: 0 }),
    '1 title added to your history. 0 titles on your Trakt watchlist.');
  assert.equal(traktSyncSummary({ watchedCount: 4, watchlistCount: 1, outboxProcessed: 2 }),
    '4 titles added to your history. 1 title on your Trakt watchlist. 2 Plot changes sent to Trakt.');
});

test('traktLastSyncedLine uses the shared Settings wording', () => {
  assert.equal(traktLastSyncedLine('2026-12-24T12:00:00'), 'Last synced Dec 24');
  assert.equal(traktLastSyncedLine(null), 'Last synced never');
  assert.equal(traktLastSyncedLine('not a date'), 'Last synced never');
});

test('a read-only refusal shows the free-plan sentence and is reported once as action_failed', () => {
  const seen = [];
  configure({ onActionFailed: (props) => seen.push(props) });
  const error = Object.assign(new Error('Movies and TV are read-only on your free plan. Go Premium to track them again.'), { status: 403, code: 'screen_read_only' });
  assert.equal(traktSyncFailed(error), FREE_PLAN.readOnly.screen);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].action, FAILED_ACTIONS.INTEGRATION_SYNC);
  assert.equal(seen[0].source, 'trakt');
  assert.equal(seen[0].error_kind, 'permission');
  assert.equal(seen[0].http_status, 403);
  assert.equal('message' in seen[0], false);
});

const readOnlyError = () => Object.assign(new Error('read-only'), { status: 403, code: 'screen_read_only' });

// The sentence shows beside the button; the shared toast would say it again.
test('a refused sync shows the read-only sentence once, not also as a toast', () => {
  configure({ onActionFailed: () => {} });
  const notices = [];
  const stop = on(NOTICE_EVENT, (payload) => notices.push(payload.message));
  try {
    assert.equal(traktSyncFailed(readOnlyError()), FREE_PLAN.readOnly.screen);
    assert.equal(simklSyncFailed(readOnlyError()), FREE_PLAN.readOnly.screen);
    assert.deepEqual(notices, []);
    // Every other write still raises the toast.
    reportActionFailure(FAILED_ACTIONS.INTEGRATION_SYNC, readOnlyError());
    assert.deepEqual(notices, [FREE_PLAN.readOnly.screen]);
  } finally { stop(); }
});

test('notice: false never reaches the analytics payload', () => {
  const seen = [];
  configure({ onActionFailed: (props) => seen.push(props) });
  reportActionFailure(FAILED_ACTIONS.INTEGRATION_SYNC, readOnlyError(), { source: 'trakt', notice: false });
  assert.equal('notice' in seen[0], false);
});

test('a failed Simkl sync is reported once as action_failed with source simkl', () => {
  const seen = [];
  configure({ onActionFailed: (props) => seen.push(props) });
  assert.equal(simklSyncFailed(Object.assign(new Error('Simkl is not connected'), { status: 404 })), 'Simkl is not connected');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].action, FAILED_ACTIONS.INTEGRATION_SYNC);
  assert.equal(seen[0].source, 'simkl');
  assert.equal(seen[0].http_status, 404);
  assert.equal('message' in seen[0], false);
});

test('simklSyncSummary reads the sync answer, missing counts as 0', () => {
  assert.deepEqual(simklSyncCounts(null), { imported: 0, already: 0, watchlist: 0, unplaced: 0 });
  assert.equal(simklSyncSummary({ importedCount: 1, unplacedCount: 2 }),
    '1 title added to Plot. 2 titles couldn’t be matched. Choose “Import history and watchlist” in Settings to match them.');
  assert.equal(simklSyncSummary({ importedCount: 0, unplacedCount: 1 }),
    '0 titles added to Plot. 1 title couldn’t be matched. Choose “Import history and watchlist” in Settings to match it.');
  assert.equal(simklSyncSummary({ importedCount: 2, alreadyCount: 0, watchlistCount: 3 }),
    '2 titles added to Plot. 3 titles added to your watchlist.');
  assert.equal(simklSyncSummary({ importedCount: 2, alreadyCount: 1 }),
    '2 titles added to Plot, 1 already in your history.');
  assert.equal(simklSyncSummary({ importedCount: 1 }), '1 title added to Plot.');
});

test('any other failure shows its own message', () => {
  configure({ onActionFailed: () => {} });
  assert.equal(traktSyncFailed(Object.assign(new Error('Trakt is not connected'), { status: 404 })), 'Trakt is not connected');
});

// Sync now is pressed by a person. Nothing in either app may start it on a
// timer or on load (Supabase free plan: no scheduled database load).
test('neither Trakt nor Simkl hook calls sync on its own', () => {
  for (const path of ['../../../../apps/web/src/hooks/useTraktSync.js', '../../../../apps/mobile/hooks/useTraktSync.ts',
    '../../../../apps/web/src/hooks/useSimklSync.js', '../../../../apps/mobile/hooks/useSimklSync.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /setInterval|setTimeout/, path);
    assert.doesNotMatch(source, /useEffect\([^)]*\bsync\(/, path);
  }
});
