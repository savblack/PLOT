import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasSkipToken, mergeBlockers, squashMessage } from '../../../../scripts/merge-pr.mjs';
import { auditMerge } from '../../../../scripts/ci-merge-audit.mjs';

const REPO = 'savblack/PLOT';
const SHA = 'abc1234';
const PR = 7;
const pr = {
  number: PR, state: 'open', draft: false, merged: false, title: 'fix(web): keep the poster square',
  mergeable: true, mergeable_state: 'clean',
  base: { ref: 'main' }, head: { sha: SHA, repo: { full_name: REPO } },
};
const ci = {
  path: '.github/workflows/ci.yml', event: 'pull_request', head_sha: SHA, status: 'completed', conclusion: 'success',
  head_repository: { full_name: REPO }, pull_requests: [{ number: PR, base: { ref: 'main' } }],
};
const check = { name: 'check', status: 'completed', conclusion: 'success' };
const blockers = (over = {}) => mergeBlockers({ pr, ciRuns: [ci], checkRuns: [check], repo: REPO, ...over });

test('a green pull request has nothing in the way', () => {
  assert.deepEqual(blockers(), { failed: [], pending: [] });
});

test('no CI run on the head commit is not a pass', () => {
  assert.equal(blockers({ ciRuns: [] }).pending.length, 1);
  assert.equal(blockers({ ciRuns: [{ ...ci, head_sha: 'old' }] }).pending.length, 1);
});

test('a CI run still going waits; a failed one refuses', () => {
  assert.deepEqual(blockers({ ciRuns: [{ ...ci, status: 'in_progress', conclusion: null }] }).pending, ['CI is still running']);
  assert.deepEqual(blockers({ ciRuns: [{ ...ci, conclusion: 'failure' }] }).failed, ['CI failure on the head commit']);
});

test('the newest CI run decides, not an older green one', () => {
  assert.deepEqual(blockers({ ciRuns: [{ ...ci, conclusion: 'failure' }, ci] }).failed, ['CI failure on the head commit']);
});

test('a CI run for a decoy pull request, another base, or another workflow does not count', () => {
  const decoy = { ...ci, pull_requests: [{ number: 99, base: { ref: 'main' } }] };
  const otherBase = { ...ci, pull_requests: [{ number: PR, base: { ref: 'decoy' } }] };
  const otherFile = { ...ci, path: '.github/workflows/fake-ci.yml' };
  const dispatched = { ...ci, event: 'workflow_dispatch' };
  const fork = { ...ci, head_repository: { full_name: 'someone/PLOT' } };
  for (const run of [decoy, otherBase, otherFile, dispatched, fork]) {
    assert.equal(blockers({ ciRuns: [run] }).pending.length, 1, JSON.stringify(run));
  }
});

test('any other failing or running check blocks', () => {
  assert.deepEqual(blockers({ checkRuns: [check, { name: 'Run the Staging SQL tests', status: 'completed', conclusion: 'failure' }] }).failed,
    ['Run the Staging SQL tests failure']);
  assert.deepEqual(blockers({ checkRuns: [{ name: 'CodeQL', status: 'queued' }] }).pending, ['CodeQL is still running']);
  assert.deepEqual(blockers({ checkRuns: [{ name: 'auto-merge', status: 'completed', conclusion: 'skipped' }] }).failed, []);
  assert.deepEqual(blockers({ statuses: [{ context: 'x', state: 'success' }, { context: 'x', state: 'failure' }] }).failed, []);
  assert.deepEqual(blockers({ statuses: [{ context: 'x', state: 'error' }] }).failed, ['x error']);
});

test('drafts, other bases, forks, conflicts, handoff notes and bad titles refuse', () => {
  assert.ok(blockers({ pr: { ...pr, draft: true } }).failed.includes('it is a draft'));
  assert.ok(blockers({ pr: { ...pr, base: { ref: 'release' } } }).failed.includes('it targets release, not main'));
  assert.ok(blockers({ pr: { ...pr, head: { sha: SHA, repo: { full_name: 'someone/PLOT' } } } }).failed.includes('it comes from another repository'));
  assert.ok(blockers({ pr: { ...pr, mergeable: false, mergeable_state: 'dirty' } }).failed.includes('it has a merge conflict with main'));
  assert.equal(blockers({ files: [{ filename: 'AGENT_HANDOFF.md', status: 'added' }] }).failed.length, 1);
  assert.deepEqual(blockers({ files: [{ filename: 'AGENT_HANDOFF.md', status: 'removed' }] }).failed, []);
  assert.ok(blockers({ pr: { ...pr, title: 'Keep the poster square' } }).failed.length > 0);
  assert.ok(blockers({ pr: { ...pr, state: 'closed' } }).failed.includes('it is closed'));
});

