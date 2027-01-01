# Plot analytics

What the numbers mean, where they are defined, and what not to trust.

PostHog project **Plot** (`471234`, US cloud). One project serves the web app,
the marketing site, mobile, and four server-rendered surfaces.

`user_signed_up`, `onboarding_completed`, `premium_gate_hit`, and `premium_converted` carry `platform` (`web`, `ios`, or `android`; server events from older checkout sessions use `null`).

## What counts as an active user

Three tiers, defined in PostHog as Actions and cohorts rather than in code, so
the bar can move without a deploy.

What each tier contains and why is in [tiers.md](tiers.md), which also
records the 2026-09-27 redefinition and the values it replaced.

| Tier | Definition | Where |
|---|---|---|
| 1. Explorer | Any in-app action, browsing included | Action "Any in-app action (Tier 1)" |
| 2. Committed | A durable write to the user's own library. **This is activation.** | Action "Committed action (Tier 2)", cohort "Activated (committed action)" |
| 3. Retained | A **self-directed** committed action in 2+ distinct weeks of the last 8 | Cohort "Retained (returned and acted)" |

Tier 2 events (since 2026-09-27): `watchlist_saved` (filtered to
`already_saved != true`), `marked_watched`, `rating_set`, `review_written`,
`favourite_added`, `list_item_added`, `custom_list_created`,
`collection_saved_as_list`, `watching_started`, `season_watched`,
`series_completed`, `episode_watched`, `import_completed`. Follows and
integration connects moved to Tier 1: neither is a write to your own library.

Tier 1 adds `title_viewed`, `search_performed`, `discover_tab_changed`,
`watch_link_clicked`, `tonight_picks_drawn`, `tonight_pick_opened`,
`collection_viewed`, `user_followed`, the undo-side events
(`watchlist_removed`, `history_entry_removed`, `episode_unwatched`,
`season_unwatched`, `action_undone`), sharing (`title_shared`,
`list_shared`, `profile_shared`) and the integration connects. It
deliberately excludes `$pageview` and `$autocapture`, so bot traffic cannot
qualify.

### Why activation is not an event

There used to be an `activated` event, fired once per browser behind a
`plot_activated` localStorage key. "Has this person activated" is a question
about their whole history, and a single browser cannot answer it: the guard
re-fired for the same user on a new device, never fired for anyone who existed
before it shipped, and because sign-out never cleared it, a second user on a
shared browser could never activate. It ended up just mirroring
`onboarding_completed`.

The cohort is person-scoped and retroactive, so it is correct across devices and
correct for users who predate the instrumentation. Historical `activated` events
still exist with the old meaning and are **not** comparable to the cohort.

`EVENTS.ACTIVATED` stays in `packages/core/analyticsEvents.js`, marked retired.
Removing a key from the frozen object would turn any missed call site into a
silent `undefined` event name.

### The funnel that outlived it

**Signup to activation funnel** (insight `10457477`) is
`user_signed_up → onboarding_completed → Self-directed committed action`, seven-day
window, test accounts filtered. Step 3 was the `activated` event until 2026-09-06,
and nobody repointed it when the event was retired, because PostHog's setup wizard
created the insight rather than a person.

It therefore reported a false 8.33% for the week of 2026-08-17, and PostHog's
self-driving inbox escalated that as a real activation collapse. Six of that week's
twelve signups arrived after `activated` stopped firing on 2026-08-18 and could not
convert at any rate but zero; of the five who did fire it, four fired it before
`onboarding_completed`, so the ordering discarded them. One survivor out of twelve.
The ordering defect predates the retirement — the 22.22% the same funnel showed for
the week of 2026-08-10 was wrong too, when the true figure was eight of nine.

That week was in fact the best on record: twelve signups, twelve onboarding
completions, ten committed actions, no `auth_callback_failed`. The database agrees
independently — nine people wrote their first ever `list_items` row that week, also
the highest.

Step 3 must stay **self-directed**. A plain committed action sitting behind
`onboarding_completed` walks straight into the seed-pick trap below. And expect this
funnel to read in the twenties rather than the eighties: "acted at all" and "acted
unprompted" are different questions, and this one asks the second.

## Traps

Encoded here once so nobody rediscovers them.

- **Never sum Tier 2 as an event count.** An in-sequence episode tick fires
  `episode_watched` *and* `marked_watched`. Count distinct persons.
- **`watchlist_saved` is not always a save.** The `/save` deep link re-fires it
  with `already_saved: true` when the title was already there. The Tier 2 action
  filters those out; a raw event query does not.
- `recent_search_opened` records a reused search on either app without the words.
- `recent_searches_cleared` records the Clear button on Search's recent searches, on either app. No props.
- **`search_performed` is not comparable across platforms.** Web fires per
  debounced keystroke pause and carries `query_length`; mobile fires only for
  titles and omits it. Web's `mode` changed meaning on 2026-09-16: before, it
  was the tab (`titles` / `talent` / `friends`); since the search palette it
  is the scope (`all` for one unified search across titles, franchises,
  people and friends, or `friends` / `people` when the query was prefixed with
  `@` or `/`). `result_count` counts the merged list.
- **`trakt_connected` before 2026-08-18 is inflated.** It fired on the click,
  before Trakt's own authorize page, so abandoners counted. Now split into
  `trakt_connect_started` and `trakt_connected`.
- **`episode_watched` / `season_watched` before 2026-08-18 are inflated.**
  Progress is a single pointer, so un-ticking was the same write as ticking and
  reported the same event. Undo now fires `episode_unwatched` /
  `season_unwatched`.
- **`activated` is retired.** See above.
- **`premium_activated` is `premium_converted` before 2026-08-07.** Renamed in
  #452; the two are the same conversion. Union them for any history longer
  than that.
- **`supporter_gate_hit` is not a Plot event.** It fired once, on 2026-07-08,
  from `localhost:5177/preview-monetization`: uncommitted local work, before the
  host allowlist existed. The `$host` test filter already excludes it. It is
  deliberately not in the catalog; do not build on it.
- **`eng_analytics_test_census` is PostHog's, not ours.** A daily ping from
  distinct id `eng_analytics_census:savblack/PLOT` (lib
  `posthog-capture-v1-internal`), from PostHog's side of the GitHub
  connection. Excluded by a `test_account_filters` rule since 2026-09-27.
