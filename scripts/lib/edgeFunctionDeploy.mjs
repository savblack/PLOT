// Pure helpers behind scripts/changed-edge-functions.mjs.
//
// Which edge functions must be redeployed after a push to main? Redeploying all
// of them every time would put every function through Supabase's bundler on
// every merge, and a bundling failure is invisible to `pnpm run edge:check`
// (issue #1136). So only the functions a push could have changed are named.
//
// Split out so the rules can be unit-tested: apps/web/tests/unit/edgeFunctionDeploy.test.js.

const FUNCTIONS_DIR = 'supabase/functions/';
const CONFIG_FILE = 'supabase/config.toml';

/**
 * Files outside supabase/ that a function imports. A change to one can alter a
 * deployed function, so the workflow's `paths:` filter watches them and the
 * planner diffs them. Which functions they reach comes from the import graph.
 *
 * Keep in step with the imports: the test in edgeFunctionDeploy.test.js scans
 * supabase/functions for any import that leaves supabase/ (outside a test file)
 * and fails when one is not listed here. The same paths are in the `paths:`
 * filter of .github/workflows/supabase-deploy.yml.
 */
export const EXTERNAL_INPUTS = [
  'marketing/seo/noindex-slugs.json', // read by _shared/titlePlotContent.ts
  'packages/core/brevoLifecycle.js', // read by brevo-lifecycle
];

// A function name becomes a shell argument in the workflow, so anything outside
// this shape is dropped rather than passed along. Supabase accepts letters,
// digits, `-` and `_`.
export const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/**
 * Each `[functions.<name>]` block in config.toml, as name -> the block's text
 * (header line to the next header). Comparing two versions' blocks is how a
 * config edit is traced to the functions it touches, including a block that was
 * deleted or renamed.
 *
 * @param {string} toml
 * @returns {Map<string, string>}
 */
