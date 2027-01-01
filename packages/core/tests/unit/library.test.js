import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APP_NAV_ITEMS, LIBRARY_TABS, MY_LISTS_TABS, isActiveView, libraryHistoryPath, libraryTabFromParams, libraryTabs,
  pathForView, titleForView, viewFromPath, documentTitle,
} from '../../navigation.js';
import { MEDIA_CATALOG_ENABLED } from '../../features.js';
import { screenNameFromSegments } from '../../../../apps/mobile/lib/screenName.js';

const read = path => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

test('Library is one menu item at the old My Lists address, and History is not a menu item', () => {
  const library = APP_NAV_ITEMS.find(item => item.id === 'my-lists');
  assert.deepEqual({ label: library.label, path: library.path, primary: library.primary }, { label: 'Library', path: '/my-lists', primary: true });
  assert.equal(APP_NAV_ITEMS.some(item => item.id === 'history' || item.path === '/history'), false);
  assert.equal(pathForView('my-lists'), '/my-lists');
  assert.equal(titleForView('my-lists'), 'Library');
  // Still a name: the search scope chip and the tab read it.
  assert.equal(titleForView('history'), 'History');
});

test('Library has a Lists tab and a History tab on web, and History in the Show menu on mobile', () => {
  assert.deepEqual(LIBRARY_TABS.slice(0, 2).map(tab => tab.id), ['lists', 'history']);
  assert.equal(MY_LISTS_TABS.some(tab => tab.id === 'history'), true);
});

test('only ?tab=history opens History; anything else is Lists', () => {
  const tab = query => libraryTabFromParams(new URLSearchParams(query));
  assert.equal(tab('tab=history'), 'history');
  assert.equal(tab(''), 'lists');
  assert.equal(tab('tab=lists'), 'lists');
  assert.equal(tab('tab=nonsense'), 'lists');
  assert.equal(libraryTabFromParams(null), 'lists');
});

test('books, games and anime are a third Library tab only while their switch is on', () => {
  assert.deepEqual(libraryTabs({ mediaCatalog: false }).map(tab => tab.id), ['lists', 'history']);
  const on = libraryTabs({ mediaCatalog: true });
  assert.deepEqual(on.map(tab => [tab.id, tab.label]), [['lists', 'Lists'], ['history', 'History'], ['media', 'Books, games, anime and manga']]);
  // The app's own tabs follow the switch.
  assert.deepEqual(LIBRARY_TABS, libraryTabs({ mediaCatalog: MEDIA_CATALOG_ENABLED }));

  const tab = (query, tabs) => libraryTabFromParams(new URLSearchParams(query), tabs);
  assert.equal(tab('tab=media', on), 'media');
  assert.equal(tab('tab=history', on), 'history');
  assert.equal(tab('tab=nonsense', on), 'lists');
  // Off, a saved ?tab=media link opens Lists, never an empty page.
  assert.equal(tab('tab=media', libraryTabs({ mediaCatalog: false })), 'lists');
});

test('an old /history link lands on the History tab with its query kept', () => {
  assert.equal(libraryHistoryPath(), '/my-lists?tab=history');
  assert.equal(libraryHistoryPath(''), '/my-lists?tab=history');
  assert.equal(libraryHistoryPath('?stat=genre&genre=18&year=2026'), '/my-lists?tab=history&stat=genre&genre=18&year=2026');
  assert.equal(libraryHistoryPath({ share: 'year' }), '/my-lists?tab=history&share=year');
  // A stray tab in the old link cannot send it anywhere else.
  assert.equal(libraryHistoryPath('?tab=lists&share=year'), '/my-lists?tab=history&share=year');
  // The History tab keeps Library lit in the menu.
  assert.equal(isActiveView(viewFromPath('/my-lists'), 'my-lists'), true);
});

test('web: /history redirects into Library and /my-lists renders Library', () => {
  const router = read('apps/web/src/router.jsx');
  assert.match(router, /path: 'history',\s+element: wrap\(<HistoryStageB \/>\)/);
  assert.match(router, /path: 'my-lists', element: wrap\(<LibraryStageB \/>\)/);
});

test('iPhone: the History screen redirects into Library, is not a tab, and is not counted as a screen', () => {
  const history = read('apps/mobile/app/(app)/history.tsx');
  assert.match(history, /<Redirect href=\{\{ pathname: '\/\(app\)\/my-lists', params: \{ \.\.\.params, \[LIBRARY_TAB_PARAM\]: 'history' \} \}/);
  const layout = read('apps/mobile/app/(app)/_layout.tsx');
  // Hidden from the bar through the STAGE_B_HIDDEN list, each rendered with href: null.
  assert.match(layout, /const STAGE_B_HIDDEN = \[\s*'history',/);
  assert.match(layout, /STAGE_B_HIDDEN\.map\(name => <Tabs\.Screen key=\{name\} name=\{name\} options=\{\{ href: null \}\} \/>\)/);
  assert.equal(screenNameFromSegments(['(app)', 'history']), null);
  assert.equal(screenNameFromSegments(['(app)', 'my-lists']), '/my-lists');
});

test('the browser tab names the page, and Home is just Plot', () => {
  assert.equal(documentTitle(titleForView('my-lists')), 'Library · Plot');
  assert.equal(documentTitle(titleForView('home')), 'Plot');
  assert.equal(documentTitle(titleForView('nowhere-known')), 'Plot');
  assert.equal(documentTitle('@someone'), '@someone · Plot');
  assert.equal(documentTitle(''), 'Plot');
  assert.equal(documentTitle(null), 'Plot');
});