test('the squash message never carries a token that skips the workflows on main', () => {
  const body = 'Fixes the poster.\n\nCheckpoint [skip ci] and [CI SKIP], [no ci], [skip actions], [actions skip].\n\nskip-checks: true\nskip-checks:true';
  const msg = squashMessage({ ...pr, title: 'fix(web): poster [skip ci]', body });
  assert.equal(msg.commit_title, 'fix(web): poster (#7)');
  assert.equal(hasSkipToken(msg.commit_title), false);
  assert.equal(hasSkipToken(msg.commit_message), false);
  assert.match(msg.commit_message, /^Fixes the poster\./);
  assert.equal(squashMessage({ ...pr, body: null }).commit_message, '');
  assert.equal(hasSkipToken('nothing to skip here'), false);
  // Calling it twice gives the same answer (the shared regex keeps no state).
  assert.equal(hasSkipToken('[skip ci]'), true);
  assert.equal(hasSkipToken('[skip ci]'), true);
});

test('a pull request that changes CI or the merge scripts needs --allow-ci-changes', () => {
  for (const filename of ['.github/workflows/ci.yml', '.github/workflows/supabase-deploy.yml', 'scripts/merge-pr.mjs',
    'scripts/ci-merge-audit.mjs', 'scripts/ci-tier.mjs', 'scripts/agent/ciTier.mjs', 'scripts/scan-secrets.sh']) {
    const files = [{ filename, status: 'modified' }];
    assert.equal(blockers({ files }).failed.length, 1, filename);
    assert.deepEqual(blockers({ files, allowCiChanges: true }).failed, [], filename);
  }
  assert.equal(blockers({ files: [{ filename: 'scripts/x.mjs', previous_filename: 'scripts/ci-tier.mjs', status: 'renamed' }] }).failed.length, 1);
  assert.deepEqual(blockers({ files: [{ filename: 'apps/web/src/App.jsx', status: 'modified' }] }).failed, []);
});

test('a CI run with no head repository does not count', () => {
  const { head_repository: _gone, ...bare } = ci;
  assert.equal(blockers({ ciRuns: [bare] }).pending.length, 1);
});

test('a head commit marked [skip ci] refuses at once instead of waiting for CI that never comes', () => {
  const r = blockers({ ciRuns: [], headMessage: 'wip: checkpoint [skip ci]' });
  assert.equal(r.pending.length, 0);
  assert.match(r.failed[0], /skip ci/);
  assert.equal(blockers({ ciRuns: [], headMessage: 'fix: real change' }).pending.length, 1);
  // A green CI run on that commit (started by hand, say) still counts.
  assert.deepEqual(blockers({ headMessage: 'x [skip ci]' }).failed, []);
});

test('GitHub still working out mergeability waits', () => {
  assert.equal(blockers({ pr: { ...pr, mergeable: null, mergeable_state: 'unknown' } }).pending.length, 1);
});

const MERGE = 'def5678';
const merged = { number: PR, merge_commit_sha: MERGE, merged_at: '2026-12-25T00:00:00Z', base: { ref: 'main' }, head: { sha: SHA } };

test('a merge of a pull request that passed CI is fine', () => {
  assert.equal(auditMerge([merged], MERGE, [ci], REPO), null);
});

test('a direct push to main is reported', () => {
  assert.match(auditMerge([], MERGE, [], REPO), /without a pull request/);
});

test('a merge before CI passed on the last commit is reported', () => {
  assert.match(auditMerge([merged], MERGE, [], REPO), /merged before CI passed/);
  assert.match(auditMerge([merged], MERGE, [{ ...ci, conclusion: 'failure' }, ci], REPO), /merged before CI passed/);
  assert.match(auditMerge([merged], MERGE, [{ ...ci, status: 'in_progress', conclusion: null }], REPO), /merged before CI passed/);
});

test('squashMessage removes skip tokens nested inside other tokens', () => {
  const msg = squashMessage({ number: 7, title: 'fix: a [skip [skip ci]ci]', body: 'notes skip-checks: skip-checks: truetrue [ci [no ci]skip]' });
  assert.equal(hasSkipToken(msg.commit_title), false);
  assert.equal(hasSkipToken(msg.commit_message), false);
});

// Actions runs on the head commit (scripts/lib/headRuns.mjs).
const run = (over = {}) => ({
  id: 1, name: 'Staging SQL tests', path: '.github/workflows/staging-tests.yml', event: 'pull_request', head_sha: SHA,
  status: 'completed', conclusion: 'success', created_at: '2026-12-26T10:00:00Z', pull_requests: [{ number: PR, base: { ref: 'main' } }], ...over,
});

