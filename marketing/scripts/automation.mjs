import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isCliAvailable, runCli } from '../lib/cli-runner.mjs';
import { saveExitAction } from '../lib/pipelineGate.mjs';
import { retryCopyWriter } from '../lib/copyWriterRetry.mjs';
import { BUFFER_PUSH_SKIPPED_MESSAGE, bufferPushEnabled } from '../lib/bufferPush.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MARKETING_ROOT = join(HERE, '..');
const REPO_ROOT = join(MARKETING_ROOT, '..');
const DEFAULT_ENV_FILE = join(REPO_ROOT, '.env');
const MANUAL_OUTPUT_ROOT = join(MARKETING_ROOT, 'plot-posts');
const COPY_JOBS_ROOT = join(MARKETING_ROOT, 'copy', 'jobs');

const parseArgs = (argv) => {
  const values = new Map();
  const flags = new Set();
  const positional = [];

  for (const arg of argv) {
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const [key, value] = arg.split(/=(.*)/s, 2);
    if (value === undefined || value === '') flags.add(key);
    else values.set(key, value);
  }

  return {
    positional,
    has: (flag) => flags.has(flag),
    get: (flag, fallback = null) => values.get(flag) ?? fallback,
  };
};

const parseEnvLine = (line) => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const body = trimmed.startsWith('export ') ? trimmed.slice(7) : trimmed;
  const eq = body.indexOf('=');
  if (eq <= 0) return null;
  const key = body.slice(0, eq).trim();
  let value = body.slice(eq + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith('\'') && value.endsWith('\''))) {
    value = value.slice(1, -1);
  }
  return [key, value];
};

const loadEnvFile = (file) => {
  const env = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (!parsed) continue;
    const [key, value] = parsed;
    if (!(key in process.env)) env[key] = value;
  }
  return env;
};

const fileEnv = loadEnvFile(DEFAULT_ENV_FILE);
const BASE_ENV = { ...process.env, ...fileEnv };

const getEnv = (...names) => names.map((name) => BASE_ENV[name]).find(Boolean) || null;
const hasCommand = isCliAvailable;

const runResult = (label, command, args = [], { cwd = REPO_ROOT, env = BASE_ENV, shell = false } = {}) => {
  console.log(`\n== ${label} ==`);
  const result = shell
    ? spawnSync(command, args, { cwd, env, stdio: 'inherit', shell: true })
    : spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  return result.status ?? 1;
};

const run = (label, command, args = [], opts = {}) => {
  const status = runResult(label, command, args, opts);
  if (status !== 0) {
    throw new Error(`${label} failed with exit code ${status}`);
  }
};

const requireEnv = (pairs) => {
  const missing = pairs.filter((names) => !names.some((name) => BASE_ENV[name]));
  if (!missing.length) return;
  throw new Error(`Missing env: ${missing.map((names) => names.join(' or ')).join(', ')}`);
};

const manifestJobs = () => {
  const manifestPath = join(MARKETING_ROOT, 'copy', 'jobs', 'manifest.json');
  if (!existsSync(manifestPath)) return [];
  try {
    return JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    return [];
  }
};

const codexPrompt = [
  'Your working directory is an isolated copy of marketing/copy/jobs/.',
  'Read ../AGENT.md for the copy contract and validation rules.',
  'Use the existing manifest.json and briefs in this directory.',
  'Write each missing <post_id>.copy.json exactly per its brief.',
  'Write each post\'s .copy.json as soon as it is ready, one post at a time, rather than all at the end.',
  'If a brief states a date or a hook you cannot verify from a page you loaded, write the true sentence. Do not repeat a false "today".',
  'Do not edit any other files.',
  'Do not run pull, do not run save, and do not dispatch anything.',
  // Suggested replies to comments ride along in the same run (marketing/replies/drafts.mjs).
  'If replies.brief.md exists in this directory, also write replies.json exactly as that brief says, after the posts are done.',
].join(' ');

