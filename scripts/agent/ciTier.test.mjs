import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyChanges } from './ciTier.mjs';

test('docs and marketing markdown skip the install', () => {
  const result = classifyChanges([
    'docs/ops/actions-minutes.md',
    'marketing/README.md',
    'README.md',
  ]);
  assert.equal(result.tier, 'none');
});

test('a workflow file is not a docs-only diff', () => {
  const result = classifyChanges(['.github/workflows/pr-title.yml']);
  assert.equal(result.tier, 'fast');
});

test('core logic stays on the fast tier', () => {
  const result = classifyChanges([
    'packages/core/profile.js',
    'supabase/migrations/20261017000000_example.sql',
  ]);
  assert.equal(result.tier, 'fast');
});

test('an app change is full', () => {
  assert.equal(classifyChanges(['apps/web/src/components/Save.jsx'], { branch: 'agent/x' }).tier, 'full');
  assert.equal(classifyChanges(['apps/web/src/styles/app.css'], { branch: 'agent/x' }).tier, 'full');
});

test('a full-ci marker in the commit message raises the tier', () => {
  const docs = classifyChanges(['docs/ops/agent-worktrees.md'], {
    commitMessage: 'docs: note the move\n\n[full-ci]',
  });
  assert.equal(docs.tier, 'full');
});


test('the iPhone app, the marketing site and the Workers stay on fast', () => {
  assert.equal(classifyChanges(['apps/mobile/app/(tabs)/index.tsx']).tier, 'fast');
  assert.equal(classifyChanges(['apps/website/index.html', 'apps/website/functions/_middleware.js']).tier, 'fast');
  assert.equal(classifyChanges(['apps/web/workers/tmdb-proxy/src/index.js']).tier, 'fast');
  assert.equal(classifyChanges(['apps/mobile/app/settings.tsx', 'packages/core/copy/settingsView.js']).tier, 'fast');
});

test('anything the web app renders is still full', () => {
  assert.equal(classifyChanges(['apps/mobile/app/settings.tsx', 'apps/web/src/App.jsx']).tier, 'full');
  assert.equal(classifyChanges(['apps/web/package.json']).tier, 'full');
  assert.equal(classifyChanges(['packages/ui/Button.jsx']).tier, 'full');
  assert.equal(classifyChanges(['apps/mobile/lib/tokens.ts']).tier, 'full');
  assert.equal(classifyChanges(['packages/core/tokens.js']).tier, 'full');
});

test('a dependency bump is full', () => {
  assert.equal(classifyChanges(['package.json', 'pnpm-lock.yaml']).tier, 'full');
});
