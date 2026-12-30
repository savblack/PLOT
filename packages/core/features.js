/**
 * Product-level switches shared by web and mobile.
 *
 * FAVOURITES_ENABLED: Favorites (the heart): the heart on a title, the
 * Favorites shelf in Library and on a profile, and the public Favorites page.
 * Hidden earlier in 2026 for overlapping with the watchlist and deleted on
 * 21 Dec 2026 (#2066). Back on since 28 Dec 2026 (Savannah), with public
 * profiles: it is what a profile opens with while Top 5 is rethought.
 */
export const FAVOURITES_ENABLED = true;

/* ── Pivot cuts (Savannah, 2 Dec 2026) ──────────────────────────────────────
 * Plot keeps its core loop (save, track, discover) and hides the low-use
 * features below. Each switch that is off hides its feature on web
 * and on iPhone: every way in is removed, and its page or screen sends you
 * Home, so an old link or bookmark never lands on a dead end. Nothing is
 * deleted: the code, the tables, the saved choices, data export and
 * delete-account are all kept, so flipping a switch to true brings that
 * feature back as it was. The database cannot read these switches: the
 * scheduled jobs for hidden features are paused by a migration, and each needs
 * a one-line migration to un-pause it when its switch is flipped. Those, and
 * the server work left running on purpose, are listed in
 * docs/ops/pivot-cut-flags.md.
 * The pricing and marketing copy still names some of these and is rewritten
 * separately (see the same doc).
 */

/**
 * INSIGHTS_ENABLED: the Insights page (/insights, mobile (app)/insights) and
 * its menu item on both apps.
 */
export const INSIGHTS_ENABLED = true;

/**
 * BROWSE_ENABLED: the Browse page (/browse, mobile (app)/browse), which lists
 * titles sharing a keyword. Off, the keyword chips on a title are plain labels.
 * Genre chips are not part of it: they open Home filtered to that genre.
 */
export const BROWSE_ENABLED = false;

/**
 * TALENT_PAGES_ENABLED: a person's page (/person/:id, the person panel, mobile
 * (app)/person/[id]) and people in search. Off, cast and crew names are plain
 * text. Following a person is PERSON_ALERTS_ENABLED.
 *
 * Back on since 13 Dec 2026 (Savannah): it was one of the 2 Dec cuts, but
 * searching for an actor or director is part of deciding what to watch.
 */
export const TALENT_PAGES_ENABLED = true;

/**
 * PUBLIC_PROFILES_ENABLED: public profiles (/u/:username and its history,
 * favorites and lists sections; mobile (app)/u/[username], profile and
 * profile-section), "View your profile", the profile link and share rows in
 * Settings, and accounts in search. A single list shared by link
 * (app.theplot.tv/list/<id>) is a separate page and keeps working. Name,
 * username, photo and email stay in Settings. So do the two privacy controls
 * (public or private profile, who sees the watchlist): a list shared as
 * "public" opens only while its owner's profile is public, so the way to make
 * one private must stay reachable. The server-rendered profile page
 * (functions/u/[username].js) and the profile sitemap read this switch too:
 * off, the page is the plain noindex app shell and the sitemap is empty.
 *
 * Back on since 28 Dec 2026 (Savannah), with FOLLOWS_ENABLED: the social
 * side of Plot returns. Reporting and blocking
 * (useReport.js, useBlocks.js) come back with the profile page.
 */
export const PUBLIC_PROFILES_ENABLED = true;

/**
 * FOLLOWS_ENABLED: Your people (/your-people) and its Home shelf and
 * suggestions, follow requests, follow buttons for accounts, and the follow
 * rows in Notifications.
 *
 * Back on since 28 Dec 2026 (Savannah). The daily job that keeps the Your
 * people feed current (premium-alerts-people) is restarted by migration
 * 20261228130100. See docs/ops/pivot-cut-flags.md.
 */
export const FOLLOWS_ENABLED = true;

/**
 * TOP_FIVE_ENABLED: Top 5 movies and shows: the My Lists section (the `top10`
 * tab on mobile), "Add to Top 5" on a title, the search rows and the Top 5
 * share card.
 *
 * Still off. It was switched back on with profiles and follows on 28 Dec 2026
 * and dropped again the same day (Savannah): the whole concept is being
 * rethought, and it has no editor on the Stage B screens.
 */
export const TOP_FIVE_ENABLED = false;

/**
 * CUSTOM_LOOKS_ENABLED: the Premium ways to restyle Plot: the themes gallery
 * and theme chips, alternate app icons, pinned shelves on Home and custom
 * artwork. Off, everyone sees Light or Dark (or System), no pinned shelves and
 * the standard artwork, and nobody can pick a new icon. A saved theme, pin or
 * artwork choice is left exactly as stored and returns with the switch. An
 * alternate icon already on someone's Home Screen stays there: iOS keeps no
 * second copy of that choice, so putting the standard icon back would discard
 * it (and show a system alert). The free Customize Home (shelf order and
 * hidden shelves) is not part of it.
 */
export const CUSTOM_LOOKS_ENABLED = true;

/**
 * PERSON_ALERTS_ENABLED: following an actor or director (the Follow button on
 * a person's page and panel, and on cast and crew in the iPhone title panel)
 * and the alerts about their new work in Notifications.
 *
 * Back on since 23 Dec 2026, worked out on the device: when the app opens, a
 * Premium account looks at the people it follows, at most once a day and a
 * capped number of people a day, through the TMDB proxy
 * (usePersonAlerts.js, rules in personAlerts.js). The daily server job
 * (premium-alerts-people) runs again for the Your people feed (20261228130100),
 * but its person_release rows stay hidden: alerts come from the device. Following is still
 * Premium (the database's insert policy asks is_premium()).
 */
