/**
 * Is this the subject of a conventional commit?
 *
 * Squash is the only merge method, and GitHub's squash title setting is
 * COMMIT_OR_PR_TITLE: a one-commit PR lands that commit's subject, and a PR
 * with more than one commit lands the PR title. release-please reads the
 * squash commit on main, so whichever subject lands has to be conventional.
 *
 * This replaced .github/workflows/pr-title.yml (a separate workflow run on
 * every PR open, edit and push) on 2026-12-22. It is read by
 * scripts/check-pr-title.mjs, an early step of CI, and by
 * scripts/auto-merge.mjs just before a merge.
 */

// `content` is used for website copy PRs. Scope stays optional: some merged
// titles are `feat:` with no scope.
export const TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert', 'content'];

const SUBJECT = new RegExp(`^(${TYPES.join('|')})(\\([^()\\r\\n]+\\))?!?: \\S.*$`);

/** @param {string} subject one line: a PR title or a commit's first line */
export function isConventional(subject) {
  return SUBJECT.test(String(subject ?? '').trim());
}

/**
 * What is wrong with the subject a squash merge would land, as sentences a
 * person can act on. Empty when nothing is.
 * @param {{ title: string, commitSubjects?: string[] }} pr `commitSubjects` are the PR's own commits, oldest first
 * @returns {string[]}
 */
export function titleProblems({ title, commitSubjects = [] }) {
  const want = `Start it with one of ${TYPES.join(', ')}, an optional (scope), then ": " and a summary, like "fix(web): keep the filter when the list reloads".`;
  const problems = [];
  if (!isConventional(title)) problems.push(`The pull request title "${title}" is not a conventional commit. ${want}`);
  if (commitSubjects.length === 1 && !isConventional(commitSubjects[0])) {
    problems.push(`This pull request has one commit, so its subject "${commitSubjects[0]}" is what lands on main, and it is not a conventional commit. Reword the commit, or push a second commit so the title lands instead.`);
  }
  return problems;
}
