import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Browser auto-translate (Google Translate, Chrome translate) replaces React-
 * owned text nodes with <font> wrappers. When React re-renders a dynamic
 * region it tries insertBefore/removeChild on a node the translator moved,
 * causing a NotFoundError crash. `translate="no"` tells the translator to
 * leave a subtree alone. These tests assert the guards are on the dynamic,
 * frequently re-rendered regions so they are not accidentally removed. */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const WEB_SRC = join(REPO_ROOT, 'apps/web/src/components');
const read = (file) => readFileSync(join(WEB_SRC, file), 'utf8');

test('SearchPalette results list has translate="no"', () => {
  const src = read('SearchPalette.jsx');
  assert.match(src, /id="search-palette-list"[^>]*translate="no"/,
    'SearchPalette\'s result listbox must carry translate="no"');
});

test('TitleFootBar Save/Saving button text is wrapped in a translate="no" span', () => {
  const src = read('TitleFootBar.jsx');
  assert.match(src, /<span translate="no">\{saving \?/,
    'TitleFootBar\'s Save/Saving toggle must be in a <span translate="no">');
});
