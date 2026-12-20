import { spawnSync } from 'node:child_process';

const STAGING_PROJECT_REF = 'uzrhfivnhdcfieuaxzip';
// Inside the workspace pnpm passes a literal `--` through to the script, so
// `pnpm run supabase:staging -- functions deploy x` arrives as ['--', 'functions', ...].
const args = process.argv.slice(2).filter((a) => a !== '--');

if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(`Run a Supabase CLI command against PLOT Staging only.

Usage:
  pnpm run supabase:staging functions deploy title-page
  pnpm run supabase:staging secrets list

Project ref is fixed to ${STAGING_PROJECT_REF}. Do not pass --project-ref.`);
  process.exit(args.length === 0 ? 1 : 0);
}

if (args.some((arg) => arg === '--project-ref' || arg.startsWith('--project-ref='))) {
  console.error('supabase:staging fixes the project ref to PLOT Staging. Remove --project-ref.');
  process.exit(1);
}

const supportedGroups = new Set(['functions', 'secrets', 'config']);
if (!supportedGroups.has(args[0])) {
  console.error(`supabase:staging supports ${[...supportedGroups].join(', ')} commands only. Database commands require an explicit staging database connection and are intentionally not wrapped.`);
  process.exit(1);
}

// An installed Supabase CLI (Homebrew, say) is used when there is one. `npx
// supabase` is the fallback, not the default: on 2026-12-13 its cached copy on
// an Apple Silicon Mac had lost its platform binary and every run died with
// "No matching Supabase CLI binary package found for darwin-arm64", while the
// installed CLI on the same machine worked. The project ref is fixed either way.
const shell = process.platform === 'win32';
const installed = spawnSync('supabase', ['--version'], { stdio: 'ignore', shell });
const [command, prefix] = installed.status === 0 ? ['supabase', []] : ['npx', ['supabase']];

const result = spawnSync(command, [...prefix, ...args, '--project-ref', STAGING_PROJECT_REF], {
  stdio: 'inherit',
  shell,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
