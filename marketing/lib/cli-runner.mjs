import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';

// Central place to build and validate CLI invocations for the copy worker.
// Both d1caa11 (Claude's variadic --allowedTools swallowed the
// prompt) and 31f4d72 (Codex removed a flag this code still passed) were
// CLI-shape bugs that broke a live batch mid-run. preflight() below exists to
// catch that class of bug before the real, expensive/mutating call runs, not
// after — it checks that every flag we're about to pass still appears in the
// CLI's own --help text.

const hasCommand = (command) => spawnSync('which', [command], { stdio: 'ignore' }).status === 0;

// Copy workers read third-party research. Give them only the environment needed
// to start the selected model CLI, never database, email or publishing secrets.
const SAFE_ENV_KEYS = [
  'ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_HOME', 'HOME', 'LANG',
  'LC_ALL', 'PATH', 'SHELL', 'TERM', 'TMPDIR', 'USER', 'XAI_API_KEY',
  'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
];

export const copyWorkerEnv = (env = process.env) => Object.fromEntries(
  SAFE_ENV_KEYS.flatMap((key) => env[key] ? [[key, env[key]]] : []),
);

// Each runner declares how to build its argv and which flags to verify.
// Variadic flags (they consume all following argv, e.g. claude's
// --allowedTools) are commented where they must stay last in the built args.
const RUNNERS = {
  codex: {
    command: 'codex',
    helpArgs: ['exec', '--help'],
    flags: () => ['--sandbox', '--skip-git-repo-check'],
    buildArgs: (prompt) => {
      const args = ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral'];
      args.push(prompt); // positional prompt; keep last
      return args;
    },
  },
  claude: {
    command: 'claude',
    helpArgs: ['--help'],
    flags: () => ['--permission-mode', '--allowedTools'],
    buildArgs: (prompt) => [
      '-p', prompt,
      '--permission-mode', 'dontAsk',
      '--no-session-persistence',
      '--allowedTools', 'Read,Write,WebSearch,WebFetch', // variadic; keep last
    ],
  },
  // Weekly copy. bypassPermissions because the weekly job cannot stop to ask.
  // The tool list is the limit: read the brief, search the web, write the JSON.
  grok: {
    command: 'grok',
    helpArgs: ['--help'],
    flags: () => ['--permission-mode', '--tools'],
    buildArgs: (prompt) => [
      '-p', prompt,
      '--permission-mode', 'bypassPermissions',
      '--tools', 'read_file,write,search_replace,web_search,web_fetch',
    ],
  },
};

export const isCliAvailable = hasCommand;

export const availableRunners = () => Object.keys(RUNNERS).filter((name) => hasCommand(RUNNERS[name].command));

const getRunner = (name) => {
  const runner = RUNNERS[name];
  if (!runner) throw new Error(`Unknown CLI runner "${name}". Use one of: ${Object.keys(RUNNERS).join(', ')}.`);
  return runner;
};

const preflight = (runner, opts) => {
  const required = runner.flags(opts);
  if (!required.length) return;
  const help = spawnSync(runner.command, runner.helpArgs, { encoding: 'utf8' });
  if (help.status !== 0 || !help.stdout) {
    throw new Error(
      `Could not read \`${runner.command} ${runner.helpArgs.join(' ')}\` — refusing to guess ` +
      'its flags are still valid. Run that command manually to see what\'s wrong.',
    );
  }
  const missing = required.filter((flag) => !help.stdout.includes(flag));
  if (missing.length) {
    throw new Error(
      `${runner.command} no longer recognizes: ${missing.join(', ')}. Its CLI has changed — ` +
      'update marketing/lib/cli-runner.mjs before rerunning (this is exactly how d1caa11/31f4d72 broke).',
    );
  }
};

// Builds argv without running anything, so tests can assert on shape (prompt
// position, flag order) without invoking a real binary.
export const buildInvocation = (name, prompt, opts = {}) => {
  const runner = getRunner(name);
  return { command: runner.command, args: runner.buildArgs(prompt, opts) };
};

