import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_NAV_ITEMS, isActiveView, isMoreView, viewFromPath } from '../../navigation.js';

const active = (path, id) => isActiveView(viewFromPath(path), id);

test('removed features have no nav item or active More state', () => {
  assert.equal(APP_NAV_ITEMS.some(item => ['together', 'compare'].includes(item.id)), false);
  for (const path of ['/together', '/together/pick', '/compare', '/u/sam/compare']) {
    assert.equal(isMoreView(viewFromPath(path)), false, path);
  }
});

test('nested My Lists pages keep their parent lit', () => {
  assert.equal(active('/my-lists/want', 'my-lists'), true);
  assert.equal(active('/home', 'my-lists'), false);
});

test('isMoreView: More lights for the places it opens, not for tabs', async () => {
  // New Releases is out of the menu while its page is hidden (features.js).
  for (const view of ['tonight', 'notifications', 'settings', 'profile', 'your-people']) {
    assert.equal(isMoreView(view), true, view);
  }
  for (const view of ['home', 'calendar', 'my-lists', 'my-lists/want', 'history', 'search', 'u/maya', '']) {
    assert.equal(isMoreView(view), false, view);
  }
});
