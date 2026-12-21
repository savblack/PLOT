/**
 * Product-level switches shared by web and mobile.
 *
 * FAVOURITES_ENABLED: Favourites (the heart) overlapped too much with the
 * watchlist, so the UI is hidden for now. The hook, tables, analytics and
 * public-profile queries are all kept: flip this to true to bring it back.
 */
export const FAVOURITES_ENABLED = false;

/**
 * ALERT_EMAIL_ENABLED: the Premium option to also get streaming alerts by email
 * (the "Also email me" row in Settings > Viewing, and its upgrade sheet). The
 * server side ships dormant (alert-email-delivery, alert-email-unsubscribe,
 * notification_deliveries): nothing is sent unless the ALERT_EMAIL_DELIVER
 * function secret is "true". This keeps the Settings row hidden until delivery
 * is switched on, so nobody is offered an email that will not arrive. Flip it to
 * true in the same change that sets the secret and un-pauses the
 * alert-email-delivery job (paused on 4 Dec 2026; the one-line migration is in
 * docs/ops/pivot-cut-flags.md).
 */
export const ALERT_EMAIL_ENABLED = false;

/**
 * GUIDE_ENABLED: the TV guide (live broadcast listings). Hidden everywhere for
 * now: the menu item on both apps, the /guide page (it sends you Home), the
 * "TV guide region" row in Settings > Viewing, and the mention in the credits.
 * The guide code, saved TV regions and the broadcast_preferences table are all
 * kept: flip this to true to bring it back. Three things cannot read this flag
 * and need a step by hand when you do:
 * - The listings refresh job (.github/workflows/broadcast-guide.yml) was
 *   switched off in GitHub on 2026-11-16, so the stored listings are stale.
 *   Turn it on first: `gh workflow enable broadcast-guide.yml`, then run it once.
 * - The TVmaze line in apps/website/about.html (and copy/about.js).
 * - The store description in docs/ops/app-store-listing.md.
 */
export const GUIDE_ENABLED = false;

/* ── Pivot cuts (Savannah, 2 Dec 2026) ──────────────────────────────────────
 * Plot keeps its core loop (save, track, discover) and hides the low-use
 * features below. Each switch is off by default and hides its feature on web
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
export const INSIGHTS_ENABLED = false;

/**
 * NEW_RELEASES_PAGE_ENABLED: the New Releases page (/new-releases, mobile
 * (app)/new-releases) and its menu item. Shelves on Home are not part of it.
 */
export const NEW_RELEASES_PAGE_ENABLED = false;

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
 */
export const PUBLIC_PROFILES_ENABLED = false;

/**
 * FOLLOWS_ENABLED: Your people (/your-people) and its Home shelf and
 * suggestions, follow requests, follow buttons for accounts, and the follow
 * rows in Notifications.
 */
export const FOLLOWS_ENABLED = false;

/**
 * TOP_FIVE_ENABLED: Top 5 movies and shows: the My Lists section (the `top10`
 * tab on mobile), "Add to Top 5" on a title, the search rows and the Top 5
 * share card.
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
export const CUSTOM_LOOKS_ENABLED = false;

/**
 * PERSON_ALERTS_ENABLED: following a person for alerts about their new work,
 * and season-ready alerts (the Premium alert buttons on a title, the People
 * and alerts group in Settings, and their rows in Notifications). The free
 * in-app episode and streaming alerts are not part of it. The two daily jobs
 * that write these alerts (premium-alerts-people, premium-alerts-seasons) are
 * paused and need un-pausing with this switch: docs/ops/pivot-cut-flags.md.
 */
export const PERSON_ALERTS_ENABLED = false;

/**
 * COMMUNITY_PAGE_ENABLED: the community guidelines page inside the app
 * (/community on web). Off, the Community Standards link in the sign-in and
 * sign-out agreement lines opens the marketing site's page instead
 * (theplot.tv/community), so the agreement still names the standards. The
 * iPhone Settings row always opens that website page and is not behind this
 * switch: App Store guideline 1.2 needs the standards reachable in the app.
 */
export const COMMUNITY_PAGE_ENABLED = false;

/**
 * SUPPORT_LINK_ENABLED: the Ko-fi "Support Plot" link in the account menu, the
 * drawer and Settings. Supporter badges on avatars are not part of it.
 */
export const SUPPORT_LINK_ENABLED = false;

/** Nav ids (navigation.js) whose page is behind a switch above that is off. */
export const HIDDEN_NAV_IDS = Object.freeze([
  ...(INSIGHTS_ENABLED ? [] : ['insights']),
  ...(NEW_RELEASES_PAGE_ENABLED ? [] : ['new-releases']),
]);

/**
 * Upgrade-sheet reasons (upgradeSheet.js) that belong to a hidden feature.
 * Nothing may open the Premium upgrade sheet for one of these.
 * @type {readonly string[]}
 */
export const HIDDEN_UPGRADE_REASONS = Object.freeze([
  ...(CUSTOM_LOOKS_ENABLED ? [] : ['themes', 'pins', 'artwork']),
  ...(PERSON_ALERTS_ENABLED ? [] : ['alerts', 'seasonAlerts']),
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
  ...(PERSON_ALERTS_ENABLED ? [] : ['person_release', 'season_ready']),
]);

/**
 * MEDIA_CATALOG_ENABLED: books, audiobooks, games, anime and manga (stage D and E of the
 * pivot plan). Off, no screen on either app reaches the new catalog tables or
 * their search. The shared shapes and provider mapping live in
 * @plot/core/mediaCatalog.js.
 *
 * IGDB agreed to commercial use in writing (Savannah, 13 Dec 2026). AniList is
 * free under $150 a month of revenue and needs no permission (16 Dec 2026). Hardcover
 * is not called anywhere yet: books come from Open Library, so its permission
 * is only needed before that source is added.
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
 * STAGE_B_ENABLED: the Stage B first session from the redesign (Figma, Plot
 * design system, "Stage B /" frames): movies and TV only. Off, both apps show
 * the onboarding and Home they have always shown. On, each screen that has
 * been built so far swaps to its Stage B version:
 * - Onboarding is one step, "Pick 5 to get going" (@plot/core/onboardingPick5.js),
 *   then Home. "Where do you watch?" is not asked during setup: Home's "Get set
 *   up" card asks it (built, web and iPhone).
 * - Home, the top navigation (Search is the round button at the right), For You,
 *   Library, Calendar, Search, the title page, Profile, Settings, Notifications,
 *   History, Insights and Imports all swap to their Stage B versions.
 * Turned on for web on 21 Dec 2026 (Savannah: "let's turn on stage b"), while
 * both sites sit behind the plot-maintenance Worker's back-soon page
 * (apps/web/workers/maintenance). Taking that page down is what shows Stage B to
 * the public. Do not take it down without Savannah's yes.
 */
export const STAGE_B_ENABLED = true;

/**
 * STAGE_B_IPHONE_ENABLED: the same Stage B, for the iPhone app only. On since
 * 18 Dec 2026 (Savannah: the iPhone app is not live yet, so it can run the
 * redesign while the web app, which has live users, stays on STAGE_B_ENABLED
 * off). Every Stage B check in apps/mobile reads it through
 * apps/mobile/lib/stageB.ts. Core never reads either switch for logic.
 */
export const STAGE_B_IPHONE_ENABLED = true;
