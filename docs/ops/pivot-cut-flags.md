# Pivot cut flags: shared lists

Watch Together and Compare (taste overlap) are deleted from Plot (PR #1859).
Shared/collaborative lists stay: members view and edit lists they were invited
to. Only adding new people is paused, with a quiet note in its place.

## Remaining flag

| Feature | Web flag | Mobile flag | Default |
|---|---|---|---|
| Shared/collaborative lists (viewing, editing, member lists, shared sections) | `VITE_SHOW_SHARED_LISTS` | `EXPO_PUBLIC_SHOW_SHARED_LISTS` | on |

Shared lists default to on (set to `false` to hide). The flag has a PostHog
kill switch (`kill-shared-lists`) that can hide shared lists even when the env
flag is on. See `packages/core/killSwitches.js`.

## What was deleted

Watch Together (sessions, /together routes, adding people to lists, partner
hooks, invite/join-by-link UI) and Compare (/compare routes, taste overlap UI,
Saved by Sam, profile compare button) are fully removed. The marketing-site
surfaces (taste-match.html, footer/nav links, functions/watch-with/) are also
removed.

## What stays

- Shared list viewing: My Lists shared section/split, ListPage shared grid,
  ListSections members and "added by" filter, MediaPanel shared-list row.
- Shared list editing: rename, add/remove titles with added_by, leave list,
  delete by owner.
- Core: `packages/core/sharedLists.js` (isSharedList, listMembers,
  splitListsBySharing, filterByAddedBy, addedById, joinNames, personName,
  sharedListMenuItems).
- Copy: `packages/core/copy/collaborativeLists.js` (including addPeoplePaused).
- Database: no changes. Shared-list RPCs (add_shared_list_item,
  remove_shared_list_item, rename_shared_list, leave_shared_list) stay in use.
- Taste overlap: `packages/core/tasteOverlap.js` kept (regression test guard).

## Archive reference

The last commit on `main` before Watch Together and Compare were hidden:
`a2b43171` (2026-12-02). PR #1848 (hide) and PR #1859 (delete) stack on it.