// The copy worker runs inside an OS sandbox on top of the scrubbed
// environment above. The rule is the same on both platforms: everything runs as
// normal except that the blocked paths (the repository and the folder holding
// .env) can be neither read nor written.
//
// macOS (Savannah's Mac, for local runs): sandbox-exec with this profile.
export const copyWorkerSandboxProfile = (blockedPaths = []) => [
  '(version 1)',
  '(allow default)',
  ...blockedPaths.flatMap((path) => [
    `(deny file-read* (subpath ${JSON.stringify(path)}))`,
    `(deny file-write* (subpath ${JSON.stringify(path)}))`,
  ]),
].join('\n');

// Linux (the GitHub runner for the weekly batch): bubblewrap. The worker sees
// the machine as it is, except that each blocked path is covered by an empty,
// read-only tmpfs: nothing under it can be listed, read or written.
//
// Linux adds one gap macOS does not have: a process can read
// /proc/<pid>/environ of any process run by the same user, and the parent
// node process holds the Buffer key and the database service-role key in its
// environment. --unshare-pid with a fresh /proc means the worker sees only its
// own processes. --new-session stops it typing into the job's terminal, and
// --die-with-parent ends it if the batch dies. The network stays shared, as on
// macOS: the worker has to reach the model and the web.
export const copyWorkerBwrapArgs = (blockedPaths = []) => [
  '--bind', '/', '/',
  '--dev', '/dev',
  '--proc', '/proc',
  '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup-try',
  '--new-session', '--die-with-parent',
  ...blockedPaths.flatMap((path) => ['--tmpfs', path, '--remount-ro', path]),
  '--',
];

const unsupportedPlatform = (platform) => new Error(
  `Copy workers run only inside an OS sandbox, and there is none for ${platform}. Use macOS or Linux.`,
);

const SANDBOXES = {
  darwin: { command: 'sandbox-exec', name: 'macOS sandbox-exec' },
  linux: { command: 'bwrap', name: 'bubblewrap (apt install bubblewrap)' },
};

// Wraps a copy-worker command in the platform's sandbox. Any other platform,
// or a blocked path that does not exist on Linux (bubblewrap would create it
// on the real disk as a mount point, and the worker could then create it
// itself), is refused rather than run unsandboxed.
export const sandboxedCommand = (command, args, blockedPaths = [], platform = process.platform) => {
  if (platform === 'darwin') {
    return { command: 'sandbox-exec', args: ['-p', copyWorkerSandboxProfile(blockedPaths), command, ...args] };
  }
  if (platform === 'linux') {
    return { command: 'bwrap', args: [...copyWorkerBwrapArgs(blockedPaths), command, ...args] };
  }
  throw unsupportedPlatform(platform);
};

// Real paths, so a symlinked checkout or macOS's /tmp -> /private/tmp is
// still the path the sandbox matches.
export const resolveBlockedPaths = (blockedPaths = [], platform = process.platform) => blockedPaths.map((path) => {
  if (existsSync(path)) return realpathSync(path);
  if (platform === 'linux') throw new Error(`Blocked path ${path} does not exist. Refusing to start the copy worker.`);
  return path;
});

// Throws unless the sandbox for this platform is installed. Called before any
// copy worker starts.
export const requireSandbox = (platform = process.platform) => {
  const sandbox = SANDBOXES[platform];
  if (!sandbox) throw unsupportedPlatform(platform);
  if (!hasCommand(sandbox.command)) {
    throw new Error(`Copy workers require ${sandbox.name} for filesystem isolation, and ${sandbox.command} is not installed.`);
  }
  return sandbox;
};

export const runCli = (label, name, prompt, opts = {}, spawnOpts = {}) => {
  const runner = getRunner(name);
  if (!hasCommand(runner.command)) {
    throw new Error(`${runner.command} CLI is not installed.`);
  }
  preflight(runner, opts);
  const { args } = buildInvocation(name, prompt, opts);
  const { blockedPaths = [], ...safeSpawnOpts } = spawnOpts;
  requireSandbox();
  const sandboxed = sandboxedCommand(runner.command, args, resolveBlockedPaths(blockedPaths));
  console.log(`\n== ${label} (${runner.command}) ==`);
  const result = spawnSync(sandboxed.command, sandboxed.args, {
    stdio: 'inherit',
    ...safeSpawnOpts,
    env: copyWorkerEnv(safeSpawnOpts.env),
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status ?? 1}`);
  }
};