export const PERSON_ALERTS_ENABLED = true;

/**
 * SEASON_READY_ALERTS_ENABLED: whole-season-ready alerts (the Premium alert
 * button on a show, its list in Settings, and season_ready rows in
 * Notifications). Split from PERSON_ALERTS_ENABLED on 23 Dec 2026. Its daily
 * job (premium-alerts-seasons) is paused and needs a migration to come back:
 * docs/ops/pivot-cut-flags.md.
 */
export const SEASON_READY_ALERTS_ENABLED = false;

/** Nav ids (navigation.js) whose page is behind a switch above that is off. */
export const HIDDEN_NAV_IDS = Object.freeze([
  ...(INSIGHTS_ENABLED ? [] : ['insights']),
]);

/**
 * Upgrade-sheet reasons (upgradeSheet.js) that belong to a hidden feature.
 * Nothing may open the Premium upgrade sheet for one of these.
 * @type {readonly string[]}
 */
export const HIDDEN_UPGRADE_REASONS = Object.freeze([
  ...(CUSTOM_LOOKS_ENABLED ? [] : ['themes', 'pins', 'artwork']),
  ...(PERSON_ALERTS_ENABLED ? [] : ['alerts']),
  ...(SEASON_READY_ALERTS_ENABLED ? [] : ['seasonAlerts']),
]);

/**
 * The reason to open the upgrade sheet with, or null when it belongs to a
 * hidden feature. Both apps pass every reason through this where the sheet is
 * drawn, so a missed call site still cannot show it.
 * @template {string | null | undefined} T
 * @param {T} reason
 * @returns {T | null}
 */
export function upgradeReasonAllowed(reason) {
  return reason && HIDDEN_UPGRADE_REASONS.includes(reason) ? null : reason;
}

/**
 * Notification types (notifications.type) that point at a hidden feature.
 * Rows of these types are not listed or counted while the switch is off, so
 * nobody taps one and lands nowhere. They stay in the database.
 * @type {readonly string[]}
 */
export const HIDDEN_NOTIFICATION_TYPES = Object.freeze([
  ...(FOLLOWS_ENABLED ? [] : ['follow_request', 'new_follower', 'follow_accepted']),
  // Person alerts are made on the device now (type person_work, never in the
  // table). The server job's person_release rows would repeat them (and its
  // older ones say "today" about a day long gone), so they stay hidden
  // whatever the switch says.
  'person_release',
  ...(SEASON_READY_ALERTS_ENABLED ? [] : ['season_ready']),
]);

/**
 * MEDIA_CATALOG_ENABLED: books, audiobooks, games, anime and manga (stage D and E of the
 * pivot plan). Off, no screen on either app reaches the new catalog tables or
 * their search. The shared shapes and provider mapping live in
 * @plot/core/mediaCatalog.js.
 *
 * IGDB agreed to commercial use in writing (Savannah, 13 Dec 2026). AniList is
 * free under $150 a month of revenue and needs no permission (16 Dec 2026). Hardcover
 * (audiobooks) is settled on its published API rules (Savannah, 30 Dec 2026): facts
 * about books and editions only, and its covers copied and served by Plot, never
 * linked. Audiobook search also needs the HARDCOVER_API_TOKEN function secret.
 *
 * On here means on for everyone on web the moment it reaches `main`. Before
 * that, the steps in docs/ops/free-plan-switch-on.md ("To switch on") had to
 * be done: the production function secrets, the iPhone build and the
 * rewritten plan copy. Switching it back off is this one line plus
 * `pnpm run import-engine` and the pinned assertion at the top of
 * tests/unit/catalogSwitchedOff.test.js.
 */
export const MEDIA_CATALOG_ENABLED = true;

/**
 * NEWS_ENABLED: the news shelf on Home (web and iPhone): headlines about
 * movies and TV from the publications in NEWS_SOURCES
 * (supabase/functions/_shared/newsFeed.js), each with Plot's own artwork for
 * the title it is about and a link to the publication's article.
 *
 * On since 2026-12-29 (Savannah), after the first production run was read and
 * the three stories it put on the wrong title were fixed by rule and removed.
 * Off: the news-refresh job still collects stories once a day, and no screen
 * reads them. This one line takes the shelf off both apps.
 */
export const NEWS_ENABLED = true;

/**
 * DESCRIBE_SEARCH_ENABLED: the iPhone's enhanced search, "Describe what you
 * want to watch" (the floating button on Home and For You, its typing sheet,
 * the answers screen and Home's tip about it). Off since 28 Dec 2026
 * (Savannah: hide it for now, work on it further and bring it back after
 * launch). Everything is still in the code: set this to true to show it again.
 * The button also needs a phone whose own language model is available.
 */
export const DESCRIBE_SEARCH_ENABLED = false;

/**
 * STAGE_B_IPHONE_ENABLED: the iPhone app's Stage B switch (the redesign from
 * Figma, Plot design system, "Stage B /" frames: movies and TV only). On since
 * 18 Dec 2026. The web app has no switch: Stage B replaced its old screens on
 * 21 Dec 2026, behind the plot-maintenance Worker's back-soon page
 * (apps/web/workers/maintenance). Taking that page down is what shows it to the
 * public; do not take it down without Savannah's yes. Every Stage B check in
 * apps/mobile reads this through apps/mobile/lib/stageB.ts. Core never reads it
 * for logic.
 */
export const STAGE_B_IPHONE_ENABLED = true;
