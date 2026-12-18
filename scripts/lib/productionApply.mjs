// Pure helpers behind scripts/production-apply-migrations.mjs.
//
// Split out so the safety rules can be unit-tested without a database:
// apps/web/tests/unit/productionApply.test.js.

/**
 * Pending migrations whose NAME production already records under a different
 * VERSION. That is what a migration applied by hand with a fresh timestamp
 * (the SQL editor, an MCP `apply_migration`) looks like: the ledger holds
 * `<time-of-apply>_name`, the file on main holds `<file-time>_name`. Applying
 * the file would run the SQL a second time, and a non-idempotent migration
 * would then fail on every push. A person renumbers one side instead.
 *
 * @param {{ version: string, name: string }[]} pending
 * @param {Map<string, string>} ledger version -> name, from production
 * @returns {{ version: string, name: string, recordedVersion: string }[]}
 */
export function findNameCollisions(pending, ledger) {
  const versionsByName = new Map();
  for (const [version, name] of ledger) {
    if (!name) continue;
    if (!versionsByName.has(name)) versionsByName.set(name, []);
    versionsByName.get(name).push(version);
  }
  const out = [];
  for (const p of pending) {
    for (const recordedVersion of versionsByName.get(p.name) ?? []) {
      if (recordedVersion !== p.version) out.push({ version: p.version, name: p.name, recordedVersion });
    }
  }
  return out;
}

/**
 * The SQL with comments, string literals, quoted identifiers and dollar-quoted
 * bodies blanked out, so only top-level statements remain. A `begin` inside a
 * function body is not a transaction statement; a `begin;` on its own line is.
 *
 * @param {string} sql
 * @returns {string}
 */
export function topLevelSql(sql) {
  const s = String(sql ?? '');
  let out = '';
  let i = 0;
  const blank = (text) => text.replace(/[^\n]/g, ' ');
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if (rest.startsWith('--')) {
      const end = s.indexOf('\n', i);
      const stop = end === -1 ? s.length : end;
      out += blank(s.slice(i, stop)); i = stop;
    } else if (rest.startsWith('/*')) {
      // Block comments nest in Postgres.
      let depth = 0; let j = i;
      while (j < s.length) {
        if (s.startsWith('/*', j)) { depth += 1; j += 2; }
        else if (s.startsWith('*/', j)) { depth -= 1; j += 2; if (depth === 0) break; }
        else j += 1;
      }
      out += blank(s.slice(i, j)); i = j;
    } else if ((m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(rest))) {
      const tag = m[0];
      const close = s.indexOf(tag, i + tag.length);
      const stop = close === -1 ? s.length : close + tag.length;
      out += blank(s.slice(i, stop)); i = stop;
    } else if (rest[0] === "'" || rest[0] === '"') {
      const q = rest[0]; let j = i + 1;
      while (j < s.length) {
        if (s[j] === q && s[j + 1] === q) j += 2; // doubled quote is an escape
        else if (s[j] === q) { j += 1; break; }
        else j += 1;
      }
      out += blank(s.slice(i, j)); i = j;
    } else {
      out += s[i]; i += 1;
    }
  }
  return out;
}

const TX_WORDS = new Set(['begin', 'commit', 'end', 'rollback', 'abort', 'savepoint', 'release', 'start', 'prepare']);

/**
 * Reasons a migration file cannot safely run inside the ONE transaction the
 * deploy wraps every pending migration in. Empty when it can.
 *
 * A file with its own top-level `commit;` would commit the migrations before it
 * and break the all-or-nothing promise. `create index concurrently`, `vacuum`
 * and `alter system` cannot run in a transaction at all.
 *
 * @param {string} sql
 * @returns {string[]}
 */
export function findUnsafeStatements(sql) {
  const code = topLevelSql(sql);
  const reasons = [];
  for (const statement of code.split(';')) {
    const words = statement.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const first = words[0];
    if (!first) continue;
    if (TX_WORDS.has(first) && !(first === 'prepare' && words[1] !== 'transaction')) {
      reasons.push(`transaction control "${first}"`);
    } else if (first === 'vacuum') {
      reasons.push('"vacuum" cannot run inside a transaction');
    } else if (first === 'alter' && words[1] === 'system') {
      reasons.push('"alter system" cannot run inside a transaction');
    }
  }
  if (/\bconcurrently\b/i.test(code)) reasons.push('"concurrently" cannot run inside a transaction');
  return [...new Set(reasons)];
}

const sqlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

/**
 * The psql script that applies every pending migration and records it, all in
 * one transaction. The file text goes in through a psql variable (\set ...
 * `cat`) so no quoting of the SQL is needed. File names come from
 * parseMigrationFiles, which only accepts <14 digits>_<name>.sql.
 *
 * `lock_timeout` makes a migration that cannot get its lock fail the run
 * (rolling everything back) instead of queueing behind a long transaction and
 * stalling the app on a small database.
 *
 * @param {{ pending: { version: string, name: string }[], dir: string, createdBy: string }} input
 * @returns {string}
 */
export function buildApplyScript({ pending, dir, createdBy }) {
  const script = ['begin;', "set local lock_timeout = '15s';"];
  for (const p of pending) {
    const path = `${dir}/${p.version}_${p.name}.sql`;
    script.push(
      `\\echo 'applying ${p.version}_${p.name}'`,
      `\\i ${path}`,
      `\\set body \`cat '${path}'\``,
      'insert into supabase_migrations.schema_migrations (version, name, statements, created_by)',
      `values (${sqlString(p.version)}, ${sqlString(p.name)}, array[:'body'], ${sqlString(createdBy)});`,
    );
  }
  script.push('commit;', '');
  return script.join('\n');
}
