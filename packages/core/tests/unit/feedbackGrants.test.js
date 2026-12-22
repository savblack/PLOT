import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedbackRow } from '../../feedback.js';
import { reportRow } from '../../useReport.js';
import { validateReport } from '../../moderation.js';

/* Every column a client inserts into `feedback` or `reports` must be in that
 * table's column-level INSERT grant, and the grant must hold nothing else.
 *
 * Why: 20261222150000 replaced the table-wide INSERT grant on both tables with
 * a column list, so a signed-in client can no longer set linear_issue_id on
 * its own row and have the server skip it as "already filed". The cost is the
 * one profileGrants.test.js describes for profiles: a new column a client
 * sends is refused until a migration grants it, and nothing in lint or types
 * says so. Sending feedback would simply fail for everyone.
 *
 * The rows are built in exactly two places (feedbackRow and reportRow), so
 * their keys are the columns a client writes.
 *
 * To fix a failure: add `grant insert (<column>) on public.<table> to
 * authenticated;` in the migration that adds the column. Never grant a column
 * the server owns (id, created_at, status, *_issue_*, *_page_*, *_sync_*). */

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../../../supabase/migrations');
const stripSqlComments = (sql) => sql.replace(/--[^\n]*/g, '');
const columnList = (raw) => raw.split(',').map(c => c.trim().replace(/^"|"$/g, '')).filter(Boolean);

/**
 * The columns `authenticated` may INSERT into `table` after these migrations,
 * or null while a table-wide grant stands (every column is writable).
 * @param {string[]} sqlFiles migration contents, oldest first
 * @param {string} table
 */
export function grantedInsertColumns(sqlFiles, table) {
  /** @type {Set<string> | null} */
  let granted = null;
  const pattern = new RegExp(
    `\\b(grant|revoke)\\s+insert\\s*(?:\\(([^)]*)\\))?\\s+on\\s+(?:table\\s+)?(?:public\\.)?${table}\\s+(?:to|from)\\s+([^;]+);`, 'gi');
  for (const raw of sqlFiles) {
    for (const [, verb, cols, roles] of stripSqlComments(raw).matchAll(pattern)) {
      if (!/\b(authenticated|public)\b/i.test(roles)) continue;
      const adding = verb.toLowerCase() === 'grant';
      if (!cols) { granted = adding ? null : new Set(); continue; }
      if (granted === null) continue;
      for (const c of columnList(cols)) { if (adding) granted.add(c); else granted.delete(c); }
    }
  }
  return granted;
}

const migrationSql = () => readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
  .map(f => readFileSync(join(MIGRATIONS, f), 'utf8'));

const SERVER_OWNED = /^(id|created_at|status)$|_issue_|_page_|_sync|_synced_/;

test('the parser reads a revoke followed by a column grant', () => {
  assert.equal(grantedInsertColumns(['create table feedback ();'], 'feedback'), null, 'no grant statement: table-wide');
  assert.deepEqual(
    [...grantedInsertColumns(['revoke insert on public.feedback from anon, authenticated;\n-- grant insert (id) on public.feedback to authenticated;\ngrant insert (a,\n  b) on public.feedback to authenticated;'], 'feedback')],
    ['a', 'b'],
  );
  assert.deepEqual([...grantedInsertColumns(['revoke insert on public.reports from authenticated;', 'grant insert (a) on public.feedback to authenticated;'], 'reports')], []);
});

test('feedback: the columns the apps send are exactly the columns granted', () => {
  const granted = grantedInsertColumns(migrationSql(), 'feedback');
  assert.ok(granted, 'feedback still has a table-wide INSERT grant');
  const sent = Object.keys(feedbackRow({ userId: 'a', userEmail: 'a@example.com', type: 'bug', message: 'x', attachments: ['p'], screen: '/x' }));
  assert.deepEqual([...sent].sort(), [...granted].sort());
});

test('reports: the columns the apps send are exactly the columns granted', () => {
  const granted = grantedInsertColumns(migrationSql(), 'reports');
  assert.ok(granted, 'reports still has a table-wide INSERT grant');
  const check = validateReport({ reportedId: 'b', reporterId: 'a', surface: 'profile', reason: 'spam', detail: 'x' });
  assert.ok(check.ok);
  assert.deepEqual(Object.keys(reportRow(check.value)).sort(), [...granted].sort());
});

test('no column the server owns is granted to a client', () => {
  for (const table of ['feedback', 'reports']) {
    for (const column of grantedInsertColumns(migrationSql(), table) ?? []) {
      assert.doesNotMatch(column, SERVER_OWNED, `${table}.${column} must not be client-writable`);
    }
  }
});
