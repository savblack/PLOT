// The pivot cuts of 2 Dec 2026: every switch still cut is off, and with it
// off the shared rules both apps read leave no way in. Some cuts were reversed:
// talent pages (and people in search) came back on 13 Dec 2026, Insights on
// 21 Dec 2026, and public profiles and follows on 28 Dec 2026. The rule
// with a switch
// on is covered where each rule lives (themes, homeLayout, shareCards,
// premiumFirstWeek, onboardingRedesign, panelLink, and web's search test).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as features from '../../features.js';
import { APP_NAV_ITEMS, MY_LISTS_TABS, PRIMARY_NAV_ITEMS, isMoreView } from '../../navigation.js';
import { orderSidebarItems } from '../../uiPrefs.js';
import { SETTINGS_SECTIONS } from '../../settings.js';
import { SEARCH_PALETTE } from '../../copy/searchPalette.js';
import { upgradeSheetContent } from '../../upgradeSheet.js';

const SWITCHES = [
  'BROWSE_ENABLED',
  'TOP_FIVE_ENABLED',
  'SEASON_READY_ALERTS_ENABLED',
];

for (const name of SWITCHES) {
  test(`${name} is off by default`, () => {
    assert.equal(features[name], false);
  });
}

test('public profiles and follows are back on (28 Dec 2026)', () => {
  assert.equal(features.PUBLIC_PROFILES_ENABLED, true);
  assert.equal(features.FOLLOWS_ENABLED, true);
});

test('Premium looks are back on (21 Dec 2026), so their upgrade sheets open and the sheet guard lets them through', () => {
  assert.equal(features.CUSTOM_LOOKS_ENABLED, true);
  for (const reason of ['themes', 'pins', 'artwork']) {
    assert.ok(upgradeSheetContent(reason), reason);
    assert.equal(features.upgradeReasonAllowed(reason), reason);
    assert.equal(features.HIDDEN_UPGRADE_REASONS.includes(reason), false, reason);
  }
});

test('talent pages are back on, and search says so', () => {
  assert.equal(features.TALENT_PAGES_ENABLED, true);
  assert.match(SEARCH_PALETTE.placeholder, /people/);
  assert.match(SEARCH_PALETTE.hintBody, /actors, directors/);
});

test('following people and person alerts are back on (23 Dec 2026), worked out on the device', () => {
  assert.equal(features.PERSON_ALERTS_ENABLED, true);
  assert.ok(upgradeSheetContent('alerts'));
  assert.equal(features.upgradeReasonAllowed('alerts'), 'alerts');
});

test('Insights is back on', () => {
  assert.equal(features.INSIGHTS_ENABLED, true);
});

test('the menu is Home, Calendar, Library, Insights, Search and Settings, and nothing else', () => {
  const ids = APP_NAV_ITEMS.map(item => item.id);
  assert.deepEqual(ids, ['home', 'calendar', 'my-lists', 'insights', 'search', 'settings']);
  assert.deepEqual(PRIMARY_NAV_ITEMS.map(item => item.label), ['Home', 'Calendar', 'Library']);
  // Insights is on, so nothing is hidden. New Releases is For You's New chip now.
  assert.deepEqual(features.HIDDEN_NAV_IDS, []);
  assert.equal('NEW_RELEASES_PAGE_ENABLED' in features, false);
  for (const id of features.HIDDEN_NAV_IDS) assert.equal(isMoreView(id), false, id);
});

test('a sidebar order saved before the cut still loads, without the hidden pages', () => {
  const saved = ['insights', 'tonight', 'new-releases', 'home'];
  const ordered = orderSidebarItems(APP_NAV_ITEMS, saved).map(item => item.id);
  assert.equal(ordered.includes('insights'), true);
  assert.equal(ordered.includes('new-releases'), false);
  assert.deepEqual([...ordered].sort(), APP_NAV_ITEMS.map(item => item.id).sort());
});

test('My Lists has no Top 5 tab', () => {
  assert.equal(MY_LISTS_TABS.some(tab => tab.id === 'top10'), false);
});

test('the upgrade sheet cannot open for a hidden feature, and still opens for the rest', () => {
  for (const reason of ['seasonAlerts']) {
    // Stopped twice: the sheet copy for these was removed with the cuts, and
    // the guard refuses the reason even if copy is ever added back.
    assert.equal(upgradeSheetContent(reason), null, reason);
    assert.equal(features.upgradeReasonAllowed(reason), null, reason);
  }
  for (const reason of ['lists', 'smartLists', 'calendarFeed', 'themes', 'pins', 'artwork']) {
    assert.equal(features.upgradeReasonAllowed(reason), reason);
  }
  assert.equal(features.upgradeReasonAllowed(null), null);
});

test('follow notifications are listed again; old server person alerts and season-ready alerts are not', () => {
  assert.deepEqual(
    [...features.HIDDEN_NOTIFICATION_TYPES].sort(),
    ['person_release', 'season_ready'],
  );
  for (const type of ['follow_request', 'new_follower', 'follow_accepted']) {
    assert.equal(features.HIDDEN_NOTIFICATION_TYPES.includes(type), false, type);
  }
});

test('search names friends again, and Settings search finds the profile sharing rows', () => {
  assert.equal(SEARCH_PALETTE.placeholder, 'Search titles, people and friends…');
  assert.equal(SEARCH_PALETTE.hintBody, 'Titles, franchises, actors, directors and friends, all from one box.');
  // Top 5 is still hidden, so search does not name it.
  for (const text of [SEARCH_PALETTE.placeholder, SEARCH_PALETTE.hintBody]) {
    assert.doesNotMatch(text, /Top 5/i);
  }
  const words = SETTINGS_SECTIONS.map(section => section.keywords).join(' ');
  // Ko-fi is gone for good, whatever the switches say.
  assert.doesNotMatch(words, /ko-fi|kofi/);
  assert.match(words, /public private profile share invite requests invite link/);
});
