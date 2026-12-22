import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  EXTERNAL_INPUTS, buildImportGraph, changedConfigFunctions, functionBlocks, functionsReaching,
  parseRequestedFunctions, planFunctionDeploy,
} from '../../../../scripts/lib/edgeFunctionDeploy.mjs';

// Which edge functions does a push to main redeploy? Too few and production
// keeps running old code (title-page sat on v1254 after #1950 to #1956 changed
// it). Too many and every merge puts every function through Supabase's bundler,
// where a failure is invisible to `pnpm run edge:check` (issue #1136).

const DIRS = ['og-card', 'send-push', 'title-page'];

test('a change inside one function redeploys that function only', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/functions/title-page/index.ts', 'supabase/functions/title-page/render.ts'],
    functionDirs: DIRS,
  });
  assert.deepEqual(plan, { all: false, names: ['title-page'] });
});

test('two functions changed redeploys both, in a stable order', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/functions/send-push/index.ts', 'supabase/functions/og-card/index.ts'],
    functionDirs: DIRS,
  });
  assert.deepEqual(plan.names, ['og-card', 'send-push']);
});

// A small repo: og-card and title-page share a helper, which imports a deeper
// one; send-push uses neither. noindex.json lives outside supabase/.
const SOURCES = new Map([
  ['supabase/functions/og-card/index.ts', "import { card } from '../_shared/card.ts';"],
  ['supabase/functions/title-page/index.ts', "import { page } from '../_shared/page.ts';\nimport { card } from '../_shared/card.ts';"],
  ['supabase/functions/send-push/index.ts', "import { push } from '../_shared/push.ts';\nimport x from 'npm:zod';"],
  ['supabase/functions/_shared/card.ts', "export { deep } from './deep.ts';"],
  ['supabase/functions/_shared/deep.ts', 'export const deep = 1;'],
  ['supabase/functions/_shared/page.ts', "import n from '../../../marketing/seo/noindex-slugs.json' with { type: 'json' };"],
  ['supabase/functions/_shared/push.ts', 'export const push = 1;'],
  ['supabase/functions/_shared/card.test.ts', "import { card } from './card.ts';"],
]);
const GRAPH = buildImportGraph(SOURCES);

test('a change to a shared file redeploys only the functions that import it, however deep', () => {
  const at = (file) => planFunctionDeploy({ changedFiles: [file], functionDirs: DIRS, graph: GRAPH });
  assert.deepEqual(at('supabase/functions/_shared/card.ts'), { all: false, names: ['og-card', 'title-page'] });
  assert.deepEqual(at('supabase/functions/_shared/deep.ts'), { all: false, names: ['og-card', 'title-page'] });
  assert.deepEqual(at('supabase/functions/_shared/push.ts'), { all: false, names: ['send-push'] });
});

test('a changed test file deploys nothing', () => {
  const plan = planFunctionDeploy({ changedFiles: ['supabase/functions/_shared/card.test.ts', 'supabase/functions/og-card/index.test.ts'], functionDirs: DIRS, graph: GRAPH });
  assert.deepEqual(plan, { all: false, names: [] });
});

test('npm: and other non-relative imports are not followed', () => {
  assert.deepEqual([...GRAPH.get('supabase/functions/send-push/index.ts')], ['supabase/functions/_shared/push.ts']);
});

test('a file at the root of supabase/functions (deno.json, an import map) redeploys every function', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/functions/deno.json'],
    functionDirs: DIRS,
  });
  assert.equal(plan.all, true);
  assert.deepEqual(plan.names, DIRS);
});

test('a deleted function is not redeployed and not undeployed', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/functions/retired-fn/index.ts'],
    functionDirs: DIRS,
  });
  assert.deepEqual(plan, { all: false, names: [] });
});

const TOML = (extra = '') => `[auth]
enabled = true

[functions.title-page]
verify_jwt = false

[functions.og-card]
verify_jwt = true
${extra}`;

test('a config.toml edit outside any function block names nothing', () => {
  const head = TOML().replace('enabled = true', 'enabled = false');
  assert.deepEqual(changedConfigFunctions(TOML(), head), []);
});

test('a config.toml edit redeploys only the function whose block changed', () => {
  const head = TOML().replace('[functions.title-page]\nverify_jwt = false', '[functions.title-page]\nverify_jwt = true');
  const names = changedConfigFunctions(TOML(), head);
  assert.deepEqual(names, ['title-page']);
  assert.deepEqual(
    planFunctionDeploy({ changedFiles: ['supabase/config.toml'], functionDirs: DIRS, configFunctions: names }),
    { all: false, names: ['title-page'] },
  );
});

