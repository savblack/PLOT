import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isConventional, titleProblems } from '../../../../scripts/lib/prTitle.mjs';
import { headPassedCi, mainTier, mergedPull } from '../../../../scripts/ci-already-tested.mjs';

test('conventional subjects pass, with or without a scope', () => {
  for (const ok of [
    'feat: add the thing',
    'fix(web): keep the filter when the list reloads',
    'chore(main): release mobile 1.9.0',
    'build(deps): bump the app-minor-patch group with 12 updates',
    'content(website): reword the pricing page',
    'refactor(core)!: drop the old hook',
    'ci: cut scheduled and duplicate Actions runs',
  ]) assert.equal(isConventional(ok), true, ok);
});

test('anything else fails', () => {
  for (const bad of [
    'Show watch status chips on list titles',
    'Fix: capital type',
    'feature: not a listed type',
    'fix(web) missing colon',
    'fix(web):no space',
    'fix(): empty scope',
    'fix: ',
    '',
    undefined,
  ]) assert.equal(isConventional(bad), false, String(bad));
});

test('the title is always judged; the commit subject only when it is the one that lands', () => {
  assert.deepEqual(titleProblems({ title: 'fix: a', commitSubjects: ['wip', 'more wip'] }), []);
  assert.equal(titleProblems({ title: 'fix: a', commitSubjects: ['wip'] }).length, 1);
  assert.equal(titleProblems({ title: 'Oops', commitSubjects: ['fix: a'] }).length, 1);
  assert.equal(titleProblems({ title: 'Oops', commitSubjects: ['wip'] }).length, 2);
  assert.deepEqual(titleProblems({ title: 'fix: a' }), []);
});

const SHA = 'merge1';
const pull = { number: 7, merge_commit_sha: SHA, merged_at: '2026-12-22T00:00:00Z', base: { ref: 'main' }, head: { sha: 'head1' } };

test('a main commit maps to the one pull request it is the squash of', () => {
  assert.equal(mergedPull([pull], SHA), pull);
  // Merely containing the commit, unmerged, or merged somewhere else: not it.
  assert.equal(mergedPull([{ ...pull, merge_commit_sha: 'other' }], SHA), null);
  assert.equal(mergedPull([{ ...pull, merged_at: null }], SHA), null);
  assert.equal(mergedPull([{ ...pull, base: { ref: 'x' } }], SHA), null);
  assert.equal(mergedPull([pull, { ...pull, number: 8 }], SHA), null);
  assert.equal(mergedPull([], SHA), null);
});

test('only the newest pull_request run of the CI file on that head, from this repo, vouches for it', () => {
  const run = { path: '.github/workflows/ci.yml', event: 'pull_request', head_sha: 'head1', status: 'completed', conclusion: 'success', head_repository: { full_name: 'o/r' } };
  assert.equal(headPassedCi([run], 'head1', 'o/r'), true);
  assert.equal(headPassedCi([{ ...run, conclusion: 'failure' }, run], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([{ ...run, status: 'in_progress', conclusion: null }, run], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([{ ...run, path: '.github/workflows/ci-copy.yml' }], 'head1', 'o/r'), false);
  // A draft pull request's run is skipped at the job level. That is not a
  // pass, and it does not hide the run that tested the same commit.
  const skipped = { ...run, conclusion: 'skipped' };
  assert.equal(headPassedCi([skipped, run], 'head1', 'o/r'), true);
  assert.equal(headPassedCi([run, skipped], 'head1', 'o/r'), true);
  assert.equal(headPassedCi([skipped, { ...run, conclusion: 'failure' }], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([skipped], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([{ ...run, event: 'workflow_dispatch' }], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([{ ...run, head_sha: 'old' }], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([{ ...run, head_repository: { full_name: 'fork/r' } }], 'head1', 'o/r'), false);
  assert.equal(headPassedCi([], 'head1', 'o/r'), false);
});

test('main skips what the pull request proved, and still checks a new combination', () => {
  // Level with main: same files, already passed.
  assert.equal(mainTier({ tier: 'full', sameTree: true, headPassed: true }), 'none');
  assert.equal(mainTier({ tier: 'fast', sameTree: true, headPassed: true }), 'none');
  // Behind main: lint, tests and the build run on the combination; the
  // browser tests already passed on the pull request's head.
  assert.equal(mainTier({ tier: 'full', sameTree: false, headPassed: true }), 'fast');
  assert.equal(mainTier({ tier: 'fast', sameTree: false, headPassed: true }), 'fast');
  // Never vouched for: the tier is left alone, whatever the tree.
  assert.equal(mainTier({ tier: 'full', sameTree: true, headPassed: false }), 'full');
  assert.equal(mainTier({ tier: 'full', sameTree: false, headPassed: false }), 'full');
  assert.equal(mainTier({ tier: 'none', sameTree: false, headPassed: true }), 'none');
});
