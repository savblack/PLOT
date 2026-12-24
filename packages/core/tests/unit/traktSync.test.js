import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { traktSyncCounts, traktSyncSummary, traktLastSyncedLine, traktSyncFailed } from '../../traktSync.js';
import { configure } from '../../config.js';
import { FREE_PLAN } from '../../copy/freePlan.js';
import { FAILED_ACTIONS } from '../../actionFailures.js';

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
  assert.equal(traktLastSyncedLine('2026-12-24T12:00:00'), 'Connected · Last synced Dec 24');
  assert.equal(traktLastSyncedLine(null), 'Connected · Last synced never');
  assert.equal(traktLastSyncedLine('not a date'), 'Connected · Last synced never');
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

test('any other failure shows its own message', () => {
  configure({ onActionFailed: () => {} });
  assert.equal(traktSyncFailed(Object.assign(new Error('Trakt is not connected'), { status: 404 })), 'Trakt is not connected');
});

// Sync now is pressed by a person. Nothing in either app may start it on a
// timer or on load (Supabase free plan: no scheduled database load).
test('neither Trakt hook calls sync on its own', () => {
  for (const path of ['../../../../apps/web/src/hooks/useTraktSync.js', '../../../../apps/mobile/hooks/useTraktSync.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /setInterval|setTimeout/, path);
    assert.doesNotMatch(source, /useEffect\([^)]*\bsync\(/, path);
  }
});
