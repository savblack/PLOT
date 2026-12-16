// Print the edge functions to redeploy after a push to main, space separated
// on one line (empty when there is nothing to deploy).
//
//   node scripts/changed-edge-functions.mjs --base <sha> --head <sha>
//   node scripts/changed-edge-functions.mjs --requested "title-page og-card"
//   node scripts/changed-edge-functions.mjs --requested all
//
// Used by .github/workflows/supabase-deploy.yml. The rules are in
// scripts/lib/edgeFunctionDeploy.mjs. Read-only: it only lists directories and
// asks git for a file list.
//
// If the base commit is unknown to this checkout (a force push, a first push),
// it plans every function rather than guessing what changed.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  EXTERNAL_INPUTS, SAFE_NAME, buildImportGraph, changedConfigFunctions, parseRequestedFunctions, planFunctionDeploy,
} from './lib/edgeFunctionDeploy.mjs';

const FUNCTIONS = 'supabase/functions';
const CONFIG = 'supabase/config.toml';
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};

// A directory is a deployable function when it is not private (`_shared`) and
// has an entry point.
const functionDirs = readdirSync(FUNCTIONS).filter((d) => {
  if (d.startsWith('_')) return false;
  const dir = join(FUNCTIONS, d);
  return statSync(dir).isDirectory() && existsSync(join(dir, 'index.ts'));
});

const requested = arg('requested');
if (requested !== undefined) {
  const { names, rejected } = parseRequestedFunctions(requested, functionDirs);
  if (rejected.length) {
    console.error(`Not a function in supabase/functions: ${rejected.join(', ')}`);
    process.exit(1);
  }
  console.log(names.join(' '));
  process.exit(0);
}

const base = arg('base');
const head = arg('head') || 'HEAD';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const known = (sha) => {
  if (!sha || /^0+$/.test(sha)) return false;
  try { git('cat-file', '-e', `${sha}^{commit}`); return true; } catch { return false; }
};

if (!known(base)) {
  console.error(`Base commit ${base || '(none)'} is not in this checkout: planning every function.`);
  console.log(functionDirs.filter((d) => SAFE_NAME.test(d)).sort().join(' '));
  process.exit(0);
}

// --no-renames: a file moved from one function to another must list BOTH paths,
// or the function it left would not be redeployed.
const changedFiles = git(
  'diff', '--name-only', '--no-renames', base, head, '--',
  FUNCTIONS, CONFIG, ...EXTERNAL_INPUTS,
).split('\n').map((s) => s.trim()).filter(Boolean);

let configFunctions = [];
if (changedFiles.includes(CONFIG)) {
  let baseToml = '';
  try { baseToml = git('show', `${base}:${CONFIG}`); } catch { /* new file: every block is "changed" */ }
  configFunctions = changedConfigFunctions(baseToml, readFileSync(CONFIG, 'utf8'));
}

// Source text of every non-test file under supabase/functions, so a change to a
// _shared file can be traced to the functions that import it.
const sources = new Map();
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(ts|js|mjs)$/.test(entry)) sources.set(full.split('\\').join('/'), readFileSync(full, 'utf8'));
  }
};
walk(FUNCTIONS);
const graph = buildImportGraph(sources);

const { all, names } = planFunctionDeploy({ changedFiles, functionDirs, configFunctions, graph });
if (all) console.error('A root-level functions file changed (deno.json or similar): planning every function.');
console.log(names.join(' '));
