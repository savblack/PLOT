import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseCsv, validateCsv } from '../seed-title-editor-summaries.mjs';

const summary = Array(45).fill('A careful story about people finding their way home').join(' ').slice(0, 480);
const csv = (rows) => `media_type,tmdb_id,summary\n${rows.join('\n')}\n`;
const row = (type = 'movie', id = '123', text = summary) => `${type},${id},"${text.replaceAll('"', '""')}"`;

test('RFC 4180 parser handles commas, doubled quotes and newlines', () => {
  assert.deepEqual(parseCsv('a,b,c\r\nx,1,"a,b ""quote""\nnext"\r\n')[1], ['x', '1', 'a,b "quote"\nnext']);
});
test('validator rejects duplicate keys, word counts, HTML, media type and IDs', () => {
  const cases = [
    [csv([row(), row()]), 'duplicate key'],
    [csv([row('movie', '123', 'short')]), 'word count'],
    [csv([row('movie', '123', `${summary} <b>bad</b>`)]), 'HTML or markup'],
    [csv([row('book')]), 'media_type'],
    [csv([row('movie', '1.2')]), 'tmdb_id'],
  ];
  for (const [input, reason] of cases) assert.ok(validateCsv(input).rejected.some((r) => r.reasons.includes(reason)), reason);
});
test('validator accepts a properly quoted 40 to 70 word paragraph', () => {
  const text = Array(45).fill('word').join(' ') + ', with a "quoted" ending that makes the summary long enough for the database.';
  const result = validateCsv(csv([row('movie', '123', text)]));
  assert.equal(result.rejected.length, 0);
  assert.equal(result.rows.length, 1);
});
test('empty seed dry-run prints zero counts and succeeds', () => {
  const output = execFileSync('node', ['scripts/seed-title-editor-summaries.mjs'], { encoding: 'utf8' });
  assert.match(output, /rows=0, movies=0, tv=0, words min\/median\/max=0\/0\/0, rejected=0/);
});
test('migration restricts visibility and logs every change', () => {
  const sql = readFileSync('supabase/migrations/20261203120000_title_editor_summaries.sql', 'utf8');
  for (const term of ['char_length(summary) between 200 and 600', 'word_count between 40 and 70', "status in ('draft', 'approved')", 'approved_at is not null', 'enable row level security', 'for select using (false)', 'after insert or update or delete', 'join public.title_keep_list', 'k.removed_at is null and not k.is_adult']) assert.ok(sql.includes(term), term);
});
