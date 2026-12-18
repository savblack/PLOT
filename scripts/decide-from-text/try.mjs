#!/usr/bin/env node
// Try typed Decide requests on this Mac, end to end: the rules in
// packages/core/pickerFromText.js, then, for the sentences they cannot read a
// mood from, this Mac's on-device model through the same Swift file the iPhone
// app ships. Needs a Mac with Apple Intelligence switched on.
//
//   node scripts/decide-from-text/try.mjs                  the sample sentences
//   node scripts/decide-from-text/try.mjs "a scary show"   your own
//
// Prints what each sentence turned into. Nothing is sent anywhere.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PICKER_MOOD_INSTRUCTIONS, pickerMoodFields, cleanPickerText, readPickerText, moodsFromAnswer, pickerRequestFromText,
} from '../../packages/core/pickerFromText.js';
import { defaultPickerOptions } from '../../packages/core/tonightPicker.js';
import { SAMPLES } from './samples.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const typed = process.argv.slice(2);
const prompts = (typed.length ? typed : SAMPLES.map(s => s.text)).map(cleanPickerText);
const ctx = { hasServices: true, hasWatchlist: true };

// Only the sentences the app would ask the model about.
const forModel = prompts.filter((p) => { const r = readPickerText(p, ctx); return !r.moods.length && r.unread; });
const replies = new Map();
if (forModel.length) {
  const work = mkdtempSync(join(tmpdir(), 'decide-try-'));
  const bin = join(work, 'decide-try');
  execFileSync('xcrun', ['swiftc', '-O', '-swift-version', '5', '-module-cache-path', join(work, 'modules'), '-o', bin,
    join(root, 'apps/mobile/modules/plot-language-model/ios/StructuredAnswer.swift'),
    join(here, 'main.swift')], { stdio: ['ignore', 'inherit', 'inherit'] });
  const run = spawnSync(bin, [], {
    input: JSON.stringify({ instructions: PICKER_MOOD_INSTRUCTIONS, fields: pickerMoodFields(), prompts: forModel }),
    encoding: 'utf8',
  });
  process.stderr.write(run.stderr);
  if (run.status !== 0) process.exit(run.status ?? 1);
  for (const line of run.stdout.trim().split('\n')) {
    const reply = JSON.parse(line);
    replies.set(reply.prompt, reply);
  }
}

const base = defaultPickerOptions(ctx);
let wrong = 0;
for (const prompt of prompts) {
  const reply = replies.get(prompt);
  const askModel = reply ? async () => { if (reply.error) throw new Error(reply.error); return reply.answer; } : null;
  const request = await pickerRequestFromText(prompt, { ...ctx, askModel });
  // Only what the sentence changed from the default request.
  const changed = request && Object.fromEntries(Object.entries(request.options).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base[k])));
  const moods = reply && !reply.error ? moodsFromAnswer(reply.answer) : [];
  const sample = typed.length ? null : SAMPLES.find(s => cleanPickerText(s.text) === prompt);
  let verdict = '     ';
  if (sample) {
    const ok = !reply?.error && (sample.accept.length ? moods.length > 0 && moods.every(m => sample.accept.includes(m)) : moods.length === 0);
    if (!ok) wrong += 1;
    verdict = ok ? 'ok   ' : 'WRONG';
  }
  const how = reply ? (reply.error ? `model error: ${reply.error}` : `model ${reply.seconds.toFixed(1)}s said ${moods.join(' + ') || 'none'}`) : 'rules only, the model was not asked';
  console.log(`${verdict} ${prompt}\n        -> ${JSON.stringify(changed)}  (${how})${verdict === 'WRONG' ? `\n        acceptable: ${sample.accept.join(', ') || 'none'}` : ''}`);
}
if (!typed.length) console.log(`\n${prompts.length - wrong} of ${prompts.length} read acceptably.`);
