import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsRunId, ciWillWake, judgeChecks, judgeCodeql, worthWaiting } from '../../../../scripts/auto-merge.mjs';
import { headRunsPending } from '../../../../scripts/lib/headRuns.mjs';

const SHA = 'abc';
const codeql = { name: 'CodeQL', status: 'completed', conclusion: 'success', app: { slug: 'github-advanced-security' } };
const PR = 7;
const ci = { path: '.github/workflows/ci.yml', event: 'pull_request', head_sha: SHA, status: 'completed', conclusion: 'success', pull_requests: [{ number: PR, base: { ref: 'main' } }] };
const judge = (runs, statuses, wf) => judgeChecks(runs, statuses, wf, SHA, PR);

test('real CodeQL and CI results pass', () => {
  assert.deepEqual(judge([codeql], [], [ci]), { pending: [], failed: [], missing: [] });
});

test('a workflow job named "CodeQL" does not count as the real CodeQL scan', () => {
  const fake = { ...codeql, app: { slug: 'github-actions' } };
  assert.deepEqual(judge([fake], [], [ci]).missing, ['CodeQL']);
});

test('a run from another workflow file does not count as CI, whatever it is called', () => {
  const other = { ...ci, path: '.github/workflows/ci-copy.yml' };
  assert.deepEqual(judge([codeql], [], [other]).missing, ['CI']);
});

test('a CI run started by hand or for another commit does not count', () => {
  assert.deepEqual(judge([codeql], [], [{ ...ci, event: 'workflow_dispatch' }]).missing, ['CI']);
  assert.deepEqual(judge([codeql], [], [{ ...ci, head_sha: 'old' }]).missing, ['CI']);
});

test('a green run from a PR with the same head but a decoy base does not count', () => {
  // A pull_request run uses its base branch's ci.yml, so a decoy base can make it exit 0.
  const decoy = { ...ci, pull_requests: [{ number: 99, base: { ref: 'x' } }] };
  assert.deepEqual(judge([codeql], [], [decoy]).missing, ['CI']);
  // Newest first: the decoy pass must not hide this PR's real failure.
  assert.deepEqual(judge([codeql], [], [decoy, { ...ci, conclusion: 'failure' }]).failed, ['CI (failure)']);
  // Another PR's run against main does not vouch for this one either.
  assert.deepEqual(judge([codeql], [], [{ ...ci, pull_requests: [{ number: 8, base: { ref: 'main' } }] }]).missing, ['CI']);
});

test('a push run counts only when it is a push to main', () => {
  const push = { ...ci, event: 'push', pull_requests: [] };
  assert.deepEqual(judge([codeql], [], [{ ...push, head_branch: 'main' }]).missing, []);
  assert.deepEqual(judge([codeql], [], [{ ...push, head_branch: 'x' }]).missing, ['CI']);
});

test('the latest CI run decides: a newer failure beats an older pass', () => {
  const r = judge([codeql], [], [{ ...ci, conclusion: 'failure' }, ci]);
  assert.deepEqual(r.failed, ['CI (failure)']);
});

test('a status that merely borrows a name still fails the PR when red', () => {
  const st = { context: 'CI', state: 'failure', creator: { login: 'savblack' } };
  assert.deepEqual(judge([codeql], [st], [ci]).failed, ['CI (failure)']);
});

test('any failing run with a required name fails, even beside a passing one', () => {
  const failing = { ...codeql, conclusion: 'failure' };
  assert.deepEqual(judge([codeql, failing], [], [ci]).failed, ['CodeQL (failure)']);
});

test('pending checks are waited on, not treated as missing', () => {
  const r = judge([{ ...codeql, status: 'in_progress', conclusion: null }], [], [{ ...ci, status: 'in_progress', conclusion: null }]);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.pending.sort(), ['CI', 'CodeQL']);
});

const KEY = 'dynamic/github-code-scanning/codeql:analyze';
const analysis = (category, extra = {}) => ({ commit_sha: 'abc', tool: { name: 'CodeQL' }, analysis_key: KEY, category, error: '', ...extra });
const both = [analysis('/language:javascript-typescript'), analysis('/language:actions')];

test('CodeQL: both default-setup analyses of this exact commit and no open alerts pass', () => {
  assert.deepEqual(judgeCodeql(both, 'abc', 0), []);
});

