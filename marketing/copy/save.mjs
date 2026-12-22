// Step 2 of the copy contract (runner-agnostic).
// Reads each <post_id>.copy.json the worker produced, validates it against the
// shared schema (the safety boundary — identical for every model), and on
// success writes it to the post and advances status to 'copy_ready'. Invalid
// output is rejected and the post is left untouched for the next run.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { getSupabase } from '../lib/supabase.mjs';
import { validateCopy, validateConversation, validateGuide } from './schema.mjs';
import { JOBS_DIR } from './paths.mjs';

// post_id -> manifest entry (post_type, and for guides n_titles), from the
// manifest pull.mjs wrote, so we validate each answer against the right
// contract (conversation posts use short copy; guides need their title count).
const loadManifest = async () => {
  try {
    const manifest = JSON.parse(await readFile(path.join(JOBS_DIR, 'manifest.json'), 'utf8'));
    return new Map(manifest.map(m => [m.post_id, m]));
  } catch {
    return new Map();
  }
};

const main = async () => {
  const supabase = getSupabase();

  let entries = [];
  try {
    entries = (await readdir(JOBS_DIR)).filter(f => f.endsWith('.copy.json'));
  } catch {
    console.log('No jobs directory. Run `pnpm run mkt:copy:pull` first.');
    return;
  }
  if (!entries.length) {
    console.log('No .copy.json answers found in marketing/copy/jobs/.');
    return;
  }

  const manifest = await loadManifest();
  let saved = 0, rejected = 0;
  for (const file of entries) {
    const postId = file.replace(/\.copy\.json$/, '');
    let parsed;
    try {
      parsed = JSON.parse(await readFile(path.join(JOBS_DIR, file), 'utf8'));
    } catch (err) {
      console.error(`✗ ${postId}: invalid JSON — ${err.message}`);
      rejected++;
      continue;
    }

    const entry = manifest.get(postId);
    const postType = entry?.post_type;
    const validate = postType === 'question' ? validateConversation
      : postType === 'guide' ? (raw) => validateGuide(raw, entry?.n_titles)
      : (raw) => validateCopy(raw, { days_until: entry?.days_until, when_label: entry?.when_label, post_type: postType, home_kind: entry?.home_kind, trailer_url: entry?.trailer_url });
    const { valid, errors, copy } = validate(parsed);
    if (!valid) {
      console.error(`✗ ${postId}: rejected —\n    ${errors.join('\n    ')}`);
      rejected++;
      // Nobody reviews a rejected post, so the reason is kept on the row. The
      // weekly report lists it under "Dropped by a quality check". The post
      // stays `planned`, and a later save that passes clears the note.
      const { error: noteError } = await supabase
        .from('marketing_posts')
        .update({ error: `Copy rejected: ${errors.join('; ')}`.slice(0, 500), updated_at: new Date().toISOString() })
        .eq('id', postId)
        .in('status', ['planned', 'failed']);
      if (noteError) console.error(`  could not record why: ${noteError.message}`);
      continue;
    }

    // Only fill copy for posts still awaiting it — never clobber a post that
    // has already advanced (rendered, reviewed, published).
    const { data, error } = await supabase
      .from('marketing_posts')
      .update({ copy, generated_copy: copy, status: 'copy_ready', error: null, updated_at: new Date().toISOString() })
      .eq('id', postId)
      .in('status', ['planned', 'failed'])
      .select('id');
    if (error) {
      console.error(`✗ ${postId}: db error — ${error.message}`);
      rejected++;
    } else if (!data?.length) {
      console.warn(`• ${postId}: skipped (no longer awaiting copy)`);
    } else {
      console.log(`✓ ${postId}: copy saved, status → copy_ready`);
      saved++;
    }
  }

  console.log(`\nSaved ${saved}, rejected ${rejected}.`);
  if (rejected) process.exitCode = 1; // surface bad worker output to the runner
};

// Exit 1 is "some files rejected, the script finished". The weekly runner
// still renders what saved, then fails the workflow. Exit 2 is a real crash
// and must stop the week before rendering.
main().catch((err) => { console.error(err); process.exit(2); });
