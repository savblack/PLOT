/**
 * Decide how much CI a diff needs.
 *
 * none: docs and marketing markdown only. No install.
 * fast: lint, unit tests, contract checks, and the production build.
 * full: fast, plus the web Storybook build, its interaction tests, and
 * Playwright. Only for changes that can alter the web app in a browser.
 */

const NONE_OK = (file) => {
  if (file.startsWith('docs/')) return true;
  if (file.startsWith('marketing/') && file.endsWith('.md')) return true;
  if (!file.includes('/') && file.endsWith('.md')) return true;
  return false;
};

// Storybook (apps/web/src/stories) and Playwright (apps/web/tests/smoke) both
// exercise the web app only. The iPhone app, the marketing site and the
// Workers have no Storybook or browser test any more, so a change there gains
// nothing from the full tier: lint, their unit tests and the mobile typecheck
// run on fast. The lockfile is full because a dependency bump is exactly what
// a browser test catches and a typecheck does not.
const isFullPath = (file) => (
  (file.startsWith('apps/web/') && !file.startsWith('apps/web/workers/'))
  || file.startsWith('packages/ui/')
  || file === 'packages/core/tokens.js'
  || file === 'apps/mobile/lib/tokens.ts'
  || file === 'pnpm-lock.yaml'
  || file.includes('.stories.')
  || file.includes('/.storybook')
);

/**
 * @param {string[]} files repo-relative paths
 * @param {{ branch?: string, labels?: string[], commitMessage?: string }} [opts]
 */
export function classifyChanges(files, opts = {}) {
  const list = (files || []).map((file) => file.trim()).filter(Boolean);
  const labels = new Set((opts.labels || []).map((label) => label.toLowerCase()));
  const message = opts.commitMessage || '';
  if (/\[full-ci\]/i.test(message)) labels.add('full-ci');

  let tier = 'fast';
  if (list.length === 0 || list.every(NONE_OK)) tier = 'none';
  if (list.some(isFullPath) || labels.has('full-ci')) tier = 'full';

  return { tier };
}