// The reply brief and its answer travel with the post briefs. See marketing/replies/drafts.mjs.
const REPLY_BRIEF = 'replies.brief.md';
const REPLY_OUTPUT = 'replies.json';

const isolatedCopyWorkspace = (callback) => {
  const root = mkdtempSync(join(tmpdir(), 'plot-copy-worker-'));
  const jobsRoot = join(root, 'jobs');
  mkdirSync(jobsRoot);
  copyFileSync(join(COPY_JOBS_ROOT, 'manifest.json'), join(jobsRoot, 'manifest.json'));
  for (const job of manifestJobs()) {
    copyFileSync(
      join(COPY_JOBS_ROOT, `${job.post_id}.brief.md`),
      join(jobsRoot, `${job.post_id}.brief.md`),
    );
  }
  if (existsSync(join(COPY_JOBS_ROOT, REPLY_BRIEF))) {
    copyFileSync(join(COPY_JOBS_ROOT, REPLY_BRIEF), join(jobsRoot, REPLY_BRIEF));
  }
  copyFileSync(join(MARKETING_ROOT, 'copy', 'AGENT.md'), join(root, 'AGENT.md'));
  const blockedPaths = [REPO_ROOT];
  try {
    const envTarget = realpathSync(DEFAULT_ENV_FILE);
    blockedPaths.push(dirname(envTarget));
  } catch { /* a checkout without .env still blocks its own repository */ }

  try {
    callback({ jobsRoot, blockedPaths: [...new Set(blockedPaths)] });
  } finally {
    try {
      for (const job of manifestJobs()) {
        const output = `${job.post_id}.copy.json`;
        const source = join(jobsRoot, output);
        if (existsSync(source)) copyFileSync(source, join(COPY_JOBS_ROOT, output));
      }
      const replies = join(jobsRoot, REPLY_OUTPUT);
      if (existsSync(replies)) copyFileSync(replies, join(COPY_JOBS_ROOT, REPLY_OUTPUT));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
};

const runCodexCopyWriter = (dangerous) => isolatedCopyWorkspace(({ jobsRoot, blockedPaths }) =>
  runCli('Write copy with Codex', 'codex', codexPrompt, { dangerous }, {
    cwd: jobsRoot, env: BASE_ENV, blockedPaths,
  }));

const runClaudeCopyWriter = () => isolatedCopyWorkspace(({ jobsRoot, blockedPaths }) =>
  runCli('Write copy with Claude Code', 'claude', codexPrompt, {}, {
    cwd: jobsRoot, env: BASE_ENV, blockedPaths,
  }));

const runGrokCopyWriter = () => isolatedCopyWorkspace(({ jobsRoot, blockedPaths }) =>
  runCli('Write copy with Grok', 'grok', codexPrompt, {}, {
    cwd: jobsRoot, env: BASE_ENV, blockedPaths,
  }));

const runCustomCopyWriter = (command) => {
  if (!command) throw new Error('No copy command provided.');
  throw new Error('--copy-command is no longer supported because it bypasses the copy-worker sandbox.');
};

const runWeekly = (args) => {
  let copyRejections = false;
  let writerFailure = null;
  requireEnv([
    ['SUPABASE_URL', 'VITE_SUPABASE_URL'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY'],
    ['TMDB_API_KEY'],
  ]);

  const days = Math.max(1, Math.min(14, Number(args.get('--days', '7')) || 7));
  const copyCommand = args.get('--copy-command');
  const defaultRunner = hasCommand('grok') ? 'grok' : (hasCommand('codex') ? 'codex' : 'none');
  const copyRunner = args.get('--copy-runner', defaultRunner);
  if (args.has('--dangerous-codex')) {
    throw new Error('--dangerous-codex is no longer supported for research-backed copy generation.');
  }

  run('Plan the week', process.execPath, ['marketing/planner/plan.mjs'], {
    env: { ...BASE_ENV, MARKETING_PLAN_DAYS: String(days) },
  });

  // Web-only long-form SEO guides (best-of + "shows like"). Same pull→worker→
  // save→review pipeline as every other post; planned here so pull picks them up.
  run('Plan SEO guides', process.execPath, ['marketing/planner/guides.mjs']);

  run('Build copy briefs', process.execPath, ['marketing/copy/pull.mjs']);
  const jobs = manifestJobs();

  // Comments waiting for a reply become one more brief for the same writer
  // run. Never the reason a week fails: the command reports and exits 0 when
  // comments cannot be read, and its exit code is not checked.
  if (jobs.length && getEnv('BUFFER_API_KEY')) {
    runResult('Build the reply brief', process.execPath, ['marketing/replies/drafts.mjs', 'brief']);
  }

  if (jobs.length) {
    if (copyCommand) runCustomCopyWriter(copyCommand);
    const writers = {
      grok: runGrokCopyWriter,
      codex: () => runCodexCopyWriter(false),
      claude: runClaudeCopyWriter,
    };
    if (!writers[copyRunner]) {
      throw new Error(
        `Copy briefs are ready in marketing/copy/jobs/, but no runner is configured. ` +
        `Use --copy-runner=grok, --copy-runner=codex, or --copy-runner=claude.`,
      );
    }
    const result = retryCopyWriter({
      runWriter: writers[copyRunner],
      missingCopy: () => jobs.filter((job) => !existsSync(join(COPY_JOBS_ROOT, `${job.post_id}.copy.json`))),
    });
    writerFailure = result;

    const hasCopy = jobs.some((job) => existsSync(join(COPY_JOBS_ROOT, `${job.post_id}.copy.json`)));
    const saveStatus = hasCopy
      ? runResult('Validate and save copy', process.execPath, ['marketing/copy/save.mjs'])
      : 0;
    const saveAction = saveExitAction(saveStatus);
    if (saveAction === 'abort') {
      throw new Error(`Validate and save copy failed with exit code ${saveStatus}`);
    }
    if (saveAction === 'continue_and_fail') {
      console.error('Some copy was rejected. Rendering and scheduling the posts that saved.');
      copyRejections = true;
    }
    runResult('Check suggested replies', process.execPath, ['marketing/replies/drafts.mjs', 'save']);
  } else {
    console.log('\nNo posts need copy.');
  }

  run('Render posts', process.execPath, ['marketing/generate/generate.mjs']);

  // Straight into Buffer, dated and scheduled. Nobody approves anything. A
  // card post with no rendered media stays queued. schedule.mjs refuses it.
  // BUFFER_PUSH_ENABLED=0 (repo variable) skips the Buffer write here and in
  // the daily top-up / re-push. Everything above (articles included) has run
  // and saved. Queued posts stay in the database. Unset means on.
  if (bufferPushEnabled(BASE_ENV)) runSchedule(args);
  else console.log(`\n${BUFFER_PUSH_SKIPPED_MESSAGE}`);

  if (writerFailure?.failed) {
    throw new Error(`Copy writer failed after ${writerFailure.attempts} attempts; ${writerFailure.missingCount} post(s) still have no copy and stay planned until the next run.${copyRejections ? ' Copy validation also rejected one or more posts.' : ''}`);
  }
  if (copyRejections) {
    throw new Error(
      'Copy validation rejected one or more posts. Cards were rendered and Buffer scheduling ran for the posts that saved. Rejected posts stay planned until the next run.',
    );
  }
};

// Push the rendered week into Buffer, dated and scheduled. This is the last
// step of generation rather than a separate daily job, so the next few days of
// posts are in Buffer (where one can be edited or deleted) as early as they
// can be.
const runSchedule = (args) => {
  requireEnv([
    ['SUPABASE_URL', 'VITE_SUPABASE_URL'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY'],
    ['BUFFER_API_KEY'],
  ]);

  const childArgs = ['marketing/publish/schedule.mjs'];
  if (args.has('--retry-failed')) childArgs.push('--retry-failed');

  run('Schedule posts in Buffer', process.execPath, childArgs, {
    env: { ...BASE_ENV, ...(args.has('--dry-run') ? { DRY_RUN: '1' } : {}) },
  });
};

// Read back what Buffer did with them. Nothing here writes to Buffer.
const runReconcile = (args) => {
  requireEnv([
    ['SUPABASE_URL', 'VITE_SUPABASE_URL'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY'],
    ['BUFFER_API_KEY'],
  ]);

  run('Reconcile the Buffer queue', process.execPath, ['marketing/publish/reconcile.mjs'], {
    env: { ...BASE_ENV, ...(args.has('--dry-run') ? { DRY_RUN: '1' } : {}) },
  });
};

const runNewsletter = (args) => {
  requireEnv([
    ['SUPABASE_URL', 'VITE_SUPABASE_URL'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY'],
    ['TMDB_API_KEY'],
  ]);
  if (!args.has('--dry-run')) requireEnv([['RESEND_API_KEY']]);

  run('Build newsletter digest', process.execPath, ['marketing/newsletter/send-digest.mjs'], {
    env: { ...BASE_ENV, ...(args.has('--dry-run') ? { DRY_RUN: '1' } : {}) },
  });
};

const runSnapshot = () => {
  requireEnv([
    ['SUPABASE_URL', 'VITE_SUPABASE_URL'],
    ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY'],
    ['TMDB_API_KEY'],
  ]);
  run('Refresh trending snapshot', process.execPath, ['marketing/snapshot/write-snapshot.mjs']);
};

const printDoctor = () => {
  const lines = [
    ['Marketing root', MARKETING_ROOT],
    ['Repo root', REPO_ROOT],
    ['Loaded .env', existsSync(DEFAULT_ENV_FILE) ? DEFAULT_ENV_FILE : 'not found'],
    ['Core env', getEnv('SUPABASE_URL', 'VITE_SUPABASE_URL') && getEnv('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY') && getEnv('TMDB_API_KEY') ? 'ok' : 'missing'],
    ['Publish env', getEnv('BUFFER_API_KEY') ? 'ok' : 'missing BUFFER_API_KEY'],
    ['Newsletter env', getEnv('RESEND_API_KEY') ? 'ok' : 'missing RESEND_API_KEY'],
    ['Grok runner', hasCommand('grok') ? 'available (weekly default)' : 'not found'],
    ['Codex runner', hasCommand('codex') ? 'available' : 'not found'],
    ['Claude runner', hasCommand('claude') ? 'available fallback' : 'not found'],
    ['Repo node_modules', existsSync(join(REPO_ROOT, 'node_modules')) ? 'present' : 'missing'],
    ['Manual fallback output', MANUAL_OUTPUT_ROOT],
  ];

  console.log('Plot marketing automation');
  for (const [label, value] of lines) console.log(`${label}: ${value}`);
  console.log('\nCommands:');
  console.log('  pnpm run weekly');
  console.log('  pnpm run weekly --dangerous-codex');
  console.log('  pnpm run schedule --dry-run');
  console.log('  pnpm run reconcile --dry-run');
  console.log('  pnpm run newsletter --dry-run');
  console.log('  pnpm run snapshot');
};

const main = () => {
  const [command = 'doctor', ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);

  switch (command) {
    case 'doctor':
      printDoctor();
      return;
    case 'weekly':
      runWeekly(args);
      return;
    case 'schedule':
      runSchedule(args);
      return;
    case 'reconcile':
      runReconcile(args);
      return;
    case 'newsletter':
      runNewsletter(args);
      return;
    case 'snapshot':
      runSnapshot();
      return;
    default:
      throw new Error(`Unknown command "${command}". Use doctor, weekly, schedule, reconcile, newsletter, or snapshot.`);
  }
};

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
