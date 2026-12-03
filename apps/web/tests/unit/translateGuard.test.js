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

test('CalendarStream has translate="no" on the stream container', () => {
  const src = read('CalendarStream.jsx');
  assert.match(src, /className=.*cal-stream[^>]*translate="no"/,
    'CalendarStream\'s .cal-stream div must carry translate="no"');
});

test('CalendarSidePanel has translate="no" on the mini calendar card', () => {
  const src = read('CalendarSidePanel.jsx');
  assert.match(src, /className="cal-mini-card"[^>]*translate="no"/,
    'CalendarSidePanel\'s .cal-mini-card div must carry translate="no"');
});

test('CalendarEventRows has translate="no" on the event rows', () => {
  const src = read('CalendarEventRows.jsx');
  assert.match(src, /className="cal-stream-rows"[^>]*translate="no"/,
    'CalendarEventRows\' .cal-stream-rows div must carry translate="no"');
});

test('CalendarView wraps the stream in an ErrorBoundary', () => {
  const src = read('CalendarView.jsx');
  assert.match(src, /import ErrorBoundary from/,
    'CalendarView must import ErrorBoundary');
  assert.match(src, /<ErrorBoundary>[\s\S]*?<CalendarStream/,
    'CalendarStream must be wrapped in an ErrorBoundary');
});

test('Home shelves container has translate="no"', () => {
  const src = read('DiscoverView.jsx');
  assert.match(src, /className="discover-sections home-stream"[^>]*translate="no"/,
    'DiscoverView\'s .discover-sections.home-stream div must carry translate="no"');
});

test('SearchPalette results list has translate="no"', () => {
  const src = read('SearchPalette.jsx');
  assert.match(src, /id="search-palette-list"[^>]*translate="no"/,
    'SearchPalette\'s result listbox must carry translate="no"');
});

test('HistoryView stream has translate="no"', () => {
  const src = read('HistoryView.jsx');
  assert.match(src, /className="hist-stream"[^>]*translate="no"/,
    'HistoryView\'s .hist-stream div must carry translate="no"');
});

test('MyListsView stream has translate="no"', () => {
  const src = read('MyListsView.jsx');
  assert.match(src, /className="cal-stream mylists-stream"[^>]*translate="no"/,
    'MyListsView\'s .mylists-stream div must carry translate="no"');
});

test('MediaPanel watchlist pill label has translate="no"', () => {
  const src = read('MediaPanel.jsx');
  // The pill label that toggles between "In watchlist" and "Add to watchlist"
  const pillMatches = src.match(/panel-pill-label[^>]*translate="no"/g) || [];
  assert.ok(pillMatches.length >= 2,
    'MediaPanel\'s toggling pill labels (watchlist + status) must carry translate="no"');
});

test('TitleFootBar Save/Saving button text is wrapped in a translate="no" span', () => {
  const src = read('TitleFootBar.jsx');
  assert.match(src, /<span translate="no">\{saving \?/,
    'TitleFootBar\'s Save/Saving toggle must be in a <span translate="no">');
});
