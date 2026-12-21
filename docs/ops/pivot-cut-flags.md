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
- Taste overlap: `packages/core/tasteOverlap.js` and its two tests were deleted on 2026-12-18. Nothing else read them.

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
| `INSIGHTS_ENABLED` | Insights page and its menu item | The stats beside History, and the titles behind each stat (free for every account since 18 Dec 2026) |
| `NEW_RELEASES_PAGE_ENABLED` | New Releases page and its menu item | Shelves on Home |
| `BROWSE_ENABLED` | Browse page (titles sharing a keyword); keyword chips on a title become plain labels | Genre chips, which open Home filtered to that genre |
| `TALENT_PAGES_ENABLED` (**back on since 13 Dec 2026**) | Person pages and the person panel; people in search; cast and crew names become plain text | The names and photos themselves |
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

### Server work for hidden features

Savannah asked on 4 Dec 2026 for the background work behind hidden features
to be turned off. What was done, and how each piece comes back:

| Server work | State | Follows the switch by itself? | To bring it back |
|---|---|---|---|
| `functions/u/[username].js` (server-rendered public profile) | Off. Every handle gets the plain app shell with `noindex` (meta tag and `X-Robots-Tag`), `no-store`, and Supabase is not asked. Not a 404, so an old shared link still opens Plot, which sends it Home | Yes, it imports `PUBLIC_PROFILES_ENABLED` | Flip the switch |
| `functions/sitemap-profiles.xml.js` | Off. Served as an empty sitemap, Supabase is not asked. `robots.txt` and `sitemap.xml` still point at it | Yes, same import | Flip the switch |
| pg_cron `premium-alerts-people` (person alerts, and the Your people feed) | Paused by `20261204140000_pause_hidden_feature_jobs.sql` | No. The database cannot read `features.js` | A migration, in the same change as `PERSON_ALERTS_ENABLED`: `select cron.alter_job(job_id := jobid, active := true) from cron.job where jobname = 'premium-alerts-people';` |
| pg_cron `premium-alerts-seasons` (season-ready alerts) | Paused, same migration | No | The same, for `premium-alerts-seasons` |
| pg_cron `alert-email-delivery` (the "also email me" option, `ALERT_EMAIL_ENABLED`) | Paused, same migration. It was never switched on: each daily run planned and sent nothing | No | The same, for `alert-email-delivery`, with the `ALERT_EMAIL_DELIVER` secret |

Paused means `active = false` on the job: its schedule and command are kept,
nothing is dropped, and the hourly pg_cron health check skips a paused job. A
job un-paused later only looks back three days (people) or seven days (email),
so nobody gets a backlog.

Left running on purpose:

- `kofi-webhook` still records Ko-fi tips and supporter badges. Ko-fi calls it
  whenever a supporter pays, whether or not the app shows the link, and a
  recurring supporter keeps paying. Turning it off would lose real payments
  and the badge that stays visible.
- `people-feed-refresh` is not a scheduled job. It runs only when a signed-in
  Premium person follows someone, and that button is hidden, so nothing calls it.
- Follow, follow-request and Top 5 tables, RPCs and their notification
  triggers. They run only when someone uses the hidden feature, which no
  screen offers now. The rows they would write are not listed
  (`HIDDEN_NOTIFICATION_TYPES`).
- The free alerts: `new-episode-notifications`, `movie-release-notifications`,
  `streaming-arrival-alerts`, `send-push`, `push-receipts`. Also
  `smart-list-digest` and `refresh-premium-badges`. (`episode-drop-alerts` was
  on this list until it was removed on 2026-12-18, see
  `docs/features/episode-drop-times.md`.)
- The TV guide was deleted from the code on 2026-12-21 (Savannah), including
  its listings refresh workflow. The `broadcast_preferences` table, the
  `broadcast-guide` storage bucket and its migration are still in the database
  and need a separate, confirmed migration to remove.

Insights, New Releases, Browse, Talent pages, Top 5, custom looks and the
community page have no scheduled or server-rendered work of their own.

Copy that still names a hidden feature and is being rewritten separately:
`packages/core/copy/plansPage.js` (the Premium feature lists on web's Plans
page and in iPhone Settings, Billing), `packages/core/upgradeSheet.js`, and the
marketing site.

### Wording that changed while follows are hidden

On 2026-12-18 the community guidelines (`apps/website/community.html` and its
copy `apps/web/src/pages/CommunityPage.jsx`) stopped describing follow
requests, because nobody can reach one. When `FOLLOWS_ENABLED` goes back on,
put these three sentences back in both files:

- Reporting: "Every profile, search result and follow request has a Report
  option."
- Blocking: "You can do it from anywhere you see them: their profile, your
  followers and following lists, or a follow request."
- Blocking: "Blocking removes any follows between you in both directions,
  cancels a pending follow request, and hides each of you from the other."

Later the same day Savannah decided reporting is by email only: every profile
is private and nobody can search for or see another profile, so the Reporting
section now reads "To report something, email us at reports@theplot.tv..." and
no longer mentions a Report option. If profiles come back, decide again
whether the in-app Report option is described there.
She also had the Blocking section deleted from both files, for the same
reason. If profiles come back, it has to be written again; the two Blocking
sentences listed above only make sense inside it.

Also check before the next App Store submission: the review notes in
`docs/launch/app-review-notes.md` tell the reviewer to reach Report and Block
through Followers on a profile, which is hidden while `PUBLIC_PROFILES_ENABLED`
and `FOLLOWS_ENABLED` are off.

### Tests

- `packages/core/tests/unit/pivotCutFlags.test.js`: every switch is off, the
  menu is exactly Home, Calendar, Library, Decide, Search, Settings (Library
  is My Lists and History in one place since 4 Dec 2026; see
  `packages/core/tests/unit/library.test.js`).
- `apps/web/tests/unit/pivotCutRoutes.test.js`: each hidden route (web) and
  screen (iPhone) is behind its switch and sends an old link Home.
- `apps/web/tests/unit/pivotCutServerJobs.test.js`: the server-rendered
  profile and the profile sitemap are off with the switch and back with it,
  and the three jobs are paused, not removed.
- The rule with a switch on is still tested where it lives, by passing the
  "on" argument (`canUseFamily`, `effectiveFamily`, `visibleHomePins`,
  `buildShareCards`, `shareCaption`, `deriveFinishingTouches`,
  `derivePremiumFirstWeek`, `parsePanelParam`, `parseSearchScope`).