test('a run waiting in a concurrency queue has no check yet, and still keeps the merge waiting', () => {
  for (const status of ['queued', 'waiting', 'pending', 'requested', 'in_progress']) {
    const result = blockers({ actionsRuns: [run({ status, conclusion: null })] });
    assert.equal(result.failed.length, 0, status);
    assert.equal(result.pending.length, 1, status);
  }
  // A finished green run, or a run on another commit, is not in the way.
  assert.deepEqual(blockers({ actionsRuns: [run()] }), { failed: [], pending: [] });
  assert.deepEqual(blockers({ actionsRuns: [run({ status: 'queued', conclusion: null, head_sha: 'old' })] }), { failed: [], pending: [] });
});

test('a check skipped while the pull request was a draft waits for its ready-for-review run', () => {
  const skipped = run({ id: 1, conclusion: 'skipped', created_at: '2026-12-26T09:00:00Z' });
  // Marked ready, the new run not created yet: wait, do not pass.
  assert.equal(blockers({ actionsRuns: [skipped], checkRuns: [check, { name: 'Run the Staging SQL tests', status: 'completed', conclusion: 'skipped' }] }).pending.length, 1);
  // The ready-for-review run is newer: it decides.
  assert.deepEqual(blockers({ actionsRuns: [skipped, run({ id: 2, created_at: '2026-12-26T09:05:00Z' })] }), { failed: [], pending: [] });
  // A workflow that does not skip drafts (auto-merge.yml skips for other reasons) is not waited on.
  assert.deepEqual(blockers({ actionsRuns: [run({ path: '.github/workflows/auto-merge.yml', conclusion: 'skipped' })] }), { failed: [], pending: [] });
  // Another pull request's skipped run on the same commit does not hold this one.
  assert.deepEqual(blockers({ actionsRuns: [run({ conclusion: 'skipped', pull_requests: [{ number: 99, base: { ref: 'main' } }] })] }), { failed: [], pending: [] });
});

test('CI skipped while a draft waits once the pull request is ready, and refuses while it is still a draft', () => {
  const skippedCi = { ...ci, conclusion: 'skipped' };
  const ready = blockers({ ciRuns: [skippedCi] });
  assert.deepEqual(ready.failed, []);
  assert.ok(ready.pending.some((p) => p.startsWith('CI was skipped while this was a draft')));
  const draft = blockers({ pr: { ...pr, draft: true }, ciRuns: [skippedCi] });
  assert.ok(draft.failed.includes('it is a draft'));
  assert.ok(draft.failed.includes('CI skipped on the head commit'));
});

test('a draft-skipped run that sorts first does not hide the run that really ran on the same commit', () => {
  // Pushed and marked ready in the same second: two runs, one created_at, the skipped one listed first.
  const at = '2026-12-30T07:49:14Z';
  const skippedCi = { ...ci, id: 11, conclusion: 'skipped', created_at: at };
  const realCi = { ...ci, id: 12, created_at: at };
  const skippedRun = run({ id: 11, conclusion: 'skipped', created_at: at });
  const realRun = run({ id: 12, created_at: at });
  assert.deepEqual(blockers({ ciRuns: [skippedCi, realCi], actionsRuns: [skippedRun, realRun] }), { failed: [], pending: [] });
  // The real run is still judged: running keeps the merge waiting, a failure refuses it.
  const running = blockers({ ciRuns: [skippedCi, { ...realCi, status: 'in_progress', conclusion: null }], actionsRuns: [skippedRun, realRun] });
  assert.deepEqual(running.failed, []);
  assert.ok(running.pending.includes('CI is still running'));
  const cancelled = blockers({ ciRuns: [skippedCi, { ...realCi, conclusion: 'cancelled' }], actionsRuns: [skippedRun, realRun] });
  assert.ok(cancelled.failed.includes('CI cancelled on the head commit'));
  // Only skipped runs: still waiting for the ready-for-review run.
  const onlySkipped = blockers({ ciRuns: [skippedCi, { ...skippedCi, id: 13 }], actionsRuns: [skippedRun, run({ id: 13, conclusion: 'skipped', created_at: at })] });
  assert.ok(onlySkipped.pending.some((p) => p.includes('skipped while this was a draft')));
});

test('a change to the head-run rules counts as a CI change', () => {
  const files = [{ filename: 'scripts/lib/headRuns.mjs', status: 'modified' }];
  assert.ok(blockers({ files }).failed.some((f) => f.startsWith('it changes what CI checks')));
  assert.equal(blockers({ files, allowCiChanges: true }).failed.length, 0);
});
