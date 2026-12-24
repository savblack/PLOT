import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildInvocation, copyWorkerBwrapArgs, copyWorkerEnv, copyWorkerSandboxProfile,
  requireSandbox, resolveBlockedPaths, sandboxedCommand,
} from '../lib/cli-runner.mjs';

test('codex invocation keeps the prompt as the last, positional argument', () => {
  const { command, args } = buildInvocation('codex', 'PROMPT');
  assert.equal(command, 'codex');
  assert.deepEqual(args, ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral', 'PROMPT']);
});

test('codex never bypasses its sandbox for copy generation', () => {
  const { args } = buildInvocation('codex', 'PROMPT', { dangerous: true });
  assert.deepEqual(args, ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral', 'PROMPT']);
  assert.equal(args[args.length - 1], 'PROMPT', 'prompt must stay last');
});

test('claude invocation puts the prompt right after -p, not after --allowedTools', () => {
  const { command, args } = buildInvocation('claude', 'PROMPT');
  assert.equal(command, 'claude');
  assert.deepEqual(args, [
    '-p', 'PROMPT',
    '--permission-mode', 'dontAsk',
    '--no-session-persistence',
    '--allowedTools', 'Read,Write,WebSearch,WebFetch',
  ]);
});

test('claude keeps the variadic --allowedTools flag last, so it cannot swallow the prompt', () => {
  // This is exactly how d1caa11 broke: --allowedTools consumes all following
  // argv, so if the prompt were ever placed after it, Claude would receive no
  // prompt at all. Assert the invariant directly rather than just the shape.
  const { args } = buildInvocation('claude', 'PROMPT');
  const toolsFlagIndex = args.indexOf('--allowedTools');
  assert.ok(toolsFlagIndex !== -1);
  assert.equal(toolsFlagIndex, args.length - 2, '--allowedTools and its value must be the final pair');
});

test('unknown runner name fails loudly instead of silently doing nothing', () => {
  assert.throws(
    () => buildInvocation('not-a-real-cli', 'PROMPT'),
    /Unknown CLI runner "not-a-real-cli"/,
  );
});

test('grok invocation puts the prompt right after -p and limits the tools', () => {
  const { command, args } = buildInvocation('grok', 'PROMPT');
  assert.equal(command, 'grok');
  assert.deepEqual(args, [
    '-p', 'PROMPT',
    '--permission-mode', 'bypassPermissions',
    '--tools', 'read_file,write,search_replace,web_search,web_fetch',
  ]);
  assert.equal(args[1], 'PROMPT');
  assert.equal(args.at(-2), '--tools');
});

test('copy worker environment excludes production and publishing credentials', () => {
  assert.deepEqual(copyWorkerEnv({
    PATH: '/bin',
    CLAUDE_CODE_OAUTH_TOKEN: 'model-token',
    XAI_API_KEY: 'grok-token',
    SUPABASE_SERVICE_ROLE_KEY: 'database-secret',
    BUFFER_API_KEY: 'publisher-secret',
    RESEND_API_KEY: 'email-secret',
  }), {
    CLAUDE_CODE_OAUTH_TOKEN: 'model-token',
    PATH: '/bin',
    XAI_API_KEY: 'grok-token',
  });
});

test('copy worker OS sandbox denies reads and writes to production repositories', () => {
  const profile = copyWorkerSandboxProfile(['/repo/worktree', '/repo/production']);
  assert.match(profile, /deny file-read\*/);
  assert.match(profile, /deny file-write\*/);
  assert.match(profile, /\/repo\/worktree/);
  assert.match(profile, /\/repo\/production/);
});

test('macOS wraps the worker in sandbox-exec with the deny profile', () => {
  const { command, args } = sandboxedCommand('grok', ['-p', 'PROMPT'], ['/repo'], 'darwin');
  assert.equal(command, 'sandbox-exec');
  assert.deepEqual(args, ['-p', copyWorkerSandboxProfile(['/repo']), 'grok', '-p', 'PROMPT']);
});

test('Linux wraps the worker in bubblewrap, hiding each blocked path and every other process', () => {
  const { command, args } = sandboxedCommand('grok', ['-p', 'PROMPT'], ['/repo/worktree', '/repo/production'], 'linux');
  assert.equal(command, 'bwrap');
  // The worker command comes after the option terminator, unchanged.
  const end = args.indexOf('--');
  assert.deepEqual(args.slice(end + 1), ['grok', '-p', 'PROMPT']);
  const options = args.slice(0, end);
  for (const path of ['/repo/worktree', '/repo/production']) {
    const at = options.indexOf(path);
    assert.equal(options[at - 1], '--tmpfs', `${path} is covered by an empty tmpfs`);
    assert.deepEqual(options.slice(at + 1, at + 3), ['--remount-ro', path], `${path} cannot be written`);
  }
  // A shared PID namespace would let the worker read the parent's
  // /proc/<pid>/environ, which holds the Buffer and database keys.
  assert.ok(options.includes('--unshare-pid'));
  assert.deepEqual(options.slice(options.indexOf('--proc'), options.indexOf('--proc') + 2), ['--proc', '/proc']);
  assert.ok(options.includes('--new-session'));
  assert.ok(options.includes('--die-with-parent'));
  // The blocked paths are mounted after the root bind, or the bind would undo them.
  assert.ok(options.indexOf('--tmpfs') > options.indexOf('--bind'));
  assert.deepEqual(copyWorkerBwrapArgs([]).slice(0, 3), ['--bind', '/', '/']);
});

test('other platforms refuse to run a copy worker unsandboxed', () => {
  assert.throws(() => sandboxedCommand('grok', [], ['/repo'], 'win32'), /no(ne)? .*win32/);
  assert.throws(() => requireSandbox('win32'), /win32/);
});

test('Linux refuses a blocked path that does not exist', () => {
  const missing = join(tmpdir(), `plot-missing-${process.pid}-${Date.now()}`);
  assert.throws(() => resolveBlockedPaths([missing], 'linux'), /does not exist/);
  assert.deepEqual(resolveBlockedPaths([missing], 'darwin'), [missing]);
});

// Runs the real sandbox on this machine: macOS sandbox-exec or Linux bwrap.
// Skipped where there is none, unless PLOT_REQUIRE_COPY_SANDBOX=1 (the weekly
// workflow sets it), where a missing or broken sandbox fails instead.
const sandboxProbe = () => {
  try {
    requireSandbox();
  } catch (error) {
    return error.message;
  }
  const probe = sandboxedCommand('/bin/sh', ['-c', 'exit 0'], []);
  const result = spawnSync(probe.command, probe.args, { encoding: 'utf8', env: { PATH: process.env.PATH } });
  return result.status === 0 ? null : `the sandbox did not start: ${(result.stderr || result.error?.message || '').trim()}`;
};

const unavailable = sandboxProbe();
const required = process.env.PLOT_REQUIRE_COPY_SANDBOX === '1';

test('the OS sandbox really hides blocked paths and the parent environment', { skip: !required && unavailable ? unavailable : false }, () => {
  assert.equal(unavailable, null, `PLOT_REQUIRE_COPY_SANDBOX=1, but ${unavailable}`);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'plot-sandbox-test-')));
  const secret = join(root, 'secret');
  const work = join(root, 'work');
  mkdirSync(secret);
  mkdirSync(work);
  writeFileSync(join(secret, 'key.txt'), 'service-role-key');
  const sentinel = `PLOT_SANDBOX_SENTINEL_${process.pid}`;
  process.env[sentinel] = `plot-parent-only-${process.pid}`;
  try {
    const script = [
      'cat "$SECRET/key.txt" 2>/dev/null && echo READ_LEAK',
      'ls "$SECRET" 2>/dev/null | grep -q key && echo LIST_LEAK',
      '(echo x > "$SECRET/new.txt") 2>/dev/null && echo WRITE_LEAK',
      'echo ok > "$WORK/out.txt" || echo WORK_WRITE_FAILED',
      // Linux: no process visible inside may carry the parent's variable.
      'if [ -d /proc/self ]; then grep -l "$NEEDLE_A$NEEDLE_B" /proc/[0-9]*/environ 2>/dev/null && echo ENV_LEAK; fi',
      // Linux: this test's own node process must not be visible at all. Some
      // kernels already refuse the environ read across the user namespace, so
      // this is what shows the PID namespace is really there. Matched with
      // `case` inside the shell: a grep beside cat would carry the search text
      // in its own command line and could find itself.
      'if [ -d /proc/self ]; then procs=$(cat /proc/[0-9]*/cmdline 2>/dev/null | tr "\\\\000" " ")',
      '  case "$procs" in *"cli-runner$TEST_SUFFIX"*) echo PROC_LEAK;; esac',
      'fi',
      'echo finished',
    ].join('\n');
    const { command, args } = sandboxedCommand('/bin/sh', ['-c', script], resolveBlockedPaths([secret]));
    // The value is passed in two halves so the shell's own environment never
    // holds the whole string it searches for.
    const run = spawnSync(command, args, {
      encoding: 'utf8',
      cwd: work,
      env: {
        PATH: process.env.PATH, SECRET: secret, WORK: work,
        NEEDLE_A: 'plot-parent-only-', NEEDLE_B: String(process.pid), TEST_SUFFIX: '.test.mjs',
      },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /finished/);
    assert.doesNotMatch(run.stdout, /READ_LEAK|LIST_LEAK|WRITE_LEAK|ENV_LEAK|PROC_LEAK|WORK_WRITE_FAILED/);
    assert.equal(readFileSync(join(secret, 'key.txt'), 'utf8'), 'service-role-key');
    assert.equal(existsSync(join(secret, 'new.txt')), false);
    assert.equal(readFileSync(join(work, 'out.txt'), 'utf8'), 'ok\n');
  } finally {
    delete process.env[sentinel];
    rmSync(root, { recursive: true, force: true });
  }
});