export function functionBlocks(toml) {
  const blocks = new Map();
  const lines = String(toml ?? '').split('\n');
  let name = null;
  let buf = [];
  const flush = () => { if (name !== null) blocks.set(name, buf.join('\n').trim()); };
  for (const line of lines) {
    const header = /^\[([^\]]+)\]/.exec(line);
    if (header) {
      flush();
      const fn = /^functions\.([A-Za-z0-9_-]+)$/.exec(header[1].trim());
      name = fn ? fn[1] : null;
      buf = [line];
    } else if (name !== null) {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

/**
 * Function names whose `[functions.<name>]` block differs between two versions
 * of config.toml (added, removed, renamed or edited). A config edit that does
 * not touch a function block, such as an [auth] setting, names nothing.
 *
 * @param {string} baseToml
 * @param {string} headToml
 * @returns {string[]}
 */
export function changedConfigFunctions(baseToml, headToml) {
  const before = functionBlocks(baseToml);
  const after = functionBlocks(headToml);
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].filter((n) => before.get(n) !== after.get(n)).sort();
}

const IMPORT_RE = /(?:\bfrom|\bimport|\bexport\s*\*\s*from)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const EXTENSIONS = ['', '.ts', '.js', '.mjs', '.json', '/index.ts', '/index.js'];
const isTestFile = (f) => /\.test\.[a-z]+$/.test(f);

const normalize = (path) => {
  const out = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
};

/**
 * Which files each file imports, by relative path. Only relative specifiers are
 * followed (`npm:`, `jsr:` and `https:` imports are not repo files). A target
 * that is not in `files` (a file outside supabase/functions) is kept as a leaf
 * node, so a changed external file can still be matched.
 *
 * @param {Map<string, string>} files repo-relative path -> source text
 * @returns {Map<string, Set<string>>}
 */
export function buildImportGraph(files) {
  const graph = new Map();
  for (const [file, text] of files) {
    const deps = new Set();
    const dir = file.split('/').slice(0, -1).join('/');
    for (const m of String(text).matchAll(IMPORT_RE)) {
      const base = normalize(`${dir}/${m[1]}`);
      const hit = EXTENSIONS.map((e) => base + e).find((c) => files.has(c));
      deps.add(hit ?? base);
    }
    graph.set(file, deps);
  }
  return graph;
}

/**
 * Functions whose code reaches one of `changed`, following imports all the way
 * down (a function imports _shared/a.ts, which imports _shared/b.ts). Test files
 * are never part of a deploy and do not count.
 *
 * @param {Map<string, Set<string>>} graph from buildImportGraph
 * @param {string[]} changed repo-relative paths
 * @param {string[]} functionDirs
 * @returns {string[]}
 */
export function functionsReaching(graph, changed, functionDirs) {
  const targets = new Set(changed.filter((f) => !isTestFile(f)));
  if (!targets.size) return [];
  const hit = [];
  for (const name of functionDirs) {
    const prefix = `${FUNCTIONS_DIR}${name}/`;
    const stack = [...graph.keys()].filter((f) => f.startsWith(prefix) && !isTestFile(f));
    const seen = new Set(stack);
    let reached = false;
    while (stack.length && !reached) {
      const file = stack.pop();
      if (targets.has(file)) { reached = true; break; }
      for (const dep of graph.get(file) ?? []) {
        if (!seen.has(dep) && !isTestFile(dep)) { seen.add(dep); stack.push(dep); }
      }
    }
    if (reached) hit.push(name);
  }
  return hit.sort();
}

/**
 * @param {object} input
 * @param {string[]} input.changedFiles Repo-relative paths changed by the push.
 * @param {string[]} input.functionDirs Function directories that exist now.
 * @param {string[]} [input.configFunctions] From changedConfigFunctions().
 * @param {Map<string, Set<string>>} [input.graph] From buildImportGraph(). Without
 *   one, a changed _shared or external file reaches no function.
 * @returns {{ all: boolean, names: string[] }}
 *   `all` is true when a file at the root of supabase/functions changed
 *   (deno.json, an import map). `names` is then the full list; otherwise the
 *   functions whose own files changed plus those that import a changed shared
 *   or external file, however deep.
 */
export function planFunctionDeploy({ changedFiles, functionDirs, configFunctions = [], graph = new Map() }) {
  const existing = new Set(functionDirs.filter((d) => SAFE_NAME.test(d)));
  const wanted = new Set();
  const sharedOrExternal = [];
  let all = false;

  for (const file of changedFiles) {
    if (file === CONFIG_FILE) {
      for (const name of configFunctions) if (existing.has(name)) wanted.add(name);
      continue;
    }
    if (EXTERNAL_INPUTS.includes(file)) { sharedOrExternal.push(file); continue; }
    if (!file.startsWith(FUNCTIONS_DIR)) continue;
    if (isTestFile(file)) continue; // tests are not part of a deploy
    const parts = file.slice(FUNCTIONS_DIR.length).split('/');
    const top = parts[0];
    if (parts.length === 1) {
      all = true; // root-level file (deno.json, an import map)
    } else if (top.startsWith('_')) {
      sharedOrExternal.push(file); // traced through the import graph
    } else if (existing.has(top)) {
      wanted.add(top);
    }
    // Anything else is a function that no longer exists. It is not undeployed.
  }
  for (const name of functionsReaching(graph, sharedOrExternal, [...existing])) wanted.add(name);

  const names = all ? [...existing] : [...wanted];
  return { all, names: names.sort() };
}

/**
 * Turn the manual-run `functions` input into a deploy list.
 * `all` means every function; otherwise names separated by spaces or commas.
 * Unknown or unsafe names are reported back rather than silently dropped, so a
 * typo in a manual run fails loudly instead of deploying nothing.
 *
 * @param {string} input
 * @param {string[]} functionDirs
 * @returns {{ names: string[], rejected: string[] }}
 */
export function parseRequestedFunctions(input, functionDirs) {
  const existing = new Set(functionDirs.filter((d) => SAFE_NAME.test(d)));
  const raw = String(input ?? '').trim();
  if (!raw) return { names: [], rejected: [] };
  if (raw.toLowerCase() === 'all') return { names: [...existing].sort(), rejected: [] };
  const asked = [...new Set(raw.split(/[\s,]+/).filter(Boolean))];
  return {
    names: asked.filter((n) => existing.has(n)).sort(),
    rejected: asked.filter((n) => !existing.has(n)),
  };
}
