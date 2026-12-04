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

## Hidden on 4 Dec 2026: the rest of the cut list

The remaining features from the 2 Dec 2026 cut list are hidden, not deleted.
Each has a switch in `packages/core/features.js`, a plain constant set to
`false`. Web and iPhone read the same constant, so one edit turns a feature
back on for both (web on the next deploy, iPhone on the next App Store build).
There is no env var and no PostHog kill switch for these.

While a switch is off: every way in is removed on both apps, the page or
screen sends an old link Home, the feature's rows are left out of
Notifications and search, and the Premium upgrade sheet cannot open for it.
Nothing is deleted: tables, saved choices, data export and delete-account are
untouched.

| Switch | What it hides | Left visible on purpose |
|---|---|---|
| `INSIGHTS_ENABLED` | Insights page and its menu item | The stats beside History, and its Premium drill-downs |
| `NEW_RELEASES_PAGE_ENABLED` | New Releases page and its menu item | Shelves on Home |
| `BROWSE_ENABLED` | Browse page (titles sharing a keyword); keyword chips on a title become plain labels | Genre chips, which open Home filtered to that genre |
| `TALENT_PAGES_ENABLED` | Person pages and the person panel; people in search; cast and crew names become plain text | The names and photos themselves |
| `PUBLIC_PROFILES_ENABLED` | Profile pages and their History, Favorites and Lists sections; "View your profile"; the profile link and share rows in Settings; accounts in search; the profile link in share-card captions (it points at Plot instead) | Name, username, photo and email in Settings. The two privacy controls (public or private profile, who sees the watchlist). A list shared by link |
| `FOLLOWS_ENABLED` | Your people page, its Home shelf and suggestions, follow requests, follow rows in Notifications, the "find friends" first-run step | Nothing |
| `TOP_FIVE_ENABLED` | Top 5 section and tab in My Lists, "Add to Top 5" on a title, Top 5 rows in search, the Top 5 share cards | Nothing |
| `CUSTOM_LOOKS_ENABLED` | Themes gallery and theme chips, app icon picker, pinned shelves on Home, custom artwork | Light, Dark and System. The free Customize Home (shelf order, hidden shelves, density, card style) |
| `PERSON_ALERTS_ENABLED` | Follow buttons on cast and crew, season-ready alerts, the People and alerts group in Settings, their rows in Notifications | The free episode and streaming alerts |
| `COMMUNITY_PAGE_ENABLED` | `/community` in the web app | The marketing site's own page. The Community Standards link in the sign-in and sign-out agreement lines (it opens the website page while this is off). The Community Standards row in iPhone Settings (it always opens the website page; App Store guideline 1.2) |
| `SUPPORT_LINK_ENABLED` | The Ko-fi "Support Plot" link in the account menu, the drawer and Settings | Supporter badges on avatars |

Three helpers in the same file follow from the switches and are what the apps
read in shared places: `HIDDEN_NAV_IDS` (menu items), `HIDDEN_UPGRADE_REASONS`
with `upgradeReasonAllowed()` (the upgrade sheet), and
`HIDDEN_NOTIFICATION_TYPES` (Notifications list and unread count).

### Saved choices

A saved theme, pinned shelf, custom artwork choice, Top 5, follow or sidebar
order is left exactly as stored and comes back with its switch. While
`CUSTOM_LOOKS_ENABLED` is off a stored Premium theme shows as the default in
the same light or dark mode. One exception to "sensible default": an alternate
app icon already on someone's Home Screen stays there. iOS keeps no second copy
of that choice, so putting the standard icon back would discard it and show a
system alert.

### Shared list links

A list shared by link (`app.theplot.tv/list/<id>`) is served by
`functions/list/[id].js` and does not need the profile page. A list set to
"anyone with the link" always opens. A list set to "public" opens only while
its owner's profile is public (`isListShareable` in
`packages/core/customLists.js`), which is why the public or private switch
stays in Settings. While profiles are hidden the owner's name on that page is
plain text, not a link to their profile.

### What these switches cannot reach

Server code cannot read `features.js`. Still running, unchanged:

- `functions/u/[username].js` (the server-rendered public profile) and
  `functions/sitemap-profiles.xml.js`. A public profile is still served to
  search engines and to anyone who opens the link signed out; inside the app
  the link then goes Home. Taking these down is a separate decision.
- Cron jobs `premium-alerts-people` and `premium-alerts-seasons` (edge function
  `premium-alerts`) still write `person_release` and `season_ready` rows for
  existing follows. The apps do not list them. They are not push types
  (`PUSH_TYPES` in `supabase/functions/_shared/pushDelivery.js`).
- `people-feed-refresh` still refreshes the Your people feed.
- `kofi-webhook` still records Ko-fi tips and supporter badges.
- Follow, follow-request and Top 5 tables, RPCs and their notification triggers.

Copy that still names a hidden feature and is being rewritten separately:
`packages/core/copy/plansPage.js` (the Premium feature lists on web's Plans
page and in iPhone Settings, Billing), `packages/core/upgradeSheet.js`, and the
marketing site.

### Tests

- `packages/core/tests/unit/pivotCutFlags.test.js`: every switch is off, the
  menu is exactly Home, Calendar, Library, Decide, Search, Settings (Library
  is My Lists and History in one place since 4 Dec 2026; see
  `packages/core/tests/unit/library.test.js`).
- `apps/web/tests/unit/pivotCutRoutes.test.js`: each hidden route (web) and
  screen (iPhone) is behind its switch and sends an old link Home.
- The rule with a switch on is still tested where it lives, by passing the
  "on" argument (`canUseFamily`, `effectiveFamily`, `visibleHomePins`,
  `buildShareCards`, `shareCaption`, `deriveFinishingTouches`,
  `derivePremiumFirstWeek`, `parsePanelParam`, `parseSearchScope`).
