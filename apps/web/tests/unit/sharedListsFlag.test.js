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

test('a member keeps rename, add and remove titles, and leave with Watch Together off', () => {
  const sections = read('../../src/components/ListSections.jsx');
  // Rename is offered to members and owners alike, with no flag around it.
  assert.match(sections, /\{ label: 'Rename', onClick: \(\) => \{ setRenameValue\(list\.name\); setRenaming\(true\); \} \},/);
  // Leaving is the member's menu entry, not behind a flag.
  assert.match(sections, /leaveList/);
  assert.doesNotMatch(sections, /SHOW_WATCH_TOGETHER[^\n]*(Rename|leaveList|removeItem|addItem)/);
});

test('only adding people is paused: no invite entry, a quiet note in its place', () => {
  const items = sharedListMenuItems({ isOwner: false, isShared: true, sharedListsOn: true, wtOn: false });
  assert.deepEqual(items, [{ label: 'paused', disabled: true }]);
  assert.equal(items.some(i => i.action === 'invite'), false);
});

test('turning shared lists off hides them too', () => {
  assert.deepEqual(sharedListMenuItems({ isOwner: false, isShared: true, sharedListsOn: false, wtOn: false }), []);
});