test('a function block that was deleted or renamed still redeploys that function', () => {
  // Deleting `verify_jwt = false` puts production back to the default of true.
  // Reading only the new file would never name the function.
  const without = TOML().replace('[functions.title-page]\nverify_jwt = false\n\n', '');
  assert.deepEqual(changedConfigFunctions(TOML(), without), ['title-page']);
  const renamed = TOML().replace('[functions.title-page]', '[functions.title-pages]');
  assert.deepEqual(changedConfigFunctions(TOML(), renamed), ['title-page', 'title-pages']);
  assert.deepEqual([...functionBlocks(TOML()).keys()], ['title-page', 'og-card']);
});

test('a file a function imports from outside supabase/ redeploys the functions that reach it', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['marketing/seo/noindex-slugs.json'],
    functionDirs: DIRS,
    graph: GRAPH,
  });
  assert.deepEqual(plan, { all: false, names: ['title-page'] });
});

// If a function starts importing a new file from outside supabase/functions and
// nobody adds it to EXTERNAL_INPUTS (and the workflow's `paths:`), a change to
// that file silently never reaches production. This is the guard.
test('every non-test import from outside supabase/functions is listed in EXTERNAL_INPUTS', () => {
  const root = join(import.meta.dirname, '../../../..');
  const fnRoot = join(root, 'supabase/functions');
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|js|mjs)$/.test(entry) && !/\.test\.|\.generated\./.test(entry)) files.push(full);
    }
  };
  walk(fnRoot);
  const found = new Set();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:from|import\()\s*['"]((?:\.\.\/)+[^'"]+)['"]/g)) {
      const target = relative(root, join(file, '..', m[1]));
      if (!target.startsWith('supabase/')) found.add(target);
    }
  }
  const unlisted = [...found].filter((f) => !EXTERNAL_INPUTS.includes(f));
  assert.deepEqual(unlisted, [], 'add these to EXTERNAL_INPUTS and to paths: in supabase-deploy.yml');
});

test('files outside the functions folder change nothing', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/migrations/20261215120000_notion_mirror_daily.sql', 'README.md'],
    functionDirs: DIRS,
  });
  assert.deepEqual(plan, { all: false, names: [] });
});

test('a function directory with capital letters is still deployed', () => {
  assert.deepEqual(planFunctionDeploy({ changedFiles: ['supabase/functions/MyFn/index.ts'], functionDirs: ['MyFn'] }).names, ['MyFn']);
});

test('a directory name that is not shell-safe is never planned', () => {
  const plan = planFunctionDeploy({
    changedFiles: ['supabase/functions/x; rm -rf/index.ts', 'supabase/functions/deno.json'],
    functionDirs: ['x; rm -rf', ...DIRS],
  });
  assert.deepEqual(plan.names, DIRS);
});

test('a manual run: "all", a list of names, and a typo that must fail loudly', () => {
  assert.deepEqual(parseRequestedFunctions('all', DIRS), { names: DIRS, rejected: [] });
  assert.deepEqual(parseRequestedFunctions('title-page, og-card', DIRS), { names: ['og-card', 'title-page'], rejected: [] });
  assert.deepEqual(parseRequestedFunctions('title-pge', DIRS), { names: [], rejected: ['title-pge'] });
  assert.deepEqual(parseRequestedFunctions('', DIRS), { names: [], rejected: [] });
});

// The planner is only as good as the import graph. If a form of import it does
// not understand hides a file from it, a change to that file would deploy
// nothing. So: every non-test file under supabase/functions that is not a
// function's own must be reached by at least one function. Anything listed in
// UNUSED is dead code on purpose.
test('the import graph reaches every shared file some function uses', () => {
  const root = join(import.meta.dirname, '../../../..');
  const sources = new Map();
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|js|mjs)$/.test(entry)) sources.set(relative(root, full), readFileSync(full, 'utf8'));
    }
  };
  walk(join(root, 'supabase/functions'));
  const graph = buildImportGraph(sources);
  const dirs = readdirSync(join(root, 'supabase/functions')).filter((d) => !d.startsWith('_') && statSync(join(root, 'supabase/functions', d)).isDirectory());
  const shared = [...sources.keys()].filter((f) => f.startsWith('supabase/functions/_shared/') && !/\.test\./.test(f));
  // Not dead: these four are the copy contract and its date helpers, which
  // the Node marketing pipeline imports (marketing/copy/schema.mjs,
  // marketing/lib/dates.mjs, marketing/publish/payload.mjs). They live here
  // because the Notion review functions used to share them. Since those were
  // removed on 2026-12-22 no edge function imports them, so a change to one
  // deploys nothing, which is correct.
  const UNUSED = new Set([
    'supabase/functions/_shared/articleRules.js',
    'supabase/functions/_shared/copySchema.js',
    'supabase/functions/_shared/etTime.js',
    'supabase/functions/_shared/reviewTitle.js',
  ]);
  const unreached = shared.filter((f) => !UNUSED.has(f) && functionsReaching(graph, [f], dirs).length === 0);
  assert.deepEqual(unreached, [], 'the planner cannot see which function uses these; teach buildImportGraph the import form, or list them as UNUSED');
});
