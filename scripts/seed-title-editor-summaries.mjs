#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const seed = join(dirname(fileURLToPath(import.meta.url)), '../marketing/seo/title-editor-summaries.seed.csv');

export function parseCsv(input) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') {
      if (field) throw new Error('Quote inside unquoted field');
      quoted = true;
    } else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else field += c;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function validateCsv(input) {
  const [header, ...records] = parseCsv(input);
  if (header?.join(',') !== 'media_type,tmdb_id,summary') throw new Error('Expected media_type,tmdb_id,summary header');
  const rows = [], rejected = [], seen = new Set();
  for (const [index, fields] of records.entries()) {
    const [media_type, rawId, summary] = fields;
    const reasons = [];
    if (fields.length !== 3) reasons.push('column count');
    if (!['movie', 'tv'].includes(media_type)) reasons.push('media_type');
    if (!/^[1-9]\d*$/.test(rawId || '') || !Number.isSafeInteger(Number(rawId))) reasons.push('tmdb_id');
    const key = `${media_type}:${rawId}`;
    if (seen.has(key)) reasons.push('duplicate key');
    seen.add(key);
    const words = (summary || '').trim().split(/\s+/u).filter(Boolean).length;
    if (words < 40 || words > 70) reasons.push('word count');
    if ((summary || '').length < 200 || (summary || '').length > 600) reasons.push('character count');
    if (/[<>]/.test(summary || '') || /&(?:#\d+|#x[\da-f]+|[a-z]+);/i.test(summary || '')) reasons.push('HTML or markup');
    if (reasons.length) rejected.push({ line: index + 2, reasons });
    else rows.push({ media_type, tmdb_id: Number(rawId), summary, words });
  }
  return { rows, rejected };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => !['--apply', '--approve'].includes(arg)) || (args.includes('--approve') && !args.includes('--apply'))) throw new Error('Usage: seed-title-editor-summaries.mjs [--apply [--approve]]');
  const { rows, rejected } = validateCsv(readFileSync(seed, 'utf8'));
  const words = rows.map((row) => row.words).sort((a, b) => a - b);
  const median = words.length ? (words[Math.floor((words.length - 1) / 2)] + words[Math.floor(words.length / 2)]) / 2 : 0;
  console.log(`${args.includes('--apply') ? 'APPLY' : 'DRY-RUN'}: rows=${rows.length}, movies=${rows.filter((r) => r.media_type === 'movie').length}, tv=${rows.filter((r) => r.media_type === 'tv').length}, words min/median/max=${words[0] || 0}/${median}/${words.at(-1) || 0}, rejected=${rejected.length}`);
  for (const item of rejected) console.error(`line ${item.line}: ${item.reasons.join(', ')}`);
  if (rejected.length) process.exitCode = 1;
  if (!args.includes('--apply') || rejected.length || !rows.length) return;
  const { config } = await import('dotenv');
  config({ path: join(dirname(fileURLToPath(import.meta.url)), '../.env'), quiet: true });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Service role environment unavailable');
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('import_title_editor_summaries', {
    p_rows: rows.map(({ words: _words, ...row }) => row),
    p_status: args.includes('--approve') ? 'approved' : 'draft',
    p_run_id: `seed-${new Date().toISOString()}`,
  });
  if (error) throw new Error(`Import failed: ${error.code || 'RPC error'}`);
  console.log(`Imported ${data} rows.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
