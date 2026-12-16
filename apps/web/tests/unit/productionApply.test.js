import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildApplyScript, findNameCollisions, findUnsafeStatements, topLevelSql,
} from '../../../../scripts/lib/productionApply.mjs';

// These are the rules that keep the production deploy from doing damage it
// cannot undo: running a migration twice, or breaking "all or nothing".

test('a pending file whose name is already recorded under another version is a collision', () => {
  // A migration applied by hand with a fresh timestamp: the ledger has
  // <time-of-apply>_name, main has <file-time>_name.
  const ledger = new Map([['20261215153012', 'is_premium_no_probing'], ['20261214100000', 'list_items_parent_owner']]);
  const pending = [{ version: '20261214100100', name: 'is_premium_no_probing' }];
  assert.deepEqual(findNameCollisions(pending, ledger), [
    { version: '20261214100100', name: 'is_premium_no_probing', recordedVersion: '20261215153012' },
  ]);
});

test('a genuinely new migration, or one recorded under its own version, is not a collision', () => {
  const ledger = new Map([['20261214100000', 'list_items_parent_owner']]);
  assert.deepEqual(findNameCollisions([{ version: '20261216100000', name: 'brand_new' }], ledger), []);
  assert.deepEqual(findNameCollisions([{ version: '20261214100000', name: 'list_items_parent_owner' }], ledger), []);
});

test('top-level transaction control is flagged, but begin inside a function body is not', () => {
  assert.deepEqual(findUnsafeStatements('begin;\ncreate table t(a int);\ncommit;'), ['transaction control "begin"', 'transaction control "commit"']);
  const fn = `create or replace function f() returns void language plpgsql as $$
begin
  perform 1;
  commit;
end;
$$;
create function g() returns int language plpgsql as $body$ begin return 1; end; $body$;`;
  assert.deepEqual(findUnsafeStatements(fn), []);
});

test('comments and string literals that mention commit are not flagged', () => {
  const sql = `-- never commit; here
/* begin; */
insert into t(note) values ('commit; begin;');
comment on table t is 'rollback; it''s fine';`;
  assert.deepEqual(findUnsafeStatements(sql), []);
});

test('statements that cannot run in a transaction are flagged', () => {
  assert.ok(findUnsafeStatements('create index concurrently i on t(a);').some((r) => r.includes('concurrently')));
  assert.ok(findUnsafeStatements('vacuum full t;').some((r) => r.includes('vacuum')));
  assert.ok(findUnsafeStatements('alter system set work_mem = 1;').some((r) => r.includes('alter system')));
  assert.ok(findUnsafeStatements('start transaction;').length > 0);
  assert.deepEqual(findUnsafeStatements('prepare p as select 1;'), []);
});

test('every migration already on main passes the transaction check', () => {
  // If this fails, the check is stricter than the repo's own history and would
  // refuse to deploy a migration that has always been fine.
  const dir = join(import.meta.dirname, '../../../../supabase/migrations');
  const bad = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    const reasons = findUnsafeStatements(readFileSync(join(dir, file), 'utf8'));
    if (reasons.length) bad.push(`${file}: ${reasons.join('; ')}`);
  }
  assert.deepEqual(bad, []);
});

test('topLevelSql blanks quoted text and comments but keeps the statements and line breaks', () => {
  const out = topLevelSql("select 'a;b'; -- x; y\nselect 1;");
  assert.ok(!out.includes('a;b') && !out.includes('x; y'));
  assert.ok(out.includes('\nselect 1;'));
  assert.equal(out.split(';').filter((x) => x.trim()).length, 2);
});

test('the apply script is one transaction, with a lock timeout, recording each migration', () => {
  const script = buildApplyScript({
    pending: [{ version: '20261216100000', name: 'first' }, { version: '20261216110000', name: 'second' }],
    dir: '/repo/supabase/migrations',
    createdBy: "github-actions: supabase-deploy abc1234",
  });
  const lines = script.trim().split('\n');
  assert.equal(lines[0], 'begin;');
  assert.equal(lines[1], "set local lock_timeout = '15s';");
  assert.equal(lines.at(-1), 'commit;');
  assert.equal(lines.filter((l) => l === 'begin;' || l === 'commit;').length, 2);
  assert.ok(script.indexOf('20261216100000_first.sql') < script.indexOf('20261216110000_second.sql'));
  assert.equal((script.match(/insert into supabase_migrations\.schema_migrations/g) ?? []).length, 2);
  assert.ok(script.includes("array[:'body']"));
});

test('a quote in created_by cannot break out of the insert', () => {
  const script = buildApplyScript({
    pending: [{ version: '20261216100000', name: 'first' }],
    dir: '/d',
    createdBy: "x'); drop table users; --",
  });
  assert.ok(script.includes("'x''); drop table users; --'"));
});
