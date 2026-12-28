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
| `INSIGHTS_ENABLED` (**back on since 21 Dec 2026**) | Insights page and its menu item | The stats beside History, and the titles behind each stat (free for every account since 18 Dec 2026) |
| `BROWSE_ENABLED` | Browse page (titles sharing a keyword); keyword chips on a title become plain labels | Genre chips, which open Home filtered to that genre |
| `TALENT_PAGES_ENABLED` (**back on since 13 Dec 2026**) | Person pages and the person panel; people in search; cast and crew names become plain text | The names and photos themselves |
| `PUBLIC_PROFILES_ENABLED` (**back on since 28 Dec 2026**, Savannah) | Profile pages and their History and Lists sections; "View your profile"; the profile link and share rows in Settings; accounts in search; the profile link in share-card captions (it points at Plot instead) | Name, username, photo and email in Settings. The two privacy controls (public or private profile, who sees the watchlist). A list shared by link |
| `FOLLOWS_ENABLED` (**back on since 28 Dec 2026**, Savannah) | Your people page, its Home shelf and suggestions, follow requests, follow rows in Notifications, the "find friends" first-run step | Nothing |
| `TOP_FIVE_ENABLED` (still off: switched on and dropped again on 28 Dec 2026, Savannah, while the concept is rethought) | Top 5 section and tab in My Lists, "Add to Top 5" on a title, Top 5 rows in search, the Top 5 share cards | Nothing |
| `CUSTOM_LOOKS_ENABLED` (**back on since 21 Dec 2026**) | Themes gallery and theme chips, app icon picker, pinned shelves on Home, custom artwork | Light, Dark and System. The free Customize Home (shelf order, hidden shelves, density, card style) |
| `PERSON_ALERTS_ENABLED` (**back on since 23 Dec 2026, worked out on the device**) | Following an actor or director (Follow on a person's page and panel; cast and crew in the iPhone title panel) and the alerts about their new work in Notifications | The free episode and streaming alerts |
| `SEASON_READY_ALERTS_ENABLED` (split from `PERSON_ALERTS_ENABLED` on 23 Dec 2026) | Whole-season-ready alerts: the alert button on a show, its list in Settings, `season_ready` rows in Notifications | Nothing |

Public profiles and follows went back on together on 28 Dec 2026. What
that did not bring back by itself is listed under "Back on 28 Dec 2026: what is
still outstanding" below. Read it before relying on either.

`NEW_RELEASES_PAGE_ENABLED` was removed on 24 Dec 2026: New Releases became the
New chip on For You (`buildForYouNewCards` in `packages/core/forYou.js`), and
`/new-releases` on web and `(app)/new-releases` on iPhone open For You with New on.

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
| `functions/u/[username].js` (server-rendered public profile) | **On since 28 Dec 2026.** A public profile renders its snapshot and can be indexed again. With the switch off, every handle gets the plain app shell with `noindex` (meta tag and `X-Robots-Tag`), `no-store`, and Supabase is not asked. Not a 404, so an old shared link still opens Plot, which sends it Home | Yes, it imports `PUBLIC_PROFILES_ENABLED` | Done |
| `functions/sitemap-profiles.xml.js` | **On since 28 Dec 2026.** Lists public profiles again. With the switch off it is an empty sitemap and Supabase is not asked. `robots.txt` and `sitemap.xml` point at it either way | Yes, same import | Done |
| pg_cron `premium-alerts-people` (person alerts, and the Your people feed) | **Still paused on 28 Dec 2026, with `FOLLOWS_ENABLED` back on.** Person alerts came back on 23 Dec 2026 without it: they are worked out on the device (see "Person alerts on the device" below). Its old `person_release` rows stay hidden. Your people does read what this job writes (`people_feed`): see "Back on 28 Dec 2026: what is still outstanding" | No. The database cannot read `features.js` | Not planned while production is on the free plan. It called TMDB for every followed person every day. The un-pause would be: `select cron.alter_job(job_id := jobid, active := true) from cron.job where jobname = 'premium-alerts-people';` |
| pg_cron `premium-alerts-seasons` (season-ready alerts) | Paused, same migration | No | A migration, in the same change as `SEASON_READY_ALERTS_ENABLED`: the same line, for `premium-alerts-seasons` |
| pg_cron `alert-email-delivery` (the "also email me" option; its app switch was deleted on 21 Dec 2026) | Removed on 22 Dec 2026 by `20261222100200_remove_alert_email_job.sql`, with its two edge functions. It was never switched on: each daily run planned and sent nothing | No | Not planned. The code is in git history before that migration |

Paused means `active = false` on the job: its schedule and command are kept,
nothing is dropped, and the hourly pg_cron health check skips a paused job. A
job un-paused later only looks back three days (people) or seven days (email),
so nobody gets a backlog.

Left running on purpose:

- `kofi-webhook` still records Ko-fi tips and supporter badges. Ko-fi calls it
  whenever a supporter pays, and a
  recurring supporter keeps paying. Turning it off would lose real payments
  and the badge that stays visible.
- `people-feed-refresh` is not a scheduled job. The apps call it after a
  follow only while `FOLLOWS_ENABLED` is on (it fills the Your people feed). The
  switch is back on since 28 Dec 2026, so a Premium account's follow calls it
  again.
- Follow, follow-request and Top 5 tables, RPCs and their notification
  triggers. They run only when someone uses the feature. Since 28 Dec 2026
  the screens offer it again and the follow rows are listed in Notifications
  (`HIDDEN_NOTIFICATION_TYPES` no longer names them).
- The free alerts: `new-episode-notifications`, `movie-release-notifications`,
  `streaming-arrival-alerts`, `send-push`, `push-receipts`. Also
  `smart-list-digest` and `refresh-premium-badges`. (`episode-drop-alerts` was
  on this list until it was removed on 2026-12-18, see
  `docs/features/episode-drop-times.md`.)
- The TV guide was deleted from the code on 2026-12-21 (Savannah), including
  its listings refresh workflow. The `broadcast_preferences` table, the
  `broadcast-guide` storage bucket and its migration are still in the database
  and need a separate, confirmed migration to remove.

Insights, Browse, Talent pages, Top 5, custom looks and the
community page have no scheduled or server-rendered work of their own.

Copy that still names a hidden feature and is being rewritten separately:
`packages/core/copy/plansPage.js` (the Premium feature lists on web's Plans
page and in iPhone Settings, Billing), `packages/core/upgradeSheet.js`, and the
marketing site.

### Back on 28 Dec 2026: what is still outstanding

Savannah asked for public profiles, follows and Top 5 back on 28 Dec 2026, then
dropped Top 5 again the same day to rethink it. The profile and follows switches
are `true`; `TOP_FIVE_ENABLED` is `false`. The switches only bring back what the apps draw. These
did not come back with them, and each needs its own decision:

1. **Another person's History does not load on their profile.**
   `20261222230000_close_cross_user_review_reads.sql` made `history` and
   `feed_posts` readable by their owner only, because profiles were off and a
   public account's review text could be read through the API. The profile page
   (`packages/core/usePublicProfile.js`), the server-rendered page
   (`functions/u/[username].js`) and the share image (`og-card`) read `history`
   as the visitor, so for anyone but the owner they get nothing: a watched count
   of 0, no recent titles, no average rating. Top 5, lists, Watching and the
   watchlist still load (their policies were not changed). Putting it back is a
   new migration (the exact SQL is in that file's "TO RESTORE" comment) plus
   flipping `scripts/staging-review-access-test.sql` and
   `scripts/staging-visibility-test.sql`. It reopens the same exposure the
   migration closed (review text readable through the API for a public profile
   or an accepted follower), so it is Savannah's decision, not a tidy-up.
2. **The Your people feed is filled once and then goes stale.** Your people
   reads `people_feed`. `people-feed-refresh` fills it for one person when a
   Premium account follows them. Only the paused daily job
   `premium-alerts-people` refreshes it afterwards. Without the job: someone
   followed between 4 Dec and 28 Dec has no feed rows until they are followed
   again, and nobody's feed picks up a newly announced title or a changed date.
   Un-pausing is the one line in the table above, in a migration. It also makes
   the job write `person_release` rows again (kept hidden, never pushed) and
   call TMDB for every followed person every day.
3. **Community guidelines.** `apps/website/community.html` and
   `apps/web/src/pages/CommunityPage.jsx` say reports go by email only and have
   no Blocking section. See the next section.
4. **App Review notes.** `docs/launch/app-review-notes.md` still tells Apple
   that every profile is private, which is true of the build Apple has and not
   of the next one.
5. **Top 5 stays hidden, and has no editor on Stage B.** The Top 5 podium was
   part of the old My Lists screens. Web's `TopFiveSection` (`ListSections.jsx`)
   and iPhone's `TopTenSection.tsx` are not drawn by any Stage B screen, so
   whatever replaces Top 5 needs a new editor before its switch goes on.

### Wording that changed while follows are hidden

On 2026-12-18 the community guidelines (`apps/website/community.html`) stopped describing follow
requests, because nobody can reach one. When `FOLLOWS_ENABLED` goes back on,
put these three sentences back in that file:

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

### Person alerts on the device (since 23 Dec 2026)

Following people and their alerts came back without the server job. What runs:

- When the app opens (web `App.jsx`, iPhone `components/people/PersonAlertsRunner.tsx`,
  both through `packages/core/usePersonAlerts.js`), a **Premium** account with
  follows checks them **at most once a day**, and at most 20 people a day
  (`PEOPLE_PER_RUN`). A longer list is spread over the next days, people not
  looked at for longest first. A Free account does nothing.
- One run is one small read of the account's own `person_alerts` rows and one
  `/person/{id}/combined_credits` request per person through the TMDB proxy
  Worker, the same request the person page makes. Nothing is written to the
  database and no edge function is called.
- What was seen and the alerts are kept on the device (localStorage on web,
  AsyncStorage on iPhone) under `plot:person-alerts:v1:<user id>`. A new device
  starts fresh; its first look at each person only remembers, never alerts.
- The rule (`packages/core/personAlerts.js`, tested in
  `packages/core/tests/unit/personAlerts.test.js`): the same credits as the old job
  (films billed in the top 12 or directed, series someone is a regular in,
  created or that are new; never playing yourself, talk, news or reality). A
  credit not seen before that is dated ahead or undated alerts as "Just
  announced". One released in the last 30 days alerts as out now, if it was
  not seen before or was last seen as announced. Older credits never alert.
  New seasons of an existing show are not caught (that needs a call per show).
- `useNotifications` merges the rows (type `person_work`) into the feed and the
  unread count on both apps; opening one opens the title and marks it read on
  the device. The old server rows (`person_release`) stay hidden: they say
  "today" about a day long gone.
- Following is still Premium: the `person_alerts` insert policy asks
  `is_premium()`. A Free viewer who taps Follow gets the upgrade sheet
  (reason `alerts`).
- The People group in Settings was hidden until 28 Dec 2026: its Manage row
  opens Your people (`FOLLOWS_ENABLED`, back on that day). Its shows list is
  season-ready alerts and stays hidden.
- Since 24 Dec 2026 directors count everywhere: a person's page lists the films
  they directed and the series they created (`dedupedScreenCredits` in
  `packages/core/talentCredits.js`), and the Director row on a film's page opens
  each director and has a compact Follow (`people` on `titleDetailRows`).
- **People you follow** (24 Dec 2026): a row in Settings, Preferences
  (`settingsStageBGroups`, `following`), opens a list of the actors and directors
  someone follows with photo, name and Unfollow (web `/settings/people`,
  `apps/web/src/pages/PeopleYouFollow.jsx`; iPhone
  `apps/mobile/app/(app)/people-you-follow.tsx`; shared list `followingList` in
  `packages/core/usePeopleFollows.js`). Both are gated by `PERSON_ALERTS_ENABLED`.
  A Free account that follows nobody sees "Premium" on the row and gets the
  upgrade sheet; a lapsed account that still follows people gets the list, with
  a note, so it can unfollow.

### Tests

- `packages/core/tests/unit/pivotCutFlags.test.js`: every switch still cut is off,
  the ones brought back are on (public profiles and follows since 28 Dec 2026), the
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
  `derivePremiumFirstWeek`, `parsePanelParam`, `parseSearchScope`). Since
  28 Dec 2026 the same tests pass "off" for public profiles and follows
  (`handleProfilePage`, `handleProfileSitemap`, `homeSectionAvailable`,
  `shareCaption`, `buildShareCards`, `deriveFinishingTouches`,
  `derivePremiumFirstWeek`, `parseSearchScope`).
