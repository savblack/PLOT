// Bring PRODUCTION up to the migrations on main: apply every
// supabase/migrations file production has not recorded, and record each one in
// supabase_migrations.schema_migrations, all in ONE transaction.
//
// WHY THIS EXISTS
// This repository used to rely on a Supabase GitHub integration to apply merged
// migrations to production. Plot's Supabase dashboard has no GitHub integration
// (confirmed 2026-12-16), and on 2026-12-14 and 2026-12-15 four migrations
// stayed unapplied after merging until they were applied by hand. This is the
// replacement: .github/workflows/supabase-deploy.yml runs it on each push to
// main that touches supabase/. It is the production twin of
// scripts/staging-apply-migrations.mjs and shares its planning code.
//
// WHAT IT REFUSES
// * A file whose version production already recorded under another name. That
//   is two migrations sharing a number. Applying around it would leave main's
//   migration "applied" in the ledger without running. Nothing is changed; a
//   person renumbers one (docs/ops/migrations.md).
// * A pending file whose NAME production already records under another
//   version (a migration applied by hand with a fresh timestamp). Running it
//   would apply the SQL twice.
// * A pending file that runs its own begin/commit, or uses `concurrently`,
//   `vacuum` or `alter system`: none of those fit inside the one transaction.
// * Any connection that is not production: the connection's user or host must
//   carry the production project ref, so a wrong secret cannot point this at
//   Staging or anywhere else.
//
// Versions recorded on production with no file here are reported and left
// alone (they were applied by hand and the file is not on this checkout).
//
// All or nothing: one transaction, ON_ERROR_STOP. If any migration fails,
// production is exactly as it was and the run fails.
//
// After a real apply it reads the migration list back and fails if any file on
// this checkout is still unrecorded. Every run, dry or not, also prints the
// versions production records that have no file here.
//
// Usage (CI sets SUPABASE_DB_URL from the repository secret):
//   node scripts/production-apply-migrations.mjs --dry-run   # list what would be applied
//   node scripts/production-apply-migrations.mjs             # apply
// Needs psql on PATH (Postgres 16 or 17 client).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseDbConnectionOptions, serializePgService } from './lib/dbWritePathChecks.mjs';
import { parseMigrationFiles, planStagingApply } from './lib/migrationDriftChecks.mjs';
import { buildApplyScript, findNameCollisions, findUnsafeStatements } from './lib/productionApply.mjs';

const MIGRATIONS_DIR = resolve('supabase/migrations');
const PRODUCTION_REF = 'mkegtssedjyqldysvzga';
const dryRun = process.argv.includes('--dry-run');

const options = parseDbConnectionOptions(process.env.SUPABASE_DB_URL);
if (!options?.password) {
  console.error('Set SUPABASE_DB_URL (the repository secret in CI).');
  process.exit(1);
}
if (!String(options.user ?? '').includes(PRODUCTION_REF) && !String(options.host ?? '').includes(PRODUCTION_REF)) {
  console.error(`SUPABASE_DB_URL does not point at production (${PRODUCTION_REF}). Refusing to run.`);
  process.exit(1);
}
const password = options.password;