test('CodeQL: a missing language, an older commit or an errored scan waits', () => {
  assert.equal(judgeCodeql([both[1]], 'abc', 0).length, 1);
  assert.equal(judgeCodeql(both.map((a) => ({ ...a, commit_sha: 'old' })), 'abc', 0).length, 2);
  assert.match(judgeCodeql([analysis('/language:javascript-typescript', { error: 'boom' }), both[1]], 'abc', 0)[0], /errored/);
});

test('CodeQL: an uploaded result under another key blocks, and so does any open alert', () => {
  const uploaded = analysis('/language:javascript-typescript', { analysis_key: '.github/workflows/fake.yml:scan' });
  assert.match(judgeCodeql([...both, uploaded], 'abc', 0)[0], /did not come from GitHub's own setup/);
  assert.match(judgeCodeql(both, 'abc', 1)[0], /open code-scanning alert/);
});

test('an Actions check run names its run; other apps and odd URLs do not', () => {
  const run = { app: { slug: 'github-actions' }, html_url: 'https://github.com/o/r/actions/runs/123/job/456' };
  assert.equal(actionsRunId(run), '123');
  assert.equal(actionsRunId({ ...run, html_url: 'https://github.com/o/r/actions/runs/123' }), '123');
  assert.equal(actionsRunId({ ...run, app: { slug: 'cloudflare-pages' } }), null);
  assert.equal(actionsRunId({ ...run, html_url: 'https://example.com/actions/runs/abc/job/1' }), null);
});

test('a marked CI run still going will start the workflow again, so there is nothing to wait for', () => {
  const going = { ...ci, status: 'in_progress', conclusion: null };
  assert.equal(ciWillWake([{ ...going, display_title: 'fix(web): x [agent-fix]' }], SHA, PR), true);
  // Started before the label was added: its title carries no mark, so nothing will wake the workflow.
  assert.equal(ciWillWake([{ ...going, display_title: 'fix(web): x' }], SHA, PR), false);
  // Finished, for another commit, or for another PR: not a wake-up to count on.
  assert.equal(ciWillWake([{ ...ci, display_title: 'fix(web): x [agent-fix]' }], SHA, PR), false);
  assert.equal(ciWillWake([{ ...going, display_title: 'x [agent-fix]', head_sha: 'old' }], SHA, PR), false);
  assert.equal(ciWillWake([{ ...going, display_title: 'x [agent-fix]', pull_requests: [{ number: 8, base: { ref: 'main' } }] }], SHA, PR), false);
  assert.equal(ciWillWake([], SHA, PR), false);
});

test('it waits only when running checks are all that is in the way and nothing else will wake it', () => {
  const soft = ['waiting on CodeQL'];
  assert.equal(worthWaiting({ hard: [], soft, ciWillWake: false }), true);
  assert.equal(worthWaiting({ hard: [], soft, ciWillWake: true }), false);
  assert.equal(worthWaiting({ hard: ['failed: CI (failure)'], soft, ciWillWake: false }), false);
  assert.equal(worthWaiting({ hard: ['1 unresolved review thread(s)'], soft: [], ciWillWake: false }), false);
  assert.equal(worthWaiting({ hard: [], soft: [], ciWillWake: false }), false);
});

test('a skipped CI run on a candidate (always ready) waits for the ready-for-review run', () => {
  assert.deepEqual(judge([codeql], [], [{ ...ci, conclusion: 'skipped' }]), { pending: ['CI'], failed: [], missing: [] });
});

test('auto-merge waits on queued runs on the head, but never on its own', () => {
  const own = { id: 5, name: 'Auto-merge agent fixes', path: '.github/workflows/auto-merge.yml', event: 'workflow_run', head_sha: SHA, status: 'in_progress' };
  const ownEarlier = { ...own, id: 4, status: 'queued' };
  const staging = { id: 6, name: 'Staging SQL tests', path: '.github/workflows/staging-tests.yml', event: 'pull_request', head_sha: SHA, status: 'queued' };
  const opts = { sha: SHA, prNumber: PR, draft: false, ignoreRunIds: ['5'], ignorePaths: ['.github/workflows/auto-merge.yml'] };
  assert.deepEqual(headRunsPending([own, ownEarlier], opts), []);
  assert.equal(headRunsPending([own, staging], opts).length, 1);
});