- **`feed_post_opened`, `digest_prompt_viewed` and `digest_prompt_dismissed`
  are retired** (2026-09-27). Nothing has fired them since the feed engagement
  layer (#532) and `DigestNudge` (#465) were deleted. Any insight built on them
  is empty, not broken. The keys stay, for the same reason as `activated`.
- **`import_completed` before 2026-09-27 is web-only and Plex-only for
  accounts.** Mobile fired no import events at all, and Trakt / Simkl account
  imports never fired `import_completed` on either app, so people who
  activated by importing on mobile were missing from the Tier 2 cohort. Both
  apps now report through `reportImport()` in `importPipeline.js`. A write
  that saved nothing because every row failed is `import_failed`
  (`reason: write_failed`), not a completion, so it cannot activate anyone.
  From 2026-09-27 until 2026-10-12 a Trakt account import fired
  `import_completed` twice: once inside `useTraktSync.importHistory` and
  again from the import screen. The screen is the only sender now. `count`
  is the number of history rows written, when the import result includes it.
- **An undone removal is `action_undone`, not a new save.** The undo toast
  (`packages/core/undo.js`, 2026-09-27) writes the removed row straight back
  and fires no success seam, so undoing "removed from Want to Watch" does not
  produce a second `watchlist_saved`. The original `watchlist_removed` (or
  `favourite_removed`, `history_entry_removed`, …) still stands; net them
  against `action_undone` by `action` if a removal count matters. Not Tier 2.
- **`user_followed` / `user_unfollowed` before 2026-09-27 are undercounted.**
  The Follow button on user lists (search results, followers, following) wrote
  `follows` directly and fired nothing; only the profile header's button was
  counted. Both now go through `followUser`, so expect a step up that is not
  real growth.
- **`watchlist_cleared` on mobile before 2026-09-27 is unreliable.** It fired
  whether or not the delete succeeded.
- **`engagement_prompt_shown` / `engagement_prompt_dismissed` are not Tier 2.**
  They measure the in-panel watch/rate prompts (PLO-473 / PLO-474): exposure
  and how people leave (`action`: `not_yet`, `skip`, `write_review`). Accepting
  Mark as watched or setting a star still fires `marked_watched` / `rating_set`
  from the canonical seams; do not treat prompt events as committed actions.
- **Onboarding seed picks fire *before* `onboarding_completed`.** The seed step
  calls `addToList()` in a loop and only then tracks completion
  (`OnboardingFlow.jsx`), so those `watchlist_saved` events precede the
  completion event. Any **ordered** funnel of
  `onboarding_completed → committed action` therefore cannot see them: it
  reported 4 people when 22 had in fact saved something. If the question is "did
  they act after onboarding", use the **Self-directed committed action** action,
  which excludes `source: 'onboarding'` outright. Do not fix it by reordering
  steps.

## Monetization events

Payment events are server-side only. They must never be emitted by the browser's
checkout return page, because a refresh would double-count a conversion.

| Event | Sender | Required properties |
|---|---|---|
| `premium_checkout_started` | Stripe billing function | `channel: 'stripe'`, `checkout_type: 'subscription'`, `plan`, `price_id`, `amount` in major currency units, `currency` |
| `premium_converted` | Stripe webhook | `channel: 'stripe'`, `checkout_type: 'subscription'`, `plan`, `price_id`, `amount` in major currency units, `currency` |

Currency values are normalised to uppercase ISO 4217 codes before capture, so
Stripe's `aud` is reported as `AUD`.

### Books, audiobooks and games

On with `MEDIA_CATALOG_ENABLED` (neither event fires while that switch is off). Both
are fired from `packages/core/mediaLibrary.js` after the write succeeds, so web
and iPhone count the same action once.

| Event | Fires when | Properties |
|---|---|---|
| `media_item_saved` | A book, audiobook or game is saved to the library for the first time | `kind`, `status`, `source` (`search`, `item_page`, `for_you`, `home_for_you`); `via: note` when writing a private note on an item that was not saved put it in the library as planned |
| `media_item_updated` | Something already in the library is changed or taken out: one event per change | `change`: `status`, `progress`, `rating`, `note` or `removed`; `source`; a status change also carries `kind` and `status` |

| `also_as_opened` | A person presses an "Also as" link on a title's page (the same story as a book, audiobook, game, anime, manga, movie or show). Fired by `reportAlsoAsOpen` as the link opens | `from_kind`, `to_kind`: each `movie`, `tv`, `book`, `audiobook`, `game`, `anime` or `manga`. Nothing about which title |

A write that fails sends `action_failed` with `action: media_item_save`,
`media_item_update` or `media_item_remove` and no success event. Neither event
is in the Tier 2 action yet, so neither counts as activation.

### Picking the free type

When the 14-day trial ends, a person who does not subscribe picks the one type
they keep tracking for free: Screen, Books, Games or Anime (`packages/core/freeType.js`).

| Event | Fires when | Properties |
|---|---|---|
| `free_type_chosen` | The choice was saved, or changed from Settings (allowed once every 30 days). Confirming the same type again, or a change refused as too soon, fires nothing | `type`: `screen`, `books` or `games`. `changed`: `false` for the first choice, `true` when it replaced an earlier one |

A save that fails sends `action_failed` with `action: free_type_choose` and
`source: trial_end` (the question both apps ask when the 14 days are over,
`FreePlanChoice`) or `source: settings` (the Free plan row's Change), both
through `useFreePlan`. Count first choices with `changed = false`. Nobody is asked until a start
is written to `free_type_rule` (migration `20261213100000`), so it stays at zero
until then. It is not an activation event.

A movie or TV save refused because those are read-only on the person's plan
still sends the ordinary `action_failed` for that action (`error_kind:
permission`, `error_code: 42501`). It adds no event of its own:
`reportActionFailure` also shows the shared notice saying why.

### The 7-day trial prompt

A signed-in Free member who can still have the trial is offered it once per
account per device, right after onboarding completes or a Trakt import saves
at least one title (`packages/core/premiumTrialPrompt.js`; web shows it from
the app shell, the phone from Home once any import sheet has closed). It opens
the existing upgrade sheet, so the button goes to the existing Checkout with
the trial. Offering the trial is not a paywall, so it never fires
`premium_gate_hit`. The phone only offers it where the browser checkout is
allowed (US storefront).

| Event | When | Properties |
|---|---|---|
| `premium_prompt_shown` | The prompt opened after value | `trigger: 'onboarding' \| 'trakt_import' \| 'fifth_title' \| 'second_session'`, `felt_value: true`, `title_count`, `session_count` |
| `premium_prompt_clicked` | Start free trial (or Upgrade), or See everything in Premium | `trigger`, `target: 'checkout' \| 'plans'`, `plan` for checkout |
| `premium_prompt_dismissed` | Closed without a click: Not now, Escape, the scrim, Android back | `trigger` |

Read `premium_prompt_clicked` (target `checkout`) next to
`premium_checkout_started` to see whether the prompt leads to checkouts.

Premium trial prompts now wait until a Free account has 5 unique library titles
or starts its second server-recorded session. `premium_prompt_suppressed` records
`reason` (`first_session` or `titles_lt_5`), `title_count`, `session_count`, and
`trigger`. The seen flag remains unset until a prompt appears. The existing
`premium_prompt_shown` also records `felt_value: true`, both counts, and the
trigger (`onboarding`, `trakt_import`, `fifth_title`, or `second_session`).
The Settings Premium link and deliberate feature gates remain available.

The Home quick-add was removed on 17 Nov 2026. Its `quick_add_shown`,
`quick_add_focused`, and `quick_add_title_added` events are no longer emitted.
The empty-library activation nudge is back on Home.

### The empty-library nudge

An account with no titles in its watchlist, watching or history sees "Add
your first show or movie" (any number counts; there is no target) with an
import button for each source confirmed end to end in production
(`ACTIVATION_NUDGE_SOURCE_IDS` in `packages/core/activationNudge.js`, Trakt and
Simkl as of 12 Nov 2026). It sits in Home's checklist slot on web and mobile,
replaces History's empty state on web, and is gone at the first title. On web,
an import showing takes precedence over the nudge. `activation_nudge_*`
events fire on both surfaces.

| Event | When | Properties |
|---|---|---|
| `activation_nudge_shown` | The nudge drew (once per mount) | `surface: 'home' \| 'history' \| 'my_lists'` |
| `activation_nudge_add_clicked` | Find a title (opens Search) | `surface` |
| `activation_nudge_import_clicked` | An import source button | `surface`, `source` (import platform id, e.g. `trakt`) |

### The Go Premium link

Signed-in Free members see a pink "Go Premium" chip in the side nav, just
above the profile (desktop rail, the phone nav drawer, the app drawer), and
"Go Premium · 7 days free" ("Go Premium" if they have subscribed before) in
the Settings account card (`packages/core/goPremiumLink.js`). The chip never
shows the trial text. It opens the existing Premium page (web
`/pricing`, the app's Settings › Premium), where the existing Checkout lives.
The app shows it only where it may link out to Checkout (US storefront).

| Event | When | Properties |
|---|---|---|
| `premium_link_clicked` | The link was tapped | `placement: 'side_nav' \| 'settings' \| 'account_menu'`, `trial` (boolean: the person is eligible for 7 days free; the side-nav chip never shows that text). `account_menu` is the row in Stage B's avatar menu on web, which shows the trial line to someone eligible |
| `premium_link_clicked` | A "See Premium" button on the theplot.tv homepage was clicked (it opens `/pricing`) | `placement: 'home-premium-see' \| 'indie-see-premium'`, `source: 'marketing'`; no `trial` (the marketing site does not know). Fired by `apps/website/js/config.js` for any link marked `data-premium-link` |

Until 2026-11-19 the homepage's closing button was "Support Plot with Premium", a link to Premium signup counted as `signup_cta_clicked` with `placement: 'indie-premium'`. That button is gone: the block now leads with Start tracking (`signup_cta_clicked`, `placement: 'indie-signup'`) and a See Premium link (`premium_link_clicked`, `placement: 'indie-see-premium'`). A chart of `indie-premium` stops at that date.

All monetization dashboards keep PostHog's internal and test-account filter on.

## Bots

Historically, roughly 9 in 10 "people" on theplot.tv were scrapers: they fired
one `$pageview` plus `$web_vitals`, never `$pageleave`, and never returned. They
present as ordinary desktop Chrome, Firefox and Edge, so user-agent blocklists do not touch
them, and posthog-js's built-in filter already misses them.

They are excluded behaviourally instead. The **Real visitors** cohort is anyone
who fired `$pageleave` or any in-app action. Every acquisition tile is scoped to
it. Never build an acquisition insight on a raw `$pageview` count.

Scoping a tile to a cohort only works where you control the query, and PostHog's
own **Web analytics** product is not one of those places — it has no cohort
scope. So the same population is *also* defined as the **Bots (landed, never
engaged)** cohort (553124) and added to `test_account_filters` as a `not_in`
rule, which Web analytics does respect. Same people, two mechanisms, because the
two surfaces filter differently.

Web Vitals use a separate safeguard. Project-level automatic capture remains
off, so marketing-page and drive-by bot sessions do not emit `$web_vitals` at
all. The web app starts a manual observer only on `app.theplot.tv`, and only
after a trusted visible pointer, touch, wheel, or keyboard interaction. Synthetic
events, preview hosts, and the marketing site are ignored.

Each `$web_vitals` reading is filed under the page the browser **loaded**
(`$current_url` and `$pathname` are both set to it), because every metric
describes that one document load and in-app navigations are not measured.
Before 2026-11-12 readings carried the URL at send time instead, and LCP is
only sent on the next click, which is often a navigating one. Per-page numbers
from before then are misfiled: in the week of issue #1596 every slow
"/onboarding" reading was a /signup load, and "/my-lists", "/settings" and
"/import" readings were sent 20 to 95 minutes after the page loaded. Do not
compare per-page LCP across that date.

Bots are the exact complement of Real visitors, widened so it can never swallow
a person: a `$pageview` and then no Tier 1 action (it negates **action 333111**,
not a list of event names, so it tracks the catalog on its own), no `$pageleave`,
and none of `signup_cta_clicked` / `login_click` / `save_cta_clicked` /
`signup_form_viewed` / `signup_form_started` / `signup_submit_clicked` /
`user_signed_up` / `user_logged_in` / `premium_link_clicked` /
`search_result_opened` (the last two are the marketing site's See Premium links
and homepage search picks, added to the cohort on 2026-11-19) /
`signup_link_clicked` (the affiliate pills on the public title pages, added on
2026-12-13) / `try_list_title_added` / `try_list_title_removed` (the homepage's
try before sign-up list, added on 2026-12-13).

Those first three matter more than they look. They fire from the marketing and
server-rendered surfaces on `theplot.tv` — the very host the crawlers hit — so
without them a real click-through to the app would be filed as a bot. The first
draft of this cohort had exactly that defect and caught two real people, both of
whom had reached the signup form and gone no further. They are the population
the signup-friction funnel exists to study, and filtering them out globally
would have quietly emptied the tile that studies them.

If you add an event that signals human intent from a surface Tier 1 does not
cover, negate it here too.

**`signup_form_viewed` is a human signal only when it carries `trigger`.**
From 7 to 12 November 2026 a crawler opened `/save` links from title pages and
was redirected to `/signup`, where the form fired `signup_form_viewed` on mount:
about 2,250 views from 2,120 "people" in six days against roughly 45 real
viewers, all desktop Chrome 148 to 151 with no referrer, and none of them ever
clicked, typed or fired `$pageleave`. Because the event was on the list above,
every one of those crawlers escaped this cohort. Two changes fixed it:

- The web form now fires the event once per visit, and only after the first
  trusted, visible pointer, touch, wheel or key event
  (`apps/web/src/utils/signupFormView.js`). It carries `trigger`, the event
  type that counted (`pointermove`, `pointerdown`, `touchstart`, `wheel` or
  `keydown`). Mobile still fires on display; it has no crawler traffic.
- In this cohort, the `signup_form_viewed` negation now requires `trigger` to
  be set, so the older mount-time views stop counting as intent. Real people
  who reached the form are still protected by `$pageleave`,
  `signup_form_started` and the rest of the list.

`isAutomatedBrowser` (the `before_send` check for `navigator.webdriver`,
headless user agents and empty `navigator.languages`) now covers `/signup` as
well as `/save`, because `/save` redirects there.

## Dev and preview traffic

Analytics runs only on `theplot.tv`, `www.theplot.tv` and `app.theplot.tv`. This
covers **both** PostHog and Google Analytics / GTM (`G-PYLHY9JMK1`,
`GTM-PC72PHBN`), which had the same defect and were fixed separately.

The allowlist lives in `apps/web/src/utils/analyticsHost.js` (the web app) and
once more in `apps/website/js/analytics-gate.js`, the gate every other browser
surface goes through: the static pages, What's On, the title pages, and the
public list page (which loads a byte-identical copy from
`apps/web/public/boot/`). Keep the two lists in agreement. Mobile has no
hostname and gates on `__DEV__`.

## Consent and the opt-out

Four separate reasons analytics stays off. Do not collapse them into one
boolean.

1. **The visitor said no.** Cookie `plot_dnt=1`, one year, scoped to
   `.theplot.tv` so theplot.tv and app.theplot.tv share it. Set by "Decline"
   on the consent card, by "Turn analytics off" on the privacy page, by the
   "Analytics preferences" switch in the web app's Settings › Privacy (since
   1 Jan 2027), or by visiting any page once with `?dnt=1`. The web app reads
   the cookie again whenever a tab is looked at, so a no given in another tab
   or on theplot.tv stops an app tab that was already open: the running
   PostHog client is opted out and its session recording stopped
   (`_setAnalyticsBlocked` in `apps/web/src/lib/analytics.js`).
2. **The visitor has not been asked yet and must be.** A device whose time zone
   is in the EU, the EEA, the UK or Switzerland gets no PostHog, no Google
   Analytics, no Tag Manager, no session recording and no heatmaps until the
   visitor presses Accept, which sets `plot_dnt=0`. Everyone else is on unless
   they say no.
3. **Not a production host.** See above.
4. **The browser sends Global Privacy Control** (`navigator.globalPrivacyControl`)
   and the visitor has given no answer of their own. That is a no in every
   region, with no question shown and no cookie written. An explicit yes from
   the privacy page still wins. Added 2026-12-22.

The region is read from the device's time zone
(`Intl.DateTimeFormat().resolvedOptions().timeZone`), not from the IP address.
The static pages run no server code, and new Function invocations are not
available (the Workers allowance ran out on 2026-11-11). The rule errs toward
asking: every `Europe/` zone counts, which also takes in Turkey, Ukraine,
Serbia and other countries outside the four regions, and so does a zone that
says nothing about a place (`UTC`, or one that cannot be read). The cost is
that visitors on UTC, which includes most crawlers and privacy browsers, are
not counted until they answer. Someone in Europe whose device is set to a
non-European zone is not asked.

Where the rules live:

- `packages/core/analyticsConsent.js`: the zone list and the decision. Used by
  the web app (`apps/web/src/lib/analyticsChoice.js`, `main.jsx`) and the iPhone
  app.
- `apps/website/js/analytics-gate.js`: the same rules as a plain script. It
  publishes `window.PLOT_DNT` (the visitor's own no), `window.PLOT_CONSENT_PENDING`
  and `window.PLOT_ANALYTICS_OFF` (any of the three reasons), and
  `window.plotAnalytics(fn)`, which runs `fn` now if analytics is allowed, on
  Accept if the visitor is being asked, and never otherwise. Every analytics
  start-up on those surfaces goes through `plotAnalytics`.
- `apps/web/tests/unit/analyticsGateParity.test.js` runs the shipped gate over
  every time zone the runtime knows and holds it to core, checks the `/boot/`
  copies are identical, and checks the website's wording against
  `packages/core/copy/analyticsConsent.js`.

The question is a small card (`apps/website/js/analytics-consent.js` and
`.css`; `apps/web/src/components/AnalyticsConsent.jsx` in the app). The gate
loads the website card only for visitors who have to be asked. `?consent=card`
on any website page shows the card wherever you are, for looking at it from
outside Europe; it does not change whether analytics runs. (A slim full-width
bar was built as an alternative and dropped on 2026-12-13.)

On phones the card must not sit on a link or button. While it is open the
website adds a spacer of the card's height after the page's last element, and
the app sets `--analytics-consent-space` on `<html>`, which the sign-in screens
and the signed-in shell read (`AnalyticsConsent.css`) to end above the card.

Visitors change their answer from the privacy page: section 7 has an "Analytics
preferences" box (`apps/website/js/analytics-choice.js`) that says whether
analytics is on or off in this browser and offers the other answer. The
footer's "Analytics preferences" link goes there, and so does the in-app
privacy page.

What a no does beyond not loading anything: it removes the PostHog and Google
Analytics identifiers already in the browser (`ph_*`, `_ga*` cookies and
PostHog's localStorage keys). In the web app, analytics calls made while the
answer is no or still open are dropped, not queued, so nothing done before
Accept is sent after it.

**No event is sent for either answer**, on any surface. Someone who has just
said no is not counted for saying so, and a yes is already counted by the
pageview that follows it. This is a deliberate exception to "a new button gets
one PostHog event": the decline could never be counted, so an `Accept` count
would have no denominator. Do not add one.

One request still reaches `a.theplot.tv` from the web app before an answer,
and it is not analytics: the kill-switch read (`packages/core/killSwitches.js`),
which sends one fixed id and nothing about the visitor. There is no `<noscript>` Tag
Manager frame any more: with JavaScript off nobody can be asked, so nothing
loads.

The iPhone app has no question and no opt-out yet, and the privacy page says so.
Until it has one, `analyticsAllowed()` in `apps/mobile/lib/analytics.ts` sends
nothing from a device whose time zone is in a consent region (2026-12-22).
Everyone else on iPhone is counted. When the first-open sheet ships, pass the
saved answer to `analyticsDecision` there.

Session recording is switched off in code on the marketing site, the title
pages and What's On (`disable_session_recording: true`), because the privacy
policy says recordings happen only in the web app.

When adding a script tag for any analytics vendor, inject it from JavaScript
inside the guard. A bare `<script src>` loads regardless of an enclosing `if` —
that was the actual bug in the two server-rendered surfaces.

To report from a dev server on purpose, set `VITE_PUBLIC_POSTHOG_FORCE=1` (or
`EXPO_PUBLIC_POSTHOG_FORCE=1`). Never set either in CI or the Cloudflare build
env: Vite inlines it at build time, so setting it on Pages would turn the gate
off for a whole deployment.

Events captured before 2026-08-18 still contain dev and preview traffic. The
project's internal-and-test filter excludes them by `$host`, and that toggle is
default-checked, so insights clean up retroactively.

## Attribution

First touch is captured in `apps/web/src/utils/attribution.js` (localStorage
`plot_attribution`) and written as `$set_once` person properties. A
cross-subdomain cookie on `.theplot.tv` makes theplot.tv and app.theplot.tv one
person, and `identify()` on signup merges the anonymous pre-signup history onto
the account. That chain works: signups carry 20 to 176 pre-signup events.

Super properties are registered under `first_*` names. Registering raw `utm_*`
for the life of the person would stamp their first-touch source onto every
event they ever fire, overwriting the campaign the event actually happened under.

The params on the URL that opened this visit are a separate question. They are
read at boot, before a sign-in redirect can replace the address, and registered
with `register_for_session` under the raw `utm_*` names. That session ends when
they close the tab. A later visit with a different link registers its own.

Every surface forwards the visitor's real `utm_*`, click ids, `ref`, `src` and
referrer host onto app links, with existing params winning so each page keeps
its own `src` identity. Page identity belongs in `src`, never in `utm_source`.

What’s On article save links also put the exact article slug in `utm_content`.
It is retained in first-touch attribution and registered separately as the
session property `current_article_slug`, so a signup can be analysed by both
the person's original acquisition source and the article they acted on now.

The marketing URL builders accept `{ source, campaign, content }` and emit
`utm_source=x|threads|instagram`, `utm_medium=social`, `utm_campaign` from
`marketing_posts.post_type`, and `utm_content` from `marketing_posts.id`.
The current planner stores `upcoming` and `trailer` for the weekly slate and
trailer drop, so those are the campaign values until the post types change.
Their older string argument still emits `utm_medium=organic_social` for callers
outside this repo. Today, only Threads trending posts include a link, to
`/whats-on/chart`. X copy must not contain a URL, and Instagram posts have no
per-post link, so clicks from those posts cannot yet be measured by post ID.
Savannah needs to decide whether to add links on those platforms.

The vanity links (`/ig`, `/x`, `/th`) cover profile links. Mobile still has no
acquisition attribution of its own.

## Error tracking

Six surfaces report unhandled errors. What each one uses, and what it cannot
see:

| Surface | Automatic capture | Manual |
|---|---|---|
| Web app | posthog-js `capture_exceptions` (off under `import.meta.env.DEV`) | `ErrorBoundary`, `RouteErrorBoundary` |
| Marketing site | snippet `capture_exceptions` | — |
| title-page / marketing-feed / list pages | snippet `capture_exceptions` | — |
| Mobile | `installGlobalErrorHandlers()` in `lib/analytics.ts` | `components/ErrorBoundary.tsx` |

Until 2026-09-11 only the web app reported anything. The other four browser
surfaces run the PostHog snippet and had `capture_pageview` and `autocapture`
but not `capture_exceptions`, so a landing page that broke for real visitors
produced no signal at all — and that page is the top of the funnel. Mobile had
only the React error boundary, which sees render-time throws and nothing from
an event handler, a `.then()`, a timer or native code.

Mobile is hand-wired because posthog-react-native has no `capture_exceptions`
equivalent — it ships `captureException` and an `ErrorBoundary` and nothing
else. `installGlobalErrorHandlers()` chains `ErrorUtils.setGlobalHandler` (it
calls the previous handler, so the red box and the native crash reporter still
run) and installs `HermesInternal.enablePromiseRejectionTracker`. RN only
enables that tracker itself under `__DEV__`, and mobile analytics only run when
`__DEV__` is false, so the two never contend. A fatal flushes the queue before
the process goes away. Delete both if the SDK ever grows the option.

### "Script error." and why it is dropped

When a third-party script throws and it was **not** loaded with CORS, the
same-origin policy strips everything before `window.onerror` sees it: no
message, no filename, no stack — just the string `Script error.`. posthog-js
captures that faithfully, and the result is an Error Tracking issue that can
only be closed, never diagnosed. Two arrived from Turnstile on 2026-08-31 and
cost a triage report to establish that there was nothing to establish.

The fix is at the source: every third-party script is now injected with
`crossOrigin = 'anonymous'`, so errors arrive with a message and a stack.
Turnstile got it in #624; the Google tags (`gtag/js` and `gtm.js`) on the
marketing site and the two rendered surfaces got it at the same time as the
capture rollout above. Both hosts support it — `challenges.cloudflare.com`
sends `access-control-allow-origin: *` on the 302 and its target, and
`googletagmanager.com` reflects the `Origin` header and sends `Vary: Origin`.
**Any new third-party `<script>` must set it too.**

The backstop is a `before_send` hook that drops an exception carrying no
actionable detail. It is deliberately narrow: an entry qualifies only when it
is **both** synthetic (the browser fabricated the `Error`, rather than the page
throwing one) **and** has no stack frames. A synthetic exception with frames is
real signal, and so may be a stackless one the page threw itself.

The predicate exists in five places, because the four snippet surfaces cannot
import: `apps/web/src/utils/opaqueException.js` is the real one, and each
snippet carries a hand-written `dropOpaqueException`.
`apps/web/tests/unit/opaqueExceptionParity.test.js` extracts all four copies,
runs them, and holds them to the same answers as the app's — three of them are
single-line, where a stray paren would otherwise ship a page whose analytics
throws on load.

## Tonight picker

Describe search: type what you feel like in the iPhone Home describe bar and
get matches. **iPhone only since 22 Dec 2026.** The web app had it for a few
hours that day (#2070) and no longer does, so the web app fires none of the
events in this section; anything with `platform: web` dates from 22 Dec 2026.
The Decide page it grew out of was removed
on 22 Dec 2026; the event names are kept so the series does not break. Fired
from core (`describeSearch.js`, `useTonightPicker`) through the
`onTonightPicker` seam, which only the iPhone app wires:

| Event | When | Props |
|---|---|---|
| `tonight_picks_drawn` | A draw finished (first spin or Regenerate) | `mode` (`five` / `surprise`), `media_type`, `result_count` (0 = empty), `reroll`, `only_watchlist`, `only_services`, `genre_count`, `subject_count` (typed subjects such as "about zoos"; the count, never the words), `has_like` (the request named a title to find more like; never the title), `min_score` (6 / 7 / 8 or null), `max_minutes` (movie length or episode length, or null), `era` (`any`, `recent`, a decade, `classic`) |
| `tonight_request_described` | Describe search (iPhone only): a sentence was understood, counted on the account (`record_search_request`) and is being drawn. Fired once, from `packages/core/describeSearch.js`, after the count has answered. One that could not be read is `action_failed` with `action: tonight_describe`, `error_kind: no_data`. A failed save of the count is `action_failed` with `action: search_request_record` (the search still runs). A request refused because the day's free allowance is used sends nothing | `fields` (which parts the sentence set: `type`, `moods`, `length`, `era`, `score`, `language`, `format`, `where`, `kids`, `subject`, `like`), `field_count`, `used_model` (the mood came from the phone's own language model, not the rules; `false` when the rules read it alone, which includes every phone without Apple Intelligence), `media_type`, `platform` (`ios`; `web` only on events from 22 Dec 2026), `searches_left` (today's free allowance after this one; null when not limited). Never the sentence: what was typed is kept only in the database (`search_requests`, 90 days) |
| `tonight_pick_opened` | A result card was opened | `tmdb_id`, `media_type`, `mode`, `position` (1-based) |
| `tonight_search_saved` / `tonight_saved_search_opened` | Saved searches | `mode`, `result_count` |

A failed draw is `load_failed` with `resource: tonight_picks`. "Accepted a
pick" is `tonight_pick_opened`, or `watchlist_saved` with `source: tonight`
(older events only: the save buttons on web's result cards went with the Decide page). Genres are reported as a count, not
ids. Free accounts get 5 Describe searches a day on iPhone, counted
on the account. `rerun` is no longer sent: it marked a search picked from the web app's list of past searches. `premium_gate_hit` with `feature: tonight_picker` stopped on
22 Dec 2026 with the Decide page; older events only.

### Matches in Search (`search_match_opened`)

Since 22 Dec 2026 the web Search page also draws up to five titles that fit
when what was typed reads as a request (`packages/core/searchMatches.js`), and
since 1 Jan 2027 the iPhone Search screen does too. On an iPhone with Apple
Intelligence the phone's own model also reads the sentence; it runs on the
phone, so nothing extra is sent or counted. It
is part of ordinary search and is not Describe search: nothing is counted on
the account, and none of the `tonight_*` events fire for it. The search itself
is still `search_performed`, once, as for any text.

| Event | When | Props |
|---|---|---|
| `search_match_opened` | A title was opened from the "Matches" block on the Search page, web or iPhone. Fired from core (`useSearchMatches().open`) through the `onSearchMatchOpened` seam | `tmdb_id`, `media_type`, `position` (1-based), `result_count` (how many matches were showing), `used_model` (true when the iPhone's own model answered with a mood for that search; always false on web). Never the words typed |

There is no event for the block being shown. A draw that fails is
`load_failed` with `resource: tonight_picks`, as for any picker draw, and the
block is simply not drawn.

## Title and collection links

An open title or collection has an address: `?panel=movie-123` on the page
behind it (`packages/core/panelLink.js`, `apps/web/src/hooks/usePanelRoute.js`).
`title_viewed` and `collection_viewed` fire as before when a surface opens one,
with that surface's `source`. Arriving on such an address (a shared or
bookmarked link, a reload) fires the same event once with `source: link`.
Going Back or Forward to a panel fires nothing: it is not a new view.

## Premium gates and the upgrade sheet

Every in-app Premium gate on web opens the same upgrade sheet (`UpgradeSheet.jsx`,
content from `packages/core/upgradeSheet.js`). A Free viewer who hits a gate
fires `premium_gate_hit` once, with the feature they were trying to use. The
sheet fires it for the reasons below; `custom_lists`, `smart_lists`,
`collaborative_lists` and `watch_together` fire at their own action site, so
the sheet stays silent for those and nothing is counted twice.

| `feature` | Gate |
|---|---|
| `themes` | A Premium theme, or the themes gallery |
| `pins` | Pinning a Home shelf |
| `people_alerts` | Following an actor or director |
| `simkl_auto_sync` | Upgrade beside Simkl's automatic sync in Settings (web sheet). Since 26 Dec 2026 |
| `season_alerts` | The whole-season-ready alert on a show |
| `custom_artwork` | Customize artwork on a title |
| `history_drilldown` | Retired 18 Dec 2026, when viewing stats became free. Older events only: a stat tile or the genre link on History |
| `taste_overlap` | The taste overlap page |
| `calendar_feed` | Subscribe to calendar (title panel or Settings) |
| `all_media` | The Premium lock on a For You or Home pick the free plan does not keep (a book for someone who kept Movies and TV, say). Since 23 Dec 2026 |
| `auto_import` | Automatic imports for a connected source |
| `tonight_picker` | Retired 22 Dec 2026 with the Decide page. Older events only: Just Decide after the day's free pick |

Read it next to `premium_checkout_started` to see which gate drives upgrades.
On web the sheet starts checkout on the yearly plan unless the viewer switches
to monthly. Mobile's sheet still starts monthly with no choice.

## Episode search

The title panel's episode search (issue 1445) finds an episode by its title across
every season. Fired from `useEpisodeSearch` in core through the
`onEpisodeSearch` seam, so both apps report identically:

| Event | When | Props |
|---|---|---|
| `episode_search_result_opened` | A matching episode was opened (the guide jumps to it) | `tmdb_id`, `season`, `episode`, `position` (1-based), `result_count`, `query_length`, `total_seasons` |

Typing alone fires nothing; only an opened result counts, so this measures
searches that found what the person wanted. The query text is never sent, only
its length. Seasons that would not load are one `load_failed` per search with
`resource: episode_search`. Logging the episode afterwards is the usual
`episode_watched`, so the path from search to log is these two in order.

## Homepage search hand-off

The theplot.tv hero is a search bar with Start tracking inside it. Submitting
sends the visitor to `/signup?q=<title>&src=hero_search`. Web only: the
marketing site never hands off to mobile.

| Event | Where | When | Props |
|---|---|---|---|
| `signup_cta_clicked` | marketing site | The search bar was submitted, typed or not | `placement: hero_search`, `source: marketing`, `has_query` |
| `search_result_opened` | marketing site | A live result under the search bar was picked. Since 2026-11-19 it opens the title's public page (`/movie/<slug>-<id>` or `/tv/<slug>-<id>`), whose Save button is the `/save` hand-off; before that date the pick went straight to `/save?…&src=hero_search` and was counted as `save_cta_clicked` with `placement: hero_search_result` | `placement: hero_search`, `source: marketing` |
| `signup_search_resumed` | web app | A signed-in visit acted on that typed title, at most once | `query_length`, `opened` (`title` when the search had one clear match and that title opened, else `search`) |

Before 2026-11-19 a picked result was a save intent with `src=hero_search`; it now opens the public title page, and saving from there carries `src=title_page`. The app side of `src=hero_search` (open the title after signup, save nothing on its own) still applies to links that carry it.

### Affiliate links on the public title pages

Under Where to watch on `/movie/<slug>-<id>` and `/tv/<slug>-<id>` the services
are plain labels. Since 2026-12-13 the one exception is a service the app has
an approved affiliate program for in the visitor's region
(`packages/core/signupLinks.js`): that pill is a link to the sign-up page.

| Event | Fires from | When | Properties |
|---|---|---|---|
| `signup_link_clicked` | `apps/website/title-page.js` | Continue was pressed in the "Leaving Plot for <service>" pop-up an affiliate pill opens (from 24 Dec 2026; before that, the pill click itself). Where the pop-up cannot open, the pill is a plain link and its click counts. It opens in a new tab, so there is no failure to report | the app's `signupLinkClickProps` (`service`, `provider_id`, `tmdb_id`, `media_type`, `region`) plus `source: 'title_page'` |

It is the app's own event, so one chart counts sign-up clicks from the app and
the site. App events carry no `source`. The event is not in the Tier 1 action,
so anonymous site visitors do not count as engaged people.

It was added to the Bots cohort's negations on 2026-12-13 (see "Bots" above).
The link opens a new tab, so the visitor may never send `$pageleave`, and a
real person whose only action was this click would otherwise be filed as a bot.

The query text is never sent from either side, only whether one was typed and
its length. The title waits in the browser for 24 hours, so a signup confirmed
on another device or a day later does not resume it.

## Try before sign-up (homepage)

The theplot.tv hero: the visitor adds up to five titles on the homepage and
makes an account only to keep them. Web only; the flow starts on the website.

**On for everyone since 2026-12-13.** It shipped behind a flag earlier that
day and was turned on for all visitors the same day, by Savannah's decision,
without an A/B test. So there is no control group: compare sign-ups before and
after that date, not between variants.

**Off switch.** The old "Start tracking" hero still ships in the page.
`apps/website/js/try-list.js` puts it back for everyone PostHog reaches if a
flag named `homepage_try_before_signup` answers the variant `off`. No such flag
exists today; create it only to turn the flow off. Visitors PostHog cannot
reach (Do Not Track, blockers) keep the new flow until a deploy removes it.
`?try=0` shows the old hero in one tab, and `?try=1` undoes that.

| Event | Where | When | Props |
|---|---|---|---|
| `try_list_title_added` | marketing site | A title went onto the list | `placement` (`hero_search` or `hero_shelf`), `list_count` (after the add), `media_type`, `source: marketing` |
| `try_list_title_removed` | marketing site | A title came off the list | `placement` (`hero_search`, `hero_shelf` or `tray`), `list_count`, `source: marketing` |
| `save_cta_clicked` | marketing site | "Save my list" (the same label at five titles since 31 Dec 2026; it used to read "Sign up free"). The existing app-link listener in `js/config.js` | `placement: try_list`, `source: marketing` |
| `try_list_save_dismissed` | web app | "Not now, keep browsing" on the signup page | `list_count` |
| `watchlist_saved` | web app | Each picked title saved to the new account, from core's usual seam | `source: homepage_try`, `already_saved` |
| `try_list_saved` | web app | The whole list settled, once | `picked`, `saved`, `already_saved`, `failed` |

The Search button searches the page, so the search bar's `signup_cta_clicked`
(placement `hero_search`) stopped firing on 2026-12-13 except from the old
hero. A drop in it from that date is this change, not lost traffic. A refused save sends the existing `action_failed`
(`watchlist_save`, `source: homepage_try`).

These saves are deliberate choices, so they count toward the committed-action
tier like any other `watchlist_saved`. They carry `source: homepage_try`, not
`onboarding`, so "Self-directed committed action" includes them too.

The picks wait in the visitor's browser for 24 hours on each side of the hop
(the homepage, then the app), so a signup finished on another device or a day
later saves nothing. The search text is never sent.

`try_list_title_added` and `try_list_title_removed` are on the human-intent
list of the Bots cohort (553124) since 2026-12-13 (see "If you add an event
that signals human intent" above): they fire from theplot.tv, which Tier 1 does
not cover. Real visitors (494034) was left alone. It lists no marketing-site
click, and a visitor who adds a title is already kept out of Bots.

## News on Home

The news shelf on Home (`docs/features/news.md`), behind `NEWS_ENABLED`. Props
come from `newsOpenedProps` in `packages/core/news.js`, so both apps send the
same shape:

| Event | When | Props |
|---|---|---|
| `news_post_opened` | A post's "Read" link was opened | `source_id` (the publication, such as `deadline`), `tmdb_id`, `media_type` |
| `news_post_shared` | A post's Share button sent or copied the link to the publication's article | the same three, plus `method` (`share` or `copy`) |
| `news_post_saved` | A post was saved to the reading list and the server kept it (`useReadingList.js`, through the `onNewsSave` seam) | the same three |
| `news_post_unsaved` | A post was taken off the reading list and the server kept it | the same three |
| `news_shelf_viewed` | The shelf came on screen: half of it scrolled into view, not merely loaded with Home. Once per session, from `countNewsShelfSeen` in `packages/core/news.js` | `post_count` (stories on the shelf) |

A save or removal that fails sends `action_failed` with `action` `news_post_save` or `news_post_unsave`.

On web it fires on the click of the link, which opens the article in a new
tab. On iPhone it fires after the in-app browser has opened. The headline and
the link are never sent. Opening the title from a post's picture is the usual
`title_viewed`.

The share of people who open a story is `news_post_opened` users over
`news_shelf_viewed` users. `news_shelf_viewed` started on 2026-12-29, a day
after `news_post_opened` could first fire, and iPhone sends neither until the
build that carries the shelf.

## Title awards

The title panel's Awards row (issue 1273) shows OMDb's awards line when a title
has one. Fired from `reportAwardsShown` in `packages/core/reviews.js` through
the `onAwardsShown` seam, so both apps report identically:

| Event | When | Props |
|---|---|---|
| `title_awards_shown` | A title panel showed the Awards row | `tmdb_id`, `media_type`, `won` (at least one win, not only nominations), `has_critic_score` |

It fires once per panel open, and only when the title has awards. A title with
no awards fires nothing, so the share of title views with awards is
`title_awards_shown` over `title_viewed`. That ratio starts low and climbs over
the 30 days after 2026-11-09, as cached critic scores expire and are refetched
with their awards text. The awards text itself is never sent.

A failed critic-score lookup is `load_failed` with `resource: critic_score`;
the panel hides the score and the Awards row rather than showing an error.

It is a display event, not an action, so it is deliberately left out of Tier 1.
`title_viewed` is unchanged: it still fires when the panel opens, before the
awards lookup returns.

## Imports and onboarding

Every import event goes through `createImportReporter()` in
`packages/core/importPipeline.js` (the `onImport` seam), so it carries where the
import began and how long it took. `entry` is `onboarding` (the switching-apps
step), `finishing_touches` (Home's first-run card) or `import_page`, read from
the import page's `?from=` param.

| Event | When | Props |
|---|---|---|
| `import_source_selected` | A source was tapped, before any file or account | `source`, `entry` |
| `import_started` | The file parsed, or the account import began | `source`, `entry`, `count` (file rows) |
| `import_completed` | The write finished and saved something. A Trakt account import uses the same event | `source`, `entry`, `count` when the result includes how many rows were written, `failed_count`, `duration_ms`, `write_ms` for file imports. When `failed_count` is above 0: `error_kind`, `error_code`, `http_status` (see below) |
| `import_failed` | The import stopped, or saved nothing | `source`, `entry`, `reason` (an `IMPORT_FAILURE_REASONS` slug), `job_id` from a background import, `failed_count`, `duration_ms` once it had started. With `reason: write_failed`: `error_kind`, `error_code`, `http_status` |
| `letterboxd_export_opened` | They opened Letterboxd's data export from the upload step | `source` (`letterboxd`), `entry` |
| `letterboxd_import_abandoned` | They left the upload step without a file, or dismissed the reminder | `source` (`letterboxd`), `entry`, `reason` (`left` or `dismissed`) |
| `onboarding_completed` | Setup saved | `region`, `seed_titles_added` (every title picked on step 1), `seen_titles_added` (how many of those were answered "Seen it" on Stage B's Pick 5; 0 on the old step 1), `services_added`, `import_source` (null unless they took the switching-apps step), `skipped` |
| `finishing_touches_viewed` | The Finishing touches card was on screen | `done_count`, `total`. Once per app session, after the watchlist has loaded |
| `finishing_touch_opened` | A Finishing touches step's action was opened | `step` (`watchlist` / `progress` / `friends` / `import` / `people`; `watchlist` only from the iPhone's Stage B Home card) |
| `finishing_touches_hidden` | "Dismiss" (was "Hide for now"). On the iPhone's Stage B Home it is the card's X, which closes it for good | `done_count`; none from the iPhone's Stage B Home card |
| `home_card_action` | A button on the one card at the top of the iPhone's Stage B Home, for the two cards with no events of their own: the import card and Rate Plot. Fired through `reportHomeCardAction()` in `packages/core/homeTopCards.js`. Finishing touches and the first week of Premium keep their own events. Showing a card sends nothing | `card` (`import` / `rate_plot`), `action` (`opened`: Open Library, Finish matching, Try again, or Rate Plot once the App Store has opened; `dismissed`: the X, or Not now on Rate Plot), and on the import card `state` (`running` / `done` / `review` / `failed`) |
| `home_setup_step_completed` | A step on Stage B Home's "Get set up" card was finished from the card, after its save succeeded | `step` (`services` / `alerts`), `services_added` on the services step. Adding titles from the card is `watchlist_saved` with source `home_setup` |
| `home_setup_dismissed` | The X on the "Get set up" card | `done_count` |
| `app_hint_used` | A hint card on Home (`packages/core/appHints.js`) had its action work: the screen it opens opened (Themes, Search, Import, the title to rate, the library) or, for reminders, the alerts save succeeded. Fired from core `reportHintUsed` so web and iPhone count it once. Putting a hint away fires nothing; hint dismissals are remembered on the device only | `hint` (`make-plot-yours` / `search` / `describe-search` / `import` / `rate` / `library` / `reminders`), `platform` (`web` / `ios`) |
| `home_calendar_day_opened` | An empty day on Stage B Home's calendar was tapped and its list of releases loaded. Saving from the list is `watchlist_saved` with source `home_calendar_day`; a failed load is `load_failed` with resource `calendar_day` | `result_count` (titles shown; 0 means the "Nothing big is out that day" message) |
| `for_you_viewed` | Stage B's For You feed showed its first pick. | `personal` (the pick came from the viewer's own titles, not trending), `count` (picks in the feed). Once per app session |
| `for_you_trailer_played` | A For You pick's trailer started playing, muted, on its card, since 26 Dec 2026 (iPhone only). Once per pick shown; it plays by itself, so this counts trailers seen, not taps. A trailer that never loads sends nothing | `media_type` |
| `profile_view_changed` | Someone switched view on iPhone's profile tab (Library, Activity, Insights), since 27 Dec 2026 (iPhone only). Not sent for the view the tab opens on. Opening Insights this way also sends `insights_opened` | `view` (`library`, `activity`, `insights`) |
| `for_you_dismissed` | "Not for me" on a For You pick. Saving a pick is `watchlist_saved` with source `for_you`; "Seen it" is the ordinary history write | `media_type`, `kind` (`movie` / `tv` / `anime`), `reason_type` (`watched` / `saved` / `trending`; `new` on the New chip since 24 Dec 2026) |
| `for_you_filter_changed` | A chip on For You was chosen, since 24 Dec 2026 (when the New Releases page became the New chip). Fired from `setFilter` in `packages/core/useForYou.js`, so web and iPhone count it once. Not sent for the chip a link opened with (`/for-you?filter=new`, where `/new-releases` now lands) or when the chosen chip was already on | `filter` (`all` / `new` / `movie` / `tv` / `anime` / `book` / `game`) |
| `for_you_refreshed` | Pull down on the first For You pick for new picks, since 26 Dec 2026 (iPhone only: web has no pull gesture). Fired from `refresh` in `packages/core/useForYou.js`. The picks already shown go to the back of the next deal | `filter` (the chip that was on), `passed` (how many picks had been shown) |
| `for_you_less_asked` | A reason chip under "Not for me" ("Less drama", "Fewer movies") | `ask` (`genre` / `kind`) |
| `for_you_premium_control_opened` | Retired 22 Dec 2026, when For You stopped showing Premium controls that were never built. Older events only: a locked Premium chip on For You was pressed | `control` (`filters` / `mood` / `mix` / `sources`) |
| `premium_first_week_started` | The "Your first week of Premium" card was switched on for this browser or phone. Web: back from a successful checkout. Mobile: the phone saw an account it had seen on Free turn Premium, or a Premium account less than seven days old (checkout is in the browser and may have been on web, so there is no return to watch for) | None. Once per account per browser or phone, so one upgrade can send it from web and again from mobile; split by platform before comparing with `premium_converted` (server side) to see how many upgrades got a card |
| `premium_first_week_viewed` | The first-week card was on screen on Home | `done_count`, `total`. Once per app session. The iPhone's Stage B Home card is three links, not a checklist, and sends `total` only |
| `premium_first_week_opened` | A first-week step's button was pressed | `step` (`theme` / `people` / `together` / `calendar` / `smartList`; the iPhone's Stage B Home card sends `theme` / `appIcon` / `smartList`) |
| `premium_first_week_hidden` | "Dismiss" on the first-week card. On the iPhone's Stage B Home it is the card's X, which closes it for good | `done_count`; none from the iPhone's Stage B Home card |
| `my_lists_layout_changed` | A My Lists section was folded, opened or moved, or the order was reset. Web and mobile both send all four actions. On mobile `collapse` and `expand` fire for the sections whose fold is saved to the profile (Watching, Top 5, Lists, Smart lists, Shared), not for Watchlist and Favorites, whose fold stays on the device, and not for its collapse-all control | `action` (`collapse` / `expand` / `reorder` / `reset`), `section` (`watching` / `top` / `lists` / `smart` / `shared`; absent on `reset`) |
| `saved_to_watch_viewed` | The Saved to watch rail was on screen | `item_count`, `first_run`. Once per app session |
| `home_pick_for_tonight_clicked` | "Pick something for me" on Home's "Nothing coming up yet" card was pressed; it opens Decide. Web only (mobile Home has no such card) | None. The pick that follows is `tonight_picks_drawn` |
| `recommendations_viewed` | A Home recommendation shelf had titles | `shelf` (`because` / `for_you`), `item_count`. Once per app session per shelf. On web, opens from it are `title_viewed` with source `because_you_watched` / `recommended_for_you` (mobile's panel takes no source) |

`finishing_touches_hidden` had never fired because Hide for now was rendered
only while the card was expanded. Web starts expanded at 1024px and up. Mobile
starts collapsed, and so does web below that width, so a phone never had the
button. The `track()` call itself was already correct. Hide now sits in the
header on both apps, collapsed or not. The event name is unchanged.

Rows that went unsaved carry their reason from 2026-12-04: `error_kind`,
`error_code` and `http_status`, the same props and buckets as `action_failed`
(below), for the reason behind the most unsaved rows. Never the error's
message. `client_state` here means nothing was sent (the importer for that
kind of record is switched off, or a record failed its own checks). A 429 has
no bucket of its own: it is `unknown` with `http_status: 429`. The props are
absent when the server gave an answer rather than an error (the free list
allowance). A batch that fails on something passing (no response, a timeout,
a 5xx, 408 or 429) is tried up to three times before it is counted, so
`failed_count` is what was still unsaved after those tries
(`packages/core/importRetry.js`). These are import events, not
`action_failed`: an import's unsaved rows are counted once, here.

`duration_ms` runs from `import_started` to the end, so for a file import it
includes the time spent reviewing the preview; `write_ms` is just the write,
from the confirm tap. Picked-but-never-uploaded is `import_source_selected`
without a later `import_started` for the same person and source. An import
picked in onboarding opens after setup, so its `import_source_selected` comes
before `onboarding_completed` and its `import_started` after.

Letterboxd's five moments reuse that funnel where it already means the same
thing. Start is `import_source_selected` with `source: letterboxd`. Upload is
`import_started`. Completion is `import_completed`. The export link is
`letterboxd_export_opened`. Abandonment is `letterboxd_import_abandoned`.
Opening the export page and then leaving is not abandonment: that is the
path the link is for. A file that fails to parse is `import_failed`, and the
reminder stays until a file is accepted or they dismiss it.

A connect that does not land (Trakt, Plex or Simkl: cancelled, expired,
refused, or the popup closed) is `import_failed` with `reason:
connection_failed`, from the import page and from the connect dialog that
setup and Settings share (`useImportStart`'s `failConnect`, web). It fires once
per failed attempt, when the dialog stops waiting. Read it against
`trakt_connect_started` / `simkl_connect_started` and the `*_connected` events.

"Sync now" on a connected account is not an import and sends no import
events. Simkl's (on the import page and, from 25 Dec 2026, in Settings ›
Connections on both apps) sends `simkl_synced` (`imported`, `watchlist` for Simkl plan-to-watch titles added to the Plot watchlist, from 26 Dec 2026, and `trigger: manual`) from each
app's `useSimklSync`, and `action_failed` with `action: integration_sync` and
`source: simkl` when it fails. From 26 Dec 2026 Plot sends nothing to Simkl, so
`pushed` is no longer sent (older events carry it and have no `trigger`).
Simkl's automatic sync (Premium, when Plot opens or comes back on screen, at
most once every 15 minutes per account) sends the same `simkl_synced` with
`trigger: automatic`, only when a sync ran, from `runSimklAutoSync` in
`packages/core/simklSync.js`. A failure there sends the same `action_failed`
and shows nothing. On the import page Simkl's one button is also
its import, so a failure there sends `import_failed` too. Trakt's (free from
24 Dec 2026, on the import page and in Settings › Connections on both apps)
sends `trakt_synced` with `imported` (history rows added), `watchlist` (titles
on the Trakt watchlist) and `pushed` (Plot changes sent to Trakt), from each
app's `useTraktSync`. Before 24 Dec 2026 nothing in either app pressed it, and
`trakt_synced` carried no properties. A Trakt sync that fails sends
`action_failed` with `action: integration_sync` and `source: trakt`; one
refused because movies and TV are read-only on the free plan has
`error_kind: permission`, `http_status: 403`. That refusal's sentence shows
beside the button only: `integrationSyncFailed` passes `notice: false`, so the
shared read-only toast does not repeat it. Both only fire when the person
presses the button: nothing syncs on a timer.

A background import (the card on Home) reports `import_completed` or
`import_failed` once per job per device, the first time the finished job is
shown (`reportImportJob` in `importJobs.js`). Its `reason` is read from the job
by `importJobFailureReason`: `unreadable_file`, `empty_file`, `not_allowed`
(the account may not import this), `match_failed`, `history_read_failed`,
`connection_failed` or `write_failed`. The event carries `job_id` (the
`import_jobs` row): a person who sees the same finished job on the web and on
their iPhone reports it from each, so count unique `job_id`, not events.
**Before 2026-12-18 every failed
background job was `write_failed`, and it was sent again on each visit to Home
until the card was dismissed.** Do not read `reason` or count `import_failed`
from background imports before that date; the `import_jobs` table
(`pnpm run imports:report`) has the real message and one row per attempt.

## Episode alerts (title panel)

The Episode alerts card on a followed TV show's title panel.

| Event | When | Props |
|---|---|---|
| `episode_alerts_toggled` | The switch changed and the write landed, or the first-episode prompt was accepted | `tmdb_id`, `on` (the new state) |
| `episode_alert_setting_changed` | One of the two Episode alerts switches in Settings changed and the write landed | `setting`: `in_app` or `phone`; `on` (the new state). A failed save sends `action_failed` with `action: episode_alert_setting` instead |
| `title_calendar_action` | Add to calendar was used | `action`: `subscribe` (feed link copied), `subscribe_setup` (sent to Settings to make a link), `upgrade` (Free, sent to Plans), `download` (.ics, with `count` of events) |
| `title_foot_bar_folded` | The title panel's foot bar (Watched it? / Thoughts?) was folded or opened by hand from its head line. The bar opens itself once the panel scrolls a little; that automatic open sends nothing | `folded` (the new state), `watched` (the title's state) |

Muting is free and is stored in `episode_alert_mutes`; the daily
new-episode job skips muted followers, so a show turned off produces no
`new_episode` rows for that person.

The first forward episode tick, when no watching row is already past season 1
episode 1, shows a toast: "Get told when the next episode drops?" Accepting
deletes a mute for that show if one exists and fires `episode_alerts_toggled`
with `on: true`, including when alerts were already on. The same accept asks
`alert-brevo-event` to send Brevo event `episode_alert_set`. That is not a
PostHog event. Its properties are `title`, `title_id`, `media_type` (`tv`),
and `title_url` (`https://app.theplot.tv/save?media_type=tv&tmdb_id=<id>`).
The account email is the Brevo contact identifier, taken from the JWT. A
Brevo failure does not put the toast back. The toast is once per account on
that device. It does not open the calendar subscribe flow, which stays Premium.

## Streaming arrival (title panel)

The daily `streaming-arrival-alerts` job tells someone, in the app, when a
film on their watchlist gains a subscription offer on one of their services
or becomes free to watch, in their region. The watchlist is the opt-in. A row
in `movie_streaming_alert_mutes` mutes one film. `notification_preferences.streaming_alerts`
set to false mutes the whole watchlist. A missing preferences row means on.
The job does not read TV, so a show has no equivalent alert.

Where to watch shows "Tell me when it's streaming here" on a film with no
offer in the viewer's region (nothing streaming, nothing to rent or buy, and
not in cinemas). Accepting saves the film when it is not already on the
watchlist, deletes a mute for that film, and turns the watchlist switch back
on. That last write applies to every film on the watchlist, because the job
skips the account while the switch is off.

| Event | When | Props |
|---|---|---|
| `streaming_arrival_requested` | The prompt's writes landed | `tmdb_id`, `added_to_watchlist` |

A save from this prompt also fires `watchlist_saved` with
`source: streaming_arrival_ask` when the film was not already saved. The
prompt event does not fire if the save or the alert writes fail. After those
writes land, the same prompt asks `alert-brevo-event` to send Brevo event
`streaming_alert_set`. That is not a PostHog event. Its properties are
`title`, `title_id`, `media_type` (`movie`), and `title_url`
(`https://app.theplot.tv/save?media_type=movie&tmdb_id=<id>`). The account
email is the Brevo contact identifier, taken from the JWT. A Brevo failure
does not un-arm the prompt.

## Selecting several titles on a list

A list page (Watchlist, your own lists, shared lists; not smart lists) has a
Select button that lets the viewer pick several titles and act on them at once
(web only for now: `apps/web/src/components/ListSelection.jsx`, rules in
`packages/core/listSelection.js`).

| Event | When | Props |
|---|---|---|
| `list_items_bulk_removed` | Remove on the selection bar, once the removes finish and at least one landed | `count` (removals that succeeded), `list_kind` (`watchlist` / `custom` / `shared`) |

Each removal still goes through the single-title path, so it also fires its own
`watchlist_removed` or `list_item_removed`, and a removal that fails fires its
own `action_failed` (`watchlist_remove` / `list_item_remove`) from the hook. Do
not add `count` to those to get a removal total: it is the same removals
again. Undo on the toast is the usual `action_undone` with `action`
`watchlist_remove` or `list_item_remove` and the batch's `count`.

Add to list on the same bar has no event of its own. Each title it adds is a
normal `list_item_added` from `useCustomLists.addItem` (Tier 2), which is the
right signal: the viewer put those titles in a list, and a second bulk event
would count the same adds twice.

## Smart lists

A smart list (Premium) is a custom list that stores rules and fills itself when
it opens. Creating one fires the usual `custom_list_created`, with extra props
so the two kinds can be told apart: `smart: true`, `source` (`discover` /
`watchlist` / `history`), `media_type` (`any` / `movie` / `tv`),
`genre_count` and `only_services`. Genres are a count, never ids, as with Pick
for Me. Free viewers who try to make one fire `premium_gate_hit` with
`feature: smart_lists`. Titles saved from a smart list are ordinary
`watchlist_saved` / `favourite_added` events.

## Following actors and directors

`person_followed` fires from `packages/core/usePeopleFollows.js` (the one write
path both apps use, through the `onPersonFollow` seam) once a follow has been
saved: a new `person_alerts` row. Prop: `tmdb_person_id`. A repeat tap on
someone already followed, and the Premium refusal, fire nothing; a Free viewer
who taps Follow opens the upgrade sheet, which sends the gate events with
reason `alerts` (feature `people_alerts`). Unfollowing fires no event. A failed
follow or unfollow sends `action_failed` with action `person_follow` or
`person_unfollow`.

The alerts themselves are worked out on the device (`usePersonAlerts.js`) and
send no event. Opening one is an ordinary notification open.

## Custom artwork, Customize Home and pinned shelves

`artwork_changed` fires from `packages/core/useUserArtwork.jsx` after a
Premium viewer's artwork choice is saved (`action: chosen`) or put back to the
default (`action: reset`), on web and iPhone alike. Props are `kind`
(`poster`, `backdrop`, `logo`, `profile`) and `subject_type` (`movie`, `tv`,
`season`, `person`). The file path is never sent.

Customize Home (shelf order and hidden shelves) and pinned shelves have no
event of their own. Every change is a write to `profiles.home_layout` through
`updateProfile`, which already sends `profile_updated` with
`fields: ['home_layout']` from core, so each change counts once on either app.
A Free viewer who taps a locked pin or artwork control opens the upgrade sheet,
which sends the usual gate events (reasons `pins` and `artwork`).

## Watch together and Compare (removed)

Both features were deleted on 2 December 2026 (PR #1859), and their events
with them. Nothing fires `watch_together_*`, `collab_list_*`,
`saved_comparison_*` or `compare_*` any more. Older data in PostHog still
carries those names.

## Reviews

`review_written` fires from `useHistory` when a save carries review text that
differs from what was stored: a new review, or an edit (`edited: true`). A
star-only re-save that sends the same note back does not fire it. Props are
`tmdb_id`, `media_type`, `has_rating` and `length` (`short` under 80
characters, `medium` under 400, `long`). The text never leaves the device.

It is not in the Tier 2 action. A review saved alongside a first watch already
fires `marked_watched`, but an edit that only adds a note fires nothing else.

## Private notes

`private_note_saved` fires from `usePrivateNotes` (the one write path both apps
use) after a private note on a movie or show is saved or deleted. Props are
`tmdb_id`, `media_type`, `action` (`saved` or `deleted`) and, for a save,
`length` in the review's buckets. The text never leaves the device. A save that
fails sends `action_failed` with action `private_note_save`; a note that changed
on another device first is a conflict the editor handles, and sends nothing. It
is not in the Tier 2 action. A note on a book, game, anime or manga is a field
on its library row and sends `media_item_updated` with `change: note`. A note
written on one that is not in the library yet creates that row as planned and
sends `media_item_saved` with `via: note` instead (one event, not both).

## Newsletter

The weekly digest is double opt-in (since 2026-11-18). `newsletter_subscribed`
fires on theplot.tv when the form's request succeeds, which now means a
confirmation email was asked for, not that anyone is subscribed.
`newsletter_confirmed` fires on `/newsletter/confirm` in the web app, once the
server has confirmed the address. It has no properties. The cross-subdomain
cookie usually joins the two on one person, so confirmed / subscribed is the
confirmation rate. A failed confirm (not an unknown, used or expired link,
which are page states) sends `action_failed` with action `newsletter_confirm`.

The iPhone app waitlist is double opt-in too (since 2026-12-14) and confirms on
the same page, with `list=app` in the link. It fires `waitlist_confirmed`
instead, also with no properties, so `newsletter_confirmed` stays the digest's
number. A failed confirm sends the same `action_failed`.

### Tips and updates by email

Everyone who signs up gets the lifecycle emails unless they say no
(`packages/core/lifecycleEmails.js`, `lifecycleEmailsStore.js`).

| Event | Fires when | Properties |
|---|---|---|
| `lifecycle_emails_changed` | The Settings switch "Tips and updates" was saved, on either app, or a "Don't email me tips and updates" box ticked before Google or Apple sign-in was saved once the account signed in. A box ticked with an email sign-up is saved by the database, so it fires nothing; neither does an email's Unsubscribe link | `enabled`: `true` or `false`. `source`: `settings` or `signup` |

A failed save sends `action_failed` with action `profile_update` and
`fields: ['lifecycle_emails']`.

## Failed writes

Error tracking above catches *thrown* errors. A Supabase write that fails does
not throw: it returns `{ error }`, the hook logs it, and the user sees "Could
not save". None of that reached PostHog until `action_failed` (2026-09-27),
which is why the 42P10 outage on `history` ran for nine days unnoticed.

`action_failed` fires from `reportActionFailure()` in
`packages/core/actionFailures.js`, called on the error branch of the same core
mutation sites that fire the success seams, so both apps and every surface are
covered once. Properties:

| Prop | Meaning |
|---|---|
| `action` | What failed: `watchlist_save`, `mark_watched`, `rating_set`, `review_save`, `review_clear`, `private_note_save`, `history_update`, `history_remove`, `favourite_add`/`_remove`, `custom_list_create`/`_rename`/`_delete`/`_visibility`, `smart_list_update`, `list_item_add`/`_remove`, `watch_progress`, `home_setup_alerts`, `news_post_save`, `news_post_unsave`, `profile_update`, `follow`, `unfollow`, `person_follow`, `person_unfollow`, `follow_request_decision`, `watchlist_share`, `block`, `unblock`, `report`, `saved_comparison_remove`, `undo`, and for Watch together `watch_together_invite`, `_respond`, `_link_accept`, `_session_start`, `_vote`, `list_invite_accept` for joining a collaborative list (unexpected errors only, never the server's Premium or permission answers), and for auth emails that are neither a sign-in nor a signup `password_reset_request` and `confirmation_resend` (`source: signup_bypass` when the backup sender failed; web only until mobile parity lands). Canonical list: `FAILED_ACTIONS`. |
| `error_kind` | Coarse bucket: `network`, `auth`, `permission`, `conflict`, `constraint`, `not_found`, `schema`, `timeout`, `server`, `no_data` (no error but no row, e.g. RLS matched nothing), `client_state` (never reached the server), `unknown`. |
| `error_code` | SQLSTATE or PostgREST code (`42P10`, `42501`, `PGRST116`, …) when present. |
| `http_status` | When present. |
| `tmdb_id`, `media_type`, `list_id`, `fields`, `progress_action`, `surface`, `source` | Same context the matching success event carries. `fields` is column *names* only. |

The error's message, details and hint are **never** sent: Postgres puts row
values in them. A unit test fails if a core module gains a success seam without
also calling `reportActionFailure`.

Not Tier 1 or Tier 2. Tile 10 on the dashboard plots it as a rate. Read it against the matching success event
(`action_failed` where `action = watchlist_save` vs `watchlist_saved`), broken
down by `error_kind`. A spike in `schema` means the database and the client
disagree and is always worth a look.

The Settings bulk clears (`watchlist_clear`, `history_clear`) and the list-row
follow buttons go through core too (`clearSavedAndWatching`, `followUser` /
`unfollowUser`), so they are covered the same way.

### `load_failed`

A failed library read (`resource`: `watchlist`, `history`, `custom_lists`,
`watching`, `favourites`, `smart_list`, `episode_search`, `calendar_day`, `critic_score`, `lifecycle_emails`,
`onboarding_services`, `onboarding_trending`, `onboarding_search`) fires `load_failed` via `reportLoadFailure()`, with
the same `error_kind` / `error_code` / `http_status` props. It is a separate
event on purpose: a page that fails to load is not a failed user action, and
counting it as `action_failed` would skew every failed-write rate.

## PostHog settings that are not in this repo

These were changed through the API on 2026-08-18 and exist only in the PostHog
project. Nothing in version control reflects them, so the previous values are
recorded here to keep the change reversible.

| Setting | Was | Now | Why |
|---|---|---|---|
| `autocapture_web_vitals_opt_in` | `true` | `false` | 2,054 events/30d across 1,076 people, almost entirely bots. Answers no question being asked. |
| `recording_domains` | `null` (all) | `["https://app.theplot.tv"]` | Stops recording bot sessions on the marketing site. |
| `session_recording_minimum_duration_milliseconds` | `null` | `5000` | Drops drive-by sessions never worth watching. |
| `test_account_filters` | 3 email rules + cohort 362972 | those, plus `$host` not containing `localhost` / `127.0.0.1` / `pages.dev` / `preview.theplot.tv`, plus `$internal_or_test_user` is not true | Retroactive: the toggle is default-checked, so existing insights clean up without a deploy. |
| `test_account_filters` (2026-09-06) | the nine rules above | those, plus cohort 553124 `not_in` | Web analytics showed a 1.2K-session crawler burst on 2026-08-13 as real traffic. Nothing in the nine rules touched it: the crawlers sit on the production host with no email and no cohort. Retroactive, same default-checked toggle. |
| `test_account_filters` (2026-09-27) | the twelve rules then present | those, plus the HogQL rule `not startsWith(distinct_id, 'eng_analytics_census:')` | PostHog's own daily repo census (`eng_analytics_test_census`) was landing in production numbers. Filtered by distinct id, not `$lib`: `posthog-capture-v1-internal` is also what server-side captures can carry, and a `$lib` rule could hide real Ko-fi conversions. |

Unchanged and worth knowing: `session_recording_opt_in: true`,
`autocapture_opt_out: false`, `heatmaps_opt_in: true`,
`test_account_filters_default_checked: true`.

Objects created at the same time:

| Kind | Name | ID |
|---|---|---|
| Dashboard | PLOT: the funnel | 2007437 |
| Action | Committed action (Tier 2) | 333110 |
| Action | Any in-app action (Tier 1) | 333111 |
| Action | Self-directed committed action | 342069 |
| Cohort | Real visitors | 494034 |
| Cohort | Activated (committed action) | 494035 |
| Cohort | Retained (returned and acted) | 494036 |
| Cohort | Internal / Test users (pre-existing) | 362972 |
| Cohort | Bots (landed, never engaged) — added 2026-09-06 | 553124 |
| Insight | 8. Failed writes by action — added 2026-09-27 | 12255797 |
| Insight | 9. Failed loads by resource — added 2026-09-27 | 12255798 |
| Insight | 10. Failure rate by action — added 2026-09-27 | 12255805 |

`POSTHOG_PERSONAL_API_KEY` in the root `.env` is scoped to project 471234 and
can read and write all of the above via `https://us.posthog.com/api/projects/471234/`.
Note the API host is `us.posthog.com`, not the `us.i.posthog.com` ingest host,
and org-level endpoints such as `/api/projects/` return 403 because the key is
project-scoped.

The same key can write the [data catalog](https://us.posthog.com/project/471234/data-catalog).
The metric list is in [data-catalog.md](data-catalog.md). All 24 were approved
on 2026-10-15.

## The dashboard

**PLOT: the funnel** (`2007437`). Every tile filters internal and test accounts;
acquisition tiles are scoped to Real visitors.

1. Acquisition: landing to signup
2. Signup to using the product unprompted
3. Retention on committed actions
4. The three engagement tiers, weekly
5. Friction: where sign-in and signup die
6. The core product loop
7. Where real visitors actually come from
8. Failed writes by action (`action_failed`)
9. Failed loads by resource (`load_failed`)
10. Failure rate by action: weekly `action_failed ÷ (action_failed + success event)` for the seven actions with a 1:1 success event (`watchlist_save`, `mark_watched`, `rating_set`, `favourite_add`, `custom_list_create`, `list_item_add`, `follow`)

## Cross-checking against the database

PostHog can be wrong (ad blockers, DNT, failed callbacks). These reconstruct the
same numbers independently and retroactively:

| Question | Query |
|---|---|
| Signups | `count(auth.users)` by `created_at` |
| Onboarding completion | `profiles.onboarding_complete = true` |
| Activation | `exists(select 1 from list_items where user_id = X)`, first at `min(created_at)` |
| Last active | `max(watching_progress.updated_at)` |

A signup in the database with no PostHog `user_signed_up` is usually a sign-in
that died at the OAuth callback. `auth_callback_failed` (added in #550) is the
only signal for it; `auth.flow_state` holds the forensics.

## The ingest host

Everything ingests through `https://a.theplot.tv`, PostHog's managed reverse
proxy (org settings → Managed reverse proxy), so events aren't dropped by ad
blockers targeting PostHog's own domains. No surface points at
`us.i.posthog.com` or `us-assets.i.posthog.com`, and neither is in any CSP
allowlist. `ui_host` stays `https://us.posthog.com` so PostHog's own links
(session replay URLs) point back at the real dashboard.

Six places send to it. Four hardcode the host — `apps/website/js/config.js`,
`supabase/functions/title-page`, `supabase/functions/marketing-feed`
and `functions/list/[id].js`. The web and mobile apps instead read
`VITE_PUBLIC_POSTHOG_HOST` / `EXPO_PUBLIC_POSTHOG_HOST`, each defaulting to the
proxy; web's is set per-deployment in the Cloudflare Pages dashboard.
That split has bitten once: the proxy landed in 88d52b7 (2026-07-28) and moved
every hardcoded init, but the Pages variable kept its pre-proxy value, so the app
went on reporting direct for weeks with nothing in the repo to show it.
`main.jsx` now defaults to the proxy when the variable is unset or empty, which
makes the repo the source of truth — but an explicitly stale variable still wins,
so the dashboard value has to be right too.

posthog-js needs no `asset_host`: it resolves `/static/*` against `api_host`
whenever `asset_host` is null, so the recorder and surveys load from the proxy on
their own. The four snippet surfaces build the same URL via
`api_host.replace('.i.posthog.com', '-assets.i.posthog.com')`, which is a no-op
for a non-PostHog host and therefore also lands on the proxy.

## Screen views (mobile)

The iPhone app sends PostHog's standard `$screen` event when a screen is
shown. It is the counterpart of web's `$pageview`, so one insight can read
both: `$pageview` broken down by `$pathname` for web, `$screen` broken down by
`$screen_name` for the app. Added on 2026-12-04. It reaches people with the
next App Store build; earlier builds send none, so `$screen` starts from zero.

| Event | When | Properties |
|---|---|---|
| `$screen` | A screen was shown (see the rules below) | `$screen_name` (the route pattern), plus the `platform` super property |

`$screen_name` is the route **pattern**, never the address the person was on:
`/u/[username]`, `/person/[personId]`, `/smart-list/[id]`. It is built from the
route file's own segments (`useSegments()`), and the filled-in path and query
string are never read, so no username, list key, invite token, search text or
id can reach it. Web is looser: `$pageview` carries the real `$pathname` and
`$current_url` (`/u/<username>` included) with only credential parameters
redacted (`apps/web/src/utils/redactUrl.js`).

Names today: `/home`, `/calendar`, `/my-lists` (Library, which includes
History since #1892; `/history` only redirects there and is not sent), `/search`,
`/browse`, `/guide`, `/insights`, `/new-releases`, `/tonight`,
`/notifications`, `/requests`, `/your-people`, `/profile`, `/profile-section`,
`/settings`, `/themes`, `/app-icon`, `/home-layout`,
`/watchlist-visibility`, `/u/[username]`, `/person/[personId]`,
`/smart-list/[id]`, `/auth`, `/auth/callback`, `/onboarding/seed`,
`/onboarding/services` (and `/storybook`, a development-only route). A new
route file gets a name without any code change. The names line up with web's
paths for the main pages but are not identical: sign-in and sign-up are one
screen (`/auth`, against web's `/login` and `/signup`), onboarding is one name
per step, and Themes is `/themes` (web: `/settings/themes`).

The rules, all in `apps/mobile/lib/screenName.js` (naming and de-duplication,
unit tested) and `AuthGuard` in `apps/mobile/app/_layout.tsx` (the one caller):

- **One event per change of screen name.** A re-render sends nothing. Moving
  between two profiles, two people or two smart lists is the same name and
  sends nothing. Leaving and coming back sends it again.
- **Panels and sheets are not screens.** The title panel, the collection
  panel, the drawer and the upgrade sheet are not routes. A title opening is
  still `title_viewed`.
- **Screens nobody saw are not counted**: the loader at launch, a screen the
  sign-in or onboarding guard is about to replace, and the redirect-only routes
  (`/list`, `/save`, unmatched links).
- **Returning to the app** sends nothing after a short absence (that is
  "Application Became Active"). After 30 minutes in the background, which is
  when PostHog starts a new session, the current screen is sent once more so
  the new session has a screen view.
- Same gate as every other mobile event: nothing in a development build
  unless `EXPO_PUBLIC_POSTHOG_FORCE=1`.

`posthog.screen()` also registers `$screen_name` on the client, so every later
mobile event carries the screen it happened on, `$exception` included, until
sign-out resets it.

`$screen` is not in the Tier 1 action, for the same reason `$pageview` is not:
looking at a screen is not an action. It is not in `analyticsEvents.js`
either, because that catalog holds Plot's own event names and `$screen`, like
`$pageview`, is PostHog's.

## Reliability gate (7-day)

A time-boxed check that every critical path has a measurable PostHog signal.
All events carry `platform` (`web`, `ios`, `android`) automatically.

### New events

| Event | When it fires | Properties |
|---|---|---|
| `premium_gate_viewed` | A Premium gate's UI was **shown** (not just tapped). Fires once per mount of an UpgradeSheet, inline locked shelf (Tonight web), or locked page (Tonight mobile) | `feature` (same slug as `premium_gate_hit`), `surface` (`upgrade_sheet`, `inline`, `page`) |
| `signup_captcha_loaded` | Turnstile widget rendered and is ready (web only) | `load_ms` |
| `signup_captcha_failed` | Turnstile challenge failed, expired, timed out, is unsupported in this browser, or the script did not load (web only) | `reason` (`challenge_error`, `expired`, `timeout`, `unsupported`, `load_error`; `load_error` fires once after all script-load retries fail) |
| `onboarding_tiles_loaded` | The seed step's poster grid finished loading (or timed out at 10 s). Clock starts at step mount (before TMDB data arrives). On web, only viewport-visible images are measured. On mobile, the first rendered batch (FlatList's initially visible items, capped at two rows). `loaded_count` counts images that loaded with pixels; errored images are settled but not loaded | `step`, `tile_count`, `loaded_count`, `load_ms`, `outcome` (`ok`, `partial`, `failed`, `timeout`), `timed_out` |
| `onboarding_skip_clicked` | Skip on any onboarding step (web and mobile) | `step`, `response_ms` (click to handler return; on mobile this includes the save await), `repeat` (same step within 3 s, a rage-click signal) |
| `account_delete_started` | The delete request was sent (before the response) | none |
| `account_delete_failed` | The server refused or the network failed | `reason` (`network`, `timeout`, `auth`, `http_error`), `status` (HTTP status code, present for `auth` and `http_error`) |
| `signup_link_clicked` | Continue was tapped in the "Leaving Plot for <service>" pop-up (the Sign up button of the "Sign up for <service>" pop-up before 24 Dec 2026) that a Where to watch chip opens for a service with a sign-up link (web and iPhone). Shown to everyone on any of that service's chips, rent and buy included. The pop-up's "Open <service>" button sends `watch_link_clicked` instead; opening it is the success, there is no save | `service`, `provider_id`, `tmdb_id`, `media_type`, `region` |
| `keychain_error` | iOS Keychain / Android Keystore failed (mobile only) | `operation` (`read`, `write`), `code` (sanitised errSec code or error name, never the message or stored value) |

### Gate criteria

The gate has six numbered criteria plus the premium-gate-viewed signal.

**Core page paths** for crash and failure filtering (web `$current_url`
patterns; mobile `$exception` carries `$screen_name` instead, from builds that
send screen views):
`/home`, `/`, `/calendar`, `/my-lists`, `/history`, `/watchlist`, `/movie/*`,
`/tv/*`, `/search`, `/onboarding`, `/settings`, `/for-you`.
`/history` stays in the list for events from before 2026-12-05 and from
installed iPhone builds that predate #1892; from then on History is counted
under `/my-lists` (web: `/my-lists?tab=history`).

| # | Criterion | Pass condition | Events and filters |
|---|---|---|---|
| 1 | Save failures and crashes on core pages | Zero unresolved spikes during the gate period | `action_failed` with `action` in `watchlist_save`, `mark_watched`, `rating_set`, `review_save`, `history_update`, `favourite_add`, `list_item_add`, `custom_list_create`, `watch_progress`. `$exception` on the core page paths above. Mobile `$exception` carries `fatal` and `source` (`global_handler`, `unhandled_rejection`), and `$screen_name` from builds that send screen views (see Screen views) |
| 2 | Onboarding tiles within 2 s | >= 99 % of `onboarding_tiles_loaded` events have `outcome = ok` and `load_ms <= 2000` | `onboarding_tiles_loaded` where `outcome = ok` and `load_ms <= 2000` as a share of all `onboarding_tiles_loaded` events. `outcome = timeout` means 10 s passed. `timed_out = true` with `tile_count = 0` means TMDB data never arrived |
| 3 | Signup success and captcha | >= 95 % signup success; captcha block rate < 2 % | Signup success: funnel `signup_submit_clicked` (method `email` or `password`) then `user_signed_up`. Captcha block rate: unique persons with `signup_captcha_blocked` / unique persons with `signup_form_started`. `signup_captcha_failed` with `reason = load_error` means the script never loaded |
| 4 | Delete account 10/10 | Every `account_delete_started` reaches `account_deleted` | Funnel: `account_delete_started` then `account_deleted`. `account_delete_failed` carries the `reason`. `action_failed` with `action = account_delete` also fires on failure, with `error_kind` and `error_code` |
| 5 | Zero Keychain errors | 0 `keychain_error` events during the gate period | `keychain_error` split by `operation` and `code`. A spike in `write` errors means background token refreshes are failing while the device is locked |
| 6 | Zero Skip rage-clicks | 0 `onboarding_skip_clicked` with `repeat = true` | `onboarding_skip_clicked` where `repeat = true`. Also check autocapture `$rageclick` on `/onboarding` paths |

**Premium gate viewed** (not a numbered pass/fail criterion; a coverage signal):
`premium_gate_viewed` next to `premium_gate_hit`. Both carry `feature`.
`viewed` without a later `hit` for the same person means the sheet was shown
but nothing was tapped. `hit` without `viewed` on the same feature means a
direct-fire gate that opens no sheet (`custom_lists`, `smart_lists`,
`collaborative_lists`, `watch_together`).

### Exception and failure instrumentation

`$exception` on web has `capture_exceptions: true` in production and carries
`$current_url` and `$pathname`, scrubbed through the `before_send` hook. Mobile
uses `ErrorUtils.setGlobalHandler` and
`HermesInternal.enablePromiseRejectionTracker`, with `fatal` and `source` tags.
Mobile exceptions carry `$screen_name` (the route pattern) once a screen view
has been sent; builds from before screen views shipped carry no route.

## Where things live

- Event names: `packages/core/analyticsEvents.js` (frozen, snake_case)
- Seam contracts: `packages/core/config.js`
- Seam wiring: `apps/web/src/main.jsx`, `apps/mobile/lib/configureCore.ts`
- Transport: `apps/web/src/lib/analytics.js`, `apps/mobile/lib/analytics.ts`
- Host allowlist: `apps/web/src/utils/analyticsHost.js` and `apps/website/js/analytics-gate.js`
- Consent rules: `packages/core/analyticsConsent.js` (+ the gate's copy)
- Opaque-error filter: `apps/web/src/utils/opaqueException.js` (+ four copies)

Engagement events fire from core seams, at the single canonical mutation site
per action, so there is exactly one emitter per action and no cross-surface
double counting. Add names to the catalog, never inline at a call site.
