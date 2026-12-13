#!/usr/bin/env node
// Apply the What's On search-engine phrasing rewrites in
// marketing/seo/phrasing-rewrites.csv to marketing_posts.copy.page_body.
//
// Default is a dry run. Do NOT pass --apply until Savannah OKs a production
// copy write. This script is not run in CI.
//
//   node --env-file=.env marketing/copy/rewrite-seo-phrasing.mjs
//   node --env-file=.env marketing/copy/rewrite-seo-phrasing.mjs --apply
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { getSupabase } from '../lib/supabase.mjs';
import { applyPhrasingRewrites } from './phrasingRewrites.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CSV_PATH = join(ROOT, 'marketing/seo/phrasing-rewrites.csv');
const APPLY = process.argv.includes('--apply');

const parseCsv = (text) => {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.length);
  if (!lines.length) return [];
  const split = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
        else if (ch === '"') inQuotes = false;
        else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const headers = split(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = split(line);
    const row = {};
    headers.forEach((h, i) => { row[h] = cols[i] ?? ''; });
    return row;
  });
};

const main = async () => {
  const rows = parseCsv(await readFile(CSV_PATH, 'utf8'));
  const bySlug = new Map();
  for (const row of rows) {
    if (!row.slug || !row.current) continue;
    const list = bySlug.get(row.slug) || [];
    list.push(row);
    bySlug.set(row.slug, list);
  }
  if (!bySlug.size) {
    console.log('No phrasing rows in', CSV_PATH);
    return;
  }

  const supabase = getSupabase();
  const slugs = [...bySlug.keys()];
  const { data, error } = await supabase
    .from('marketing_posts')
    .select('id, slug, copy')
    .in('slug', slugs);
  if (error) throw new Error(error.message);

  let wouldApply = 0;
  let missing = 0;
  for (const slug of slugs) {
    const post = (data || []).find((p) => p.slug === slug);
    const replacements = bySlug.get(slug);
    if (!post) {
      console.log(`MISSING POST  ${slug}`);
      missing += replacements.length;
      continue;
    }
    const result = applyPhrasingRewrites(post.copy?.page_body, replacements);
    missing += result.missing.length;
    wouldApply += result.applied.length;
    for (const m of result.missing) {
      console.log(`NOT FOUND  ${slug}\n  ${m.current}`);
    }
    for (const a of result.applied) {
      const label = a.proposed ? (APPLY ? 'APPLY' : 'DRY-RUN') : (APPLY ? 'DELETE' : 'DRY-RUN DELETE');
      console.log(`${label}  ${slug}\n  - ${a.current}${a.proposed ? `\n  + ${a.proposed}` : ''}`);
    }
    if (APPLY && result.applied.length && !result.missing.length) {
      const { error: updateError } = await supabase
        .from('marketing_posts')
        .update({ copy: { ...post.copy, page_body: result.page_body } })
        .eq('id', post.id);
      if (updateError) throw new Error(updateError.message);
    }
  }
  console.log(`${APPLY ? 'Applied' : 'Dry run'}: ${wouldApply} replacement(s), ${missing} missing.`);
  if (APPLY && missing) process.exit(1);
};

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