// A mode-0600 service file keeps the password out of argv.
function psql(input) {
  const dir = mkdtempSync(join(tmpdir(), 'plot-prod-migrate-'));
  const file = join(dir, 'pg_service.conf');
  writeFileSync(file, serializePgService('plot_prod_migrate', options), { mode: 0o600 });
  try {
    return execFileSync('psql', ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-f', '-'], {
      input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PGSERVICE: 'plot_prod_migrate', PGSERVICEFILE: file, PGCONNECT_TIMEOUT: '15' },
    });
  } catch (err) {
    if (err?.code === 'ENOENT') {
      console.error('psql not found.');
    } else {
      // Never print err itself: its args and env carry the connection details.
      // The repository is public, so mask the host and user too, not only the password.
      const redact = (s) => [password, options.host, options.user].filter(Boolean)
        .reduce((text, secret) => text.split(secret).join('«redacted»'), String(s ?? ''));
      console.error(redact(err?.stdout));
      console.error(redact(err?.stderr ?? 'psql failed'));
      console.error('✗ Production is unchanged: the transaction rolled back.');
    }
    process.exit(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const LEDGER_SQL = "begin read only;\nselect coalesce(json_agg(json_build_object('version', version, 'name', name)), '[]'::json) from supabase_migrations.schema_migrations;\nrollback;\n";
const files = parseMigrationFiles(readdirSync(MIGRATIONS_DIR));
const ledgerRows = JSON.parse(psql(LEDGER_SQL).trim() || '[]');
const ledger = new Map(ledgerRows.map((r) => [r.version, r.name ?? '']));
const { pending, collisions } = planStagingApply({ files, ledger });

// Read-only: can this connection write the migration list? A read-only secret
// would otherwise pass a dry run and fail only on the first real one.
const canWrite = psql(
  "begin read only;\nselect has_table_privilege(current_user, 'supabase_migrations.schema_migrations', 'INSERT');\nrollback;\n",
).trim();
if (canWrite !== 't') {
  console.error('✗ SUPABASE_DB_URL cannot write supabase_migrations.schema_migrations (read-only role?). Nothing was applied.');
  process.exit(1);
}

const recordedOnly = [...ledger.keys()].filter((v) => !files.has(v));
if (recordedOnly.length) {
  console.log(`Note: production records ${recordedOnly.length} version(s) with no file on this checkout: ${recordedOnly.join(', ')}`);
}

if (collisions.length) {
  for (const c of collisions) {
    console.error(`✗ Production recorded ${c.version} as "${c.recorded}", but this checkout's file is "${c.file}".`);
  }
  console.error('  Two migrations share a version. Renumber the newer one and rerun. Nothing was applied.');
  process.exit(1);
}

const renamed = findNameCollisions(pending, ledger);
if (renamed.length) {
  for (const r of renamed) {
    console.error(`✗ ${r.version}_${r.name}.sql is pending, but production already records "${r.name}" as ${r.recordedVersion}.`);
  }
  console.error('  That looks like the same migration applied by hand under another version. Running the file would');
  console.error('  apply it twice. Rename the file to the recorded version (or move the ledger row). Nothing was applied.');
  process.exit(1);
}

const unsafe = pending
  .map((p) => ({ p, reasons: findUnsafeStatements(readFileSync(join(MIGRATIONS_DIR, `${p.version}_${p.name}.sql`), 'utf8')) }))
  .filter((x) => x.reasons.length);
if (unsafe.length) {
  for (const x of unsafe) console.error(`✗ ${x.p.version}_${x.p.name}.sql cannot run in the shared transaction: ${x.reasons.join('; ')}.`);
  console.error('  Apply it by hand with Savannah\'s OK, then rerun. Nothing was applied.');
  process.exit(1);
}

if (!pending.length) {
  console.log(`✓ Production already records all ${files.size} migrations in this checkout.`);
  process.exit(0);
}

console.log(`${dryRun ? 'Would apply' : 'Applying'} ${pending.length} migration(s) to production:`);
for (const p of pending) console.log(`  ${p.version}_${p.name}.sql`);
if (dryRun) process.exit(0);

// `created_by` says who applied it; `statements` keeps the file's text, as the
// rows written by hand did.
const sha = String(process.env.GITHUB_SHA ?? '').slice(0, 7);
const createdBy = `github-actions: supabase-deploy${sha ? ` ${sha}` : ''}`;
psql(buildApplyScript({ pending, dir: MIGRATIONS_DIR, createdBy }));

// Read the list back instead of trusting the exit code. This is the check
// supabase-deploy-guard.yml made from a separate run on every push to main
// (and once a day) until 2026-12-22; here it is one small read, and only on a
// deploy that applied something.
const recorded = new Set(JSON.parse(psql(LEDGER_SQL).trim() || '[]').map((r) => r.version));
const unrecorded = [...files.keys()].filter((v) => !recorded.has(v));
if (unrecorded.length) {
  console.error(`✗ The apply reported success, but production does not record: ${unrecorded.join(', ')}.`);
  console.error('  Production is behind main. Compare with `supabase migration list` before anything else merges.');
  process.exit(1);
}
console.log(`✓ applied and recorded ${pending.length} migration(s) on production. Read back: all ${files.size} on this checkout are recorded.`);
