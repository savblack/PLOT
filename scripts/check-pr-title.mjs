#!/usr/bin/env node
/**
 * Fail when the subject a squash merge would land is not a conventional
 * commit. An early step of .github/workflows/ci.yml, pull requests only.
 *
 * The title is read from GitHub now, not from the event that started the run:
 * a re-run after the title was fixed must see the fixed title. Editing a title
 * starts nothing, so a wrong title costs this one short step, and the fix is
 * "edit the title, then re-run the failed job".
 *
 * Env: GITHUB_REPOSITORY, PR_NUMBER, GH_TOKEN (pull-requests: read).
 * Rules: scripts/lib/prTitle.mjs.
 */
import { execFileSync } from 'node:child_process';
import { titleProblems } from './lib/prTitle.mjs';

const { GITHUB_REPOSITORY: repo, PR_NUMBER: number, GH_TOKEN: token } = process.env;
if (!repo || !number) {
  console.error('Set GITHUB_REPOSITORY and PR_NUMBER.');
  process.exit(1);
}

const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${number}`, {
  headers: {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'plot-ci',
  },
});
if (!res.ok) {
  console.error(`Could not read pull request #${number} (${res.status}).`);
  process.exit(1);
}
const pr = await res.json();

// The PR's own commits, without merges of main into the branch. Needs the full
// history CI already checks out.
let commitSubjects = [];
try {
  commitSubjects = execFileSync('git', ['log', '--no-merges', '--reverse', '--format=%s', 'origin/main..HEAD'], { encoding: 'utf8' })
    .split('\n').filter(Boolean);
} catch {
  // No origin/main to compare with: judge the title alone.
}

const problems = titleProblems({ title: pr.title, commitSubjects });
if (problems.length) {
  for (const p of problems) console.error(`::error title=Pull request title::${p}`);
  console.error('Fix it, then re-run this job. Editing the title does not start CI by itself.');
  process.exit(1);
}
console.log(`"${pr.title}" is a conventional commit subject.`);
