import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { isSharedList, listMembers, sharedListMenuItems } from '@plot/core/sharedLists.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Emma, 2 Dec 2026: shared lists stay. Hiding Watch Together must not hide a
// list someone was invited to, or stop its members editing it. Only adding
// new people (which needs a Watch Together partner) is paused.

const ME = 'user-member';
const invitedList = {
  id: 'list-1', name: 'Friday films', user_id: 'user-owner', role: 'member',
  people: [
    { user_id: 'user-owner', display_name: 'Owner', role: 'owner' },
    { user_id: ME, display_name: 'Member', role: 'member' },
  ],
  items: [],
};

test('lists load with shared lists included while Watch Together is off', () => {
  assert.match(read('../../src/App.jsx'), /includeShared: SHOW_SHARED_LISTS\b/);
  assert.match(read('../../../mobile/contexts/AppDataContext.tsx'), /includeShared: SHOW_SHARED_LISTS\b/);
  for (const file of ['../../src/App.jsx', '../../../mobile/contexts/AppDataContext.tsx']) {
    assert.doesNotMatch(read(file), /includeShared: SHOW_WATCH_TOGETHER/);
  }
});

test('viewing a shared list does not depend on the Watch Together flag', () => {
  const viewing = [
    ['../../src/components/ListPage.jsx', /const sharedGrid = SHOW_SHARED_LISTS &&/],
    ['../../src/components/ListSections.jsx', /const shared = SHOW_SHARED_LISTS &&/],
    ['../../src/components/MyListsView.jsx', /const split = SHOW_SHARED_LISTS/],
    ['../../../mobile/app/(app)/my-lists.tsx', /const shared = SHOW_SHARED_LISTS &&/],
    ['../../../mobile/app/(app)/my-lists-layout.tsx', /const hasShared = SHOW_SHARED_LISTS &&/],
  ];
  for (const [file, pattern] of viewing) assert.match(read(file), pattern, file);
});

test('an invited member is still recognised and listed on the shared list with Watch Together off', () => {
  assert.equal(isSharedList(invitedList, ME), true);
  assert.ok(listMembers(invitedList, ME).some(m => m.isYou));
});

test('shared list members can leave and owners can rename, without a Watch Together gate', () => {
  const sections = read('../../src/components/ListSections.jsx');
  // Rename is owner-only; members can leave.
  assert.match(sections, /label: 'Rename'/);
  assert.match(sections, /leaveList/);
  // None of the shared-list actions depend on SHOW_WATCH_TOGETHER.
  assert.doesNotMatch(sections, /SHOW_WATCH_TOGETHER/);
});

test('only adding people is paused: no invite entry, a quiet note in its place', () => {
  const items = sharedListMenuItems({ isShared: true, sharedListsOn: true });
  assert.deepEqual(items, [{ label: 'paused', disabled: true }]);
  assert.equal(items.some(i => i.action === 'invite'), false);
});

test('turning shared lists off hides them too', () => {
  assert.deepEqual(sharedListMenuItems({ isShared: true, sharedListsOn: false }), []);
});
