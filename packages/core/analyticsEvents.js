/**
 * The canonical product-analytics event names, shared by web and mobile.
 *
 * Names live here rather than in either app so the two can't drift — a funnel
 * built on `signup_form_viewed` has to mean the same thing wherever the event
 * came from. Only the *names* are shared; each app keeps its own transport
 * (posthog-js in apps/web/src/lib/analytics.js, posthog-react-native in
 * apps/mobile/lib/analytics.ts) because the SDKs differ.
 *
 * Not every event is emitted by both apps — mobile has no feed or Stripe
 * checkout, for instance. That's fine; this is the vocabulary, not a contract
 * that both sides fire everything. Add new names here, never inline at a call
 * site, and keep them snake_case to match what's already in PostHog.
 */
export const EVENTS = Object.freeze({
  SIGNUP_FORM_VIEWED: 'signup_form_viewed',
  SIGNUP_FORM_STARTED: 'signup_form_started',
  SIGNUP_SUBMIT_CLICKED: 'signup_submit_clicked',
  // Signup path only — keep it that way. A failed *sign in* is not a failed
  // signup, and mixing them silently inflates every signup-attempt funnel.
  SIGNUP_SUBMIT_FAILED: 'signup_submit_failed',
  // The sign-in equivalent. Mobile-only so far; web currently tracks nothing
  // for a failed login, and could adopt this whenever that's useful.
  LOGIN_SUBMIT_FAILED: 'login_submit_failed',
  // /auth/callback finished without a session. This is the ONLY signal for a
  // dead OAuth or magic-link sign-in: the credential is consumed off-page, so no
  // form-submit event covers it. Until this existed the branch was silent, and a
  // Google signup that stranded its user left no trace anywhere but an orphaned
  // auth.flow_state row (2026-08-07). Carries `reason` (an authErrorReason slug,
  // never raw text) and `credential` (which *kind* of credential the URL held,
  // never its value).
  AUTH_CALLBACK_FAILED: 'auth_callback_failed',
  // Turnstile loaded and is ready to issue tokens. { load_ms } from script
  // injection to widget ready. Web only (mobile has no captcha).
  SIGNUP_CAPTCHA_LOADED: 'signup_captcha_loaded',
  // Turnstile failed to load or errored. { reason: 'challenge_error' |
  // 'expired' | 'load_error' }. Separate from signup_captcha_blocked, which
  // tracks the per-attempt block; this tracks why the widget itself broke.
  SIGNUP_CAPTCHA_FAILED: 'signup_captcha_failed',
  SIGNUP_CAPTCHA_BLOCKED: 'signup_captcha_blocked',
  SIGNUP_BYPASS_OFFERED: 'signup_bypass_offered',
  USER_SIGNED_UP: 'user_signed_up',
  USER_LOGGED_IN: 'user_logged_in',
  // Deliberate sign-out only. Both apps also call the analytics reset() at this
  // point so the next person on the device starts a fresh identity — capture
  // this event *before* the reset, or it lands on the anonymous profile.
  USER_SIGNED_OUT: 'user_signed_out',
  PASSWORD_RESET_REQUESTED: 'password_reset_requested',
  WATCHLIST_SAVED: 'watchlist_saved',
  // A book, audiobook or game saved to the library for the first time
  // (mediaLibrary.js). { kind, status, source }, plus `via: 'note'` when a
  // private note written on an item not yet saved put it there. Not yet in the PostHog Tier 2
  // action (docs/analytics/README.md), so it does not count as activation until
  // someone adds it there.
  MEDIA_ITEM_SAVED: 'media_item_saved',
  // A book, audiobook or game already in the library was changed or taken out
  // (mediaLibrary.js), after the write succeeded. { change: 'status' |
  // 'progress' | 'rating' | 'note' | 'removed', source }, plus `kind` and
  // `status` for a status change. One event for every edit on the item's page.
  MEDIA_ITEM_UPDATED: 'media_item_updated',
  // A person pressed an "Also as" link on a title's page (mediaLibrary.js
  // reportAlsoAsOpen): the same story in another format. { from_kind, to_kind },
  // each 'movie' | 'tv' | 'book' | 'audiobook' | 'game'. Nothing about which title.
  ALSO_AS_OPENED: 'also_as_opened',
  // A person picked the one type they keep tracking for free (freeType.js),
  // after the choice was saved. { type: 'screen' | 'books' | 'games' | 'anime',
  // changed: boolean }. `changed` is true when it replaced an earlier choice.
  FREE_TYPE_CHOSEN: 'free_type_chosen',
  ONBOARDING_STARTED: 'onboarding_started',
  ONBOARDING_STEP_COMPLETED: 'onboarding_step_completed',
  ONBOARDING_COMPLETED: 'onboarding_completed',
  // The onboarding seed step's poster tile grid finished loading (or timed out).
  // { step, tile_count, loaded_count, load_ms, outcome, timed_out }.
  // outcome: 'ok' (all measured tiles loaded with pixels) | 'partial' (some
  // loaded) | 'failed' (none loaded, or tile_count = 0) | 'timeout' (10 s
  // hard limit). load_ms = time from step mount (before TMDB data arrives)
  // until the last measured tile settles. loaded_count counts images that
  // arrived with pixels; errored images are settled but not loaded. On web,
  // only viewport-visible images are measured; on mobile, the first rendered
  // batch. Fires once per mount.
  ONBOARDING_TILES_LOADED: 'onboarding_tiles_loaded',
  // The Skip button on onboarding was clicked. { step, response_ms, repeat }.
  // response_ms = time from click until the handler returns (on mobile this
  // includes the save await, so it reflects the full round-trip). repeat =
  // true if the same step's Skip was clicked again within 3 s (rage-click).
  ONBOARDING_SKIP_CLICKED: 'onboarding_skip_clicked',
  // RETIRED 2026-08-18, no longer emitted by either app. It fired once per
  // browser/install behind a `plot_activated` storage key, which answered a
  // question about the person with state scoped to one device: it re-fired on a
  // new device, never fired for anyone who predated it, and survived sign out.
  // Activation is now the PostHog cohort "Activated (committed action)", built
  // on the "Committed action (Tier 2)" action. The key stays so that any call
  // site missed in the removal is a loud reference rather than a silent
  // `undefined` event name. Historical `activated` events keep the old meaning
  // and are not comparable to the cohort.
  ACTIVATED: 'activated',
  TITLE_SHARED: 'title_shared',
  // A post on Home's news shelf was opened: the publication's article, in a
  // new tab on web and the system's in-app browser on iPhone. Carries
  // { source_id, tmdb_id, media_type }, built by newsOpenedProps in news.js so
  // both apps send the same shape. Never the headline or the link.
  NEWS_POST_OPENED: 'news_post_opened',
  // A post's link to the publication's article was shared (the system share
  // sheet, or copied on web). Same props as NEWS_POST_OPENED plus the share
  // helper's `method`.
  NEWS_POST_SHARED: 'news_post_shared',
  // A post was saved to the reading list, or taken off it, from Home's news
  // shelf or the profile's Reading list shelf. Fired from useReadingList.js
  // through the onNewsSave seam, after the server kept the change. Same props
  // as NEWS_POST_OPENED.
  NEWS_POST_SAVED: 'news_post_saved',
  NEWS_POST_UNSAVED: 'news_post_unsaved',
  // Home's news shelf came on screen (scrolled to, not merely loaded), once
  // per session. Carries { post_count }. Fired by countNewsShelfSeen in
  // news.js from both apps, so opens can be read against people who saw it.
  NEWS_SHELF_VIEWED: 'news_shelf_viewed',
  // A genre or keyword chip on a title page was tapped to browse more like it.
  // Carries { kind: 'genre' | 'keyword', id, name, media_type, source }, built
  // by browseTapProps in browse.js so both apps send the same shape. Fires on
  // the tap, which always navigates, so there is no failure case to count.
  BROWSE_TAPPED: 'browse_tapped',
  LIST_SHARED: 'list_shared',
  PROFILE_SHARED: 'profile_shared',
  // Share cards (docs/design/share-cards.md). `opened` carries { source, card }
  // so the dashboards can say which path earns the posts; `sent` carries
  // { card, format, target } where target is copy | download | x | threads |
  // instagram on web and share | save on mobile.
  SHARE_CARD_OPENED: 'share_card_opened',
  SHARE_CARD_SENT: 'share_card_sent',
  // The Confirm button on /newsletter/confirm, once the server has confirmed
  // the address (double opt-in). The theplot.tv form's newsletter_subscribed
  // now means a confirmation email was requested, not a subscription.
  NEWSLETTER_CONFIRMED: 'newsletter_confirmed',
  // The same button for the iPhone app waitlist (the link carries list=app),
  // once the server has added the address. Kept apart so newsletter_confirmed
  // stays the digest's confirmation rate. No properties.
  WAITLIST_CONFIRMED: 'waitlist_confirmed',
  // Someone tapped a History stat tile and landed on the titles
  // behind it. Carries { stat: 'titles' | 'genre' | 'weekday', source }.
  // Fires only once the filtered list is on screen. Tier 1 at most.
  HISTORY_STAT_DRILLDOWN: 'history_stat_drilldown',
  // The Insights page opened with something to show (not the empty state).
  // Carries { premium: boolean, source: 'web' | 'mobile' }. Fires once per
  // visit, on both apps, from insightsOpenedProps in @plot/core/insights.js.
  INSIGHTS_OPENED: 'insights_opened',
  // iPhone's profile tab: someone switched between Library, Activity and
  // Insights. `view` is the one they switched to.
  PROFILE_VIEW_CHANGED: 'profile_view_changed',
  // Someone closed the Library's Sort and filter panel with at least one
  // filter on (iPhone's one-page Library). Carries { decade, rating, genre,
  // services, sort, kind, matches }: the choices, and how many titles they
  // left (null while "only on my services" is still looking titles up). Fires
  // once per close that changed a filter, from libraryFiltersAppliedProps in
  // @plot/core/libraryStageB.js.
  LIBRARY_FILTERS_APPLIED: 'library_filters_applied',
  INVITE_SHARED: 'invite_shared',
  REFERRAL_COMPLETED: 'referral_completed',
  PREMIUM_CHECKOUT_REDIRECT_ATTEMPTED: 'premium_checkout_redirect_attempted',
  PREMIUM_CHECKOUT_BROWSER_FAILED: 'premium_checkout_browser_failed',
  PREMIUM_CHECKOUT_STARTED: 'premium_checkout_started',
  PREMIUM_CHECKOUT_FAILED: 'premium_checkout_failed',
  // Historical name: this means Stripe session expiry, not clicking Back.
  PREMIUM_CHECKOUT_CANCELLED: 'premium_checkout_cancelled',
  PREMIUM_CHECKOUT_COMPLETED: 'premium_checkout_completed',
  PREMIUM_CHECKOUT_SUPERSEDED: 'premium_checkout_superseded',
  PREMIUM_PAYMENT_FAILED: 'premium_payment_failed',
  PREMIUM_CONVERTED: 'premium_converted',
  // RETIRED 2026-08-07: the old name of premium_converted, renamed in #452.
  // Last fired 2026-07-10. Kept so historical queries have a name to point at
  // and a stray call site stays a loud reference (see ACTIVATED).
  PREMIUM_ACTIVATED: 'premium_activated',
  PREMIUM_GATE_HIT: 'premium_gate_hit',
  // The gate was shown to the viewer, not only tapped. Fired once per mount/open
  // of an upgrade sheet or locked state, so a Free viewer who sees the lock but
  // never taps it still registers. { feature } uses the same slugs as
  // premium_gate_hit; { surface: 'upgrade_sheet' | 'inline' | 'page' } says
  // which kind of gate rendered.
  PREMIUM_GATE_VIEWED: 'premium_gate_viewed',
  // The empty-library nudge (activationNudge.js). All carry { surface:
  // 'home' | 'history' | 'insights' }; import_clicked also carries { source } (an import
  // page platform id such as 'trakt'). Shown once per mount while the account
  // has no titles.
  ACTIVATION_NUDGE_SHOWN: 'activation_nudge_shown',
  ACTIVATION_NUDGE_ADD_CLICKED: 'activation_nudge_add_clicked',
  ACTIVATION_NUDGE_IMPORT_CLICKED: 'activation_nudge_import_clicked',
  // The one-time 7-day trial prompt (premiumTrialPrompt.js), after onboarding
  // or a Trakt import. All three carry { trigger: 'onboarding' | 'trakt_import' }.
  // clicked also carries { target: 'checkout' | 'plans' } (and plan for
  // checkout); dismissed is any close without a click (Not now, Escape, scrim).
  PREMIUM_PROMPT_SHOWN: 'premium_prompt_shown',
  PREMIUM_PROMPT_SUPPRESSED: 'premium_prompt_suppressed',
  PREMIUM_PROMPT_CLICKED: 'premium_prompt_clicked',
  PREMIUM_PROMPT_DISMISSED: 'premium_prompt_dismissed',
  // The signed-in "Go Premium" link (core/goPremiumLink.js) was tapped.
  // Properties: placement ('side_nav' | 'settings' | 'account_menu'), trial (eligible for the
  // 7 days free; the side-nav chip never shows that text).
  PREMIUM_LINK_CLICKED: 'premium_link_clicked',
  // The Tonight picker, Plot's "what should I watch" surface. Fired from
  // useTonightPicker via the onTonightPicker seam. A draw with result_count 0
  // is an empty result; a failed draw is load_failed (resource tonight_picks).
  // "Accepted a pick" is tonight_pick_opened, or watchlist_saved with
  // source 'tonight'.
  TONIGHT_PICKS_DRAWN: 'tonight_picks_drawn',
  TONIGHT_PICK_OPENED: 'tonight_pick_opened',
  TONIGHT_SEARCH_SAVED: 'tonight_search_saved',
  TONIGHT_SAVED_SEARCH_OPENED: 'tonight_saved_search_opened',
  // Describe search: a sentence typed into the iPhone Home describe bar was
  // understood, counted on the account and is being drawn (describeSearch.js).
  // iPhone only since 22 Dec 2026: the web app no longer has it, so web fires
  // none of the tonight_* events. The name predates the search box and is
  // kept so the series does not break. Props: `fields`
  // (which parts of the request the sentence set: type, moods, length, era,
  // score, language, format, where, kids, subject, like), `field_count`,
  // `used_model` (the mood came from the phone's own language model, not the
  // rules), `media_type`, `platform` ('ios'; 'web' only on events from 22 Dec
  // 2026 and earlier), `searches_left` (today's free allowance after this
  // one; null when not limited). `rerun` stopped with the web list of past
  // searches. Never the
  // sentence. One that could not be read is action_failed, action
  // tonight_describe; a failed save of the count is action_failed, action
  // search_request_record. The draw that follows is tonight_picks_drawn.
  TONIGHT_REQUEST_DESCRIBED: 'tonight_request_described',
  WATCH_LINK_CLICKED: 'watch_link_clicked',
  // Continue in the "Leaving Plot for <service>" pop-up an affiliate Where to
  // watch chip opens (core/signupLinks.js, copy/affiliateLeave.js). Properties:
  // signupLinkClickProps.
  SIGNUP_LINK_CLICKED: 'signup_link_clicked',
  // Engagement — the high-value product actions worth naming. Autocapture
  // (web only) backstops the long tail of raw clicks; these are the ones we
  // build funnels and retention analyses on. Props stay minimal + PII-free.
  RECENT_SEARCH_OPENED: 'recent_search_opened',
  // The person cleared their recent searches on Search. No props.
  RECENT_SEARCHES_CLEARED: 'recent_searches_cleared',
  SEARCH_PERFORMED: 'search_performed',
  // A title was opened from the matches the Search page draws when the text
  // reads as a request ("a funny movie under 2 hours"; core/searchMatches.js).
  // Fired from core through onSearchMatchOpened. Properties: tmdb_id,
  // media_type, position (1-based), result_count, used_model (the iPhone's
  // own model answered with a mood). Never the words typed.
  SEARCH_MATCH_OPENED: 'search_match_opened',
  // Search opened by itself on a new account's first visit to the app, with
  // the title they typed into the theplot.tv homepage search bar before
  // signing up. Web only. Props: query_length, opened ('title' when the
  // search had one clear match and that title opened, else 'search'). Never
  // the query.
  SIGNUP_SEARCH_RESUMED: 'signup_search_resumed',
  // Try before sign-up: a visitor adds up to five titles on the theplot.tv
  // homepage, then makes an account to keep them. On for everyone since
  // 2026-12-13. See docs/analytics/README.md.
  // The first two fire from apps/website/js/try-list.js, which cannot import
  // this file and repeats the strings. Props: placement ('hero_search' |
  // 'hero_shelf' | 'tray'), list_count (after the change), media_type (added
  // only), source 'marketing'. "Save my list" itself is the existing marketing
  // save_cta_clicked (placement 'try_list').
  TRY_LIST_TITLE_ADDED: 'try_list_title_added',
  TRY_LIST_TITLE_REMOVED: 'try_list_title_removed',
  // The picks reached the account (web's usePendingPicks), once per list.
  // Props: picked, saved, already_saved, failed (counts). Each new save also
  // fires watchlist_saved with source 'homepage_try'.
  TRY_LIST_SAVED: 'try_list_saved',
  // "Not now, keep browsing" on the signup page. Props: list_count.
  TRY_LIST_SAVE_DISMISSED: 'try_list_save_dismissed',
  TITLE_VIEWED: 'title_viewed',
  DISCOVER_TAB_CHANGED: 'discover_tab_changed',
  // RETIRED 2026-09-27, never emitted since the feed engagement layer was
  // deleted in #532. Kept so a stray call site is a loud reference rather
  // than a silent `undefined` event name (see ACTIVATED).
  FEED_POST_OPENED: 'feed_post_opened',
  RATING_SET: 'rating_set',
  // A written review saved with new text. Props: tmdb_id, media_type,
  // has_rating, length ('short'|'medium'|'long'), edited. Never the text.
  REVIEW_WRITTEN: 'review_written',
  // A private note on a movie or show saved or deleted (usePrivateNotes.js),
  // after the write succeeded. Props: tmdb_id, media_type, action ('saved' |
  // 'deleted'), length ('short'|'medium'|'long', saved only). Never the text.
  PRIVATE_NOTE_SAVED: 'private_note_saved',
  MARKED_WATCHED: 'marked_watched',
  // Series progress. marked_watched covers "logged a title as watched"; these
  // cover the episode-by-episode path through a show, which is where the repeat
  // engagement actually lives. season_watched and series_completed are the
  // bulk actions added in #545.
  EPISODE_WATCHED: 'episode_watched',
  SEASON_WATCHED: 'season_watched',
  SERIES_COMPLETED: 'series_completed',
  // Episode search on the title panel (issue 1445): the person opened a matching
  // episode, which takes them to it in its season. Fired from useEpisodeSearch
  // via the onEpisodeSearch seam. Props: tmdb_id, season, episode, position,
  // result_count, query_length, total_seasons. Never the query text.
  EPISODE_SEARCH_RESULT_OPENED: 'episode_search_result_opened',
  // The title panel showed OMDb's awards line (issue 1273). Once per panel
  // open, only when the title has awards, so its count over title_viewed is
  // the share of title views that had awards. Fired from reportAwardsShown
  // via the onAwardsShown seam. Props: tmdb_id, media_type, won,
  // has_critic_score. Never the awards text.
  TITLE_AWARDS_SHOWN: 'title_awards_shown',
  WATCHING_STARTED: 'watching_started',
  WATCHING_STOPPED: 'watching_stopped',
  // Undo signals. A user unlogging a watch or clearing history is a real
  // action, and without it the watched counts only ever ratchet upwards.
  // episode_unwatched / season_unwatched matter more than they look: progress
  // is one pointer, so un-ticking is the same write as ticking, and until the
  // direction check landed in useWatching.setProgress these fired as
  // episode_watched / season_watched. Undo was counting as engagement.
  EPISODE_UNWATCHED: 'episode_unwatched',
  SEASON_UNWATCHED: 'season_unwatched',
  HISTORY_ENTRY_REMOVED: 'history_entry_removed',
  WATCHLIST_REMOVED: 'watchlist_removed',
  CUSTOM_LIST_CREATED: 'custom_list_created',
  CUSTOM_LIST_DELETED: 'custom_list_deleted',
  COLLECTION_SAVED_AS_LIST: 'collection_saved_as_list',
  CURATED_LIST_SAVED: 'curated_list_saved',
  COLLECTION_VIEWED: 'collection_viewed',
  // A person (cast or crew) opened in the panel from outside a title: search,
  // Home, Your People, the year in History. Not a title, so not TITLE_VIEWED.
  PERSON_VIEWED: 'person_viewed',
  // Putting a title *in* a list is a separate action from making the list, and
  // it's the one that actually indicates the feature is being used.
  LIST_ITEM_ADDED: 'list_item_added',
  LIST_ITEM_REMOVED: 'list_item_removed',
  LIST_VISIBILITY_CHANGED: 'list_visibility_changed',
  // Several titles removed at once from a list page's select mode (web).
  // `count` is how many removals landed, `list_kind` is watchlist / custom /
  // shared (listSelection.js). Fired once, after the removes, and only when at
  // least one succeeded. Each removal still fires its own watchlist_removed or
  // list_item_removed, and a failed one its own action_failed, so this is the
  // "used bulk select" signal, not a removal count to add to those.
  LIST_ITEMS_BULK_REMOVED: 'list_items_bulk_removed',
  // Favourites are their own signal: a favourite is a stronger endorsement than
  // a watchlist save, and the two tables are unrelated. Spelled to match the
  // user_favourites table rather than the useFavorites hook.
  FAVOURITE_ADDED: 'favourite_added',
  FAVOURITE_REMOVED: 'favourite_removed',
  USER_FOLLOWED: 'user_followed',
  // An actor or director followed for alerts about their new work (Premium;
  // usePeopleFollows.js through the onPersonFollow seam).
  PERSON_FOLLOWED: 'person_followed',
  // Moderation. Neither is a Tier 2 activation event: blocking and reporting are
  // things a user does when something has gone wrong, not signs of a healthy
  // library, and counting them as engagement would flatter exactly the weeks
  // that went worst. See docs/analytics/README.md.
  USER_BLOCKED: 'user_blocked',
  USER_UNBLOCKED: 'user_unblocked',
  USER_REPORTED: 'user_reported',
  USER_UNFOLLOWED: 'user_unfollowed',
  // Private profiles gate follows behind an approval. Both outcomes matter:
  // a pile of pending requests that never get approved is a broken loop.
  FOLLOW_REQUEST_APPROVED: 'follow_request_approved',
  FOLLOW_REQUEST_DECLINED: 'follow_request_declined',
  // Imports: fired on both apps via reportImport (importPipeline.js). Before
  // 2026-09-27 mobile fired none of these, and Trakt/Simkl account imports
  // never fired import_completed on either app.
  // A source was picked (onboarding's switching-apps step, the Finishing
  // touches import sheet, or the import page's platform list), before any
  // file or account. `entry` says which surface; the funnel to import_started
  // shows who picked a source and never got as far as uploading.
  IMPORT_SOURCE_SELECTED: 'import_source_selected',
  IMPORT_STARTED: 'import_started',
  IMPORT_COMPLETED: 'import_completed',
  // Carries `reason`, an IMPORT_FAILURE_REASONS slug, never a parser message.
  IMPORT_FAILED: 'import_failed',
  // Letterboxd's export lives on letterboxd.com, so the upload step is easy
  // to leave. Start is import_source_selected, upload is import_started, and
  // completion is import_completed, all with source letterboxd. These two
  // cover the gap: the export link, and leaving or dismissing without a file.
  // `reason` on abandonment is `left` or `dismissed`.
  LETTERBOXD_EXPORT_OPENED: 'letterboxd_export_opened',
  LETTERBOXD_IMPORT_ABANDONED: 'letterboxd_import_abandoned',
  // Home's first-run Finishing touches card.
  // finishing_touches_viewed: the card was on screen (`done_count`, `total`).
  // Once per app session, after the watchlist has loaded.
  // finishing_touch_opened: a step's action was opened (`step`: progress | friends | import | people).
  // finishing_touches_hidden: Dismiss, which hides the card for now (`done_count`). The control is in the
  // header whether the card is expanded or not.
  FINISHING_TOUCHES_VIEWED: 'finishing_touches_viewed',
  FINISHING_TOUCH_OPENED: 'finishing_touch_opened',
  FINISHING_TOUCHES_HIDDEN: 'finishing_touches_hidden',
  // The one card at the top of Home (homeTopCards.js, iPhone Stage B Home).
  // Finishing touches and the first week of Premium send their own events
  // above and below. The cards that had none share this one:
  // { card: 'import' | 'rate_plot' | 'rate_title', action: 'opened' | 'dismissed' }, and the
  // import card adds `state` (running | done | review | failed). `opened` is
  // the card's button: Open Library, Finish matching, Try again, or Rate Plot
  // (the App Store opened). The "How was [title]?" card (rate_title) sends
  // only `dismissed` ("Not now"); its stars are the ordinary rating save and
  // send rating_set. Showing a card sends nothing.
  HOME_CARD_ACTION: 'home_card_action',
  // Stage B Home's "Get set up" card.
  // home_setup_step_completed: a step was finished from the card, after its
  // save succeeded (`step`: services | alerts; services also carries
  // `services_added`). Adding titles is the ordinary watchlist save with
  // source `home_setup`, so it has no event of its own here.
  // home_setup_dismissed: the X on the card (`done_count`).
  HOME_SETUP_STEP_COMPLETED: 'home_setup_step_completed',
  HOME_SETUP_DISMISSED: 'home_setup_dismissed',
  // A hint on Home (appHints.js): its action worked, after the screen opened or
  // the save succeeded (`hint`: make-plot-yours | search | describe-search |
  // import | rate | library | reminders; `platform`: web | ios). Fired from
  // core reportHintUsed through config onAppHintUsed. Putting a hint away
  // fires nothing.
  APP_HINT_USED: 'app_hint_used',
  // For You, the one-pick-at-a-time feed (issue #1872).
  // Fired from useForYou.js so web and iPhone count the same action once.
  // Saving a pick is watchlist_saved with source `for_you`, and "Seen it" is
  // the ordinary history write, so neither has an event of its own here.
  // for_you_viewed: the feed showed its first pick (`personal`: that pick came
  //   from the viewer's own titles, `count`). Once per app session.
  // for_you_dismissed: "Not for me" (`media_type`, `kind`, `reason_type`).
  // for_you_less_asked: a reason chip under Not for me (`ask`: genre | kind).
  // for_you_premium_control_opened: retired 22 Dec 2026 with the locked
  //   Premium chips it counted (they were never built). Older events only.
  // for_you_filter_changed: a chip was chosen (`filter`: all | new | movie |
  //   tv | anime | book | game). Since 24 Dec 2026, when New Releases became
  //   the New chip. Not sent for the chip a link opened with.
  FOR_YOU_VIEWED: 'for_you_viewed',
  FOR_YOU_FILTER_CHANGED: 'for_you_filter_changed',
  // Pull down on For You for new picks (iPhone). { filter, passed: how many picks were shown before it }.
  FOR_YOU_REFRESHED: 'for_you_refreshed',
  // A For You pick's trailer started playing on its card (iPhone). { media_type }. Once per pick shown.
  FOR_YOU_TRAILER_PLAYED: 'for_you_trailer_played',
  FOR_YOU_DISMISSED: 'for_you_dismissed',
  FOR_YOU_LESS_ASKED: 'for_you_less_asked',
  FOR_YOU_PREMIUM_CONTROL_OPENED: 'for_you_premium_control_opened',
  // Home's card for a new Premium member ("Your first week of Premium").
  // started: the person came back from a successful checkout and the week
  // was switched on for this browser. Once per account per browser; not sent
  // for a plan change during a running week, or when storage is unavailable.
  // Mobile sends it when the phone sees a Free account turn Premium
  // (premiumFirstWeekShouldStart), once per account per phone.
  // Then the same three as Finishing touches: viewed once per session
  // (`done_count`, `total`), a step's button (`step`), and Dismiss
  // (`done_count`).
  PREMIUM_FIRST_WEEK_STARTED: 'premium_first_week_started',
  PREMIUM_FIRST_WEEK_VIEWED: 'premium_first_week_viewed',
  PREMIUM_FIRST_WEEK_OPENED: 'premium_first_week_opened',
  PREMIUM_FIRST_WEEK_HIDDEN: 'premium_first_week_hidden',
  // My Lists: the viewer folded a section, opened one, moved one, or reset
  // the order. `action` (collapse | expand | reorder | reset), `section`.
  MY_LISTS_LAYOUT_CHANGED: 'my_lists_layout_changed',
  // Custom artwork (Premium): a different poster, backdrop, logo, season
  // poster or person photo was chosen for a title, or put back to the default.
  // Fired from useUserArtwork.jsx after the save lands, so web and iPhone
  // count it once. { action: 'chosen' | 'reset', kind, subject_type }.
  // Customize Home and pinned shelves need no event of their own: each change
  // is a profile save, which sends profile_updated with fields ['home_layout'].
  ARTWORK_CHANGED: 'artwork_changed',
  // The Saved to watch rail on Home. Once per app session, when it is on
  // screen. `item_count`, `first_run` (true while the rail leads Home).
  SAVED_TO_WATCH_VIEWED: 'saved_to_watch_viewed',
  // Home's recommendation shelves (recommendations.js). Once per app session
  // per shelf, when it has titles. `shelf` ('because' / 'for_you'),
  // `item_count`. On web, opening a title from one is title_viewed with
  // source 'because_you_watched' or 'recommended_for_you'.
  RECOMMENDATIONS_VIEWED: 'recommendations_viewed',
  // Home's "Nothing coming up yet" card: "Pick something for me" was pressed,
  // which opens Decide (/tonight). Web only: mobile Home has no such card.
  // No properties. The pick itself is tonight_picks_drawn.
  HOME_PICK_FOR_TONIGHT_CLICKED: 'home_pick_for_tonight_clicked',
  // Stage B Home's calendar: an empty day's "Add a
  // release" card was tapped and the list of what is coming out that day
  // loaded (releasesOnDate.js, so web and iPhone count it once). `result_count`
  // is how many titles it showed (0 means "Nothing big is out that day").
  // Saving one from the list is watchlist_saved with source `home_calendar_day`.
  // A list that fails to load is load_failed with resource `calendar_day`,
  // not this event.
  HOME_CALENDAR_DAY_OPENED: 'home_calendar_day_opened',
  // Marketing email consent. `source` distinguishes the Settings toggle from the
  // in-app prompt so we can tell which surface actually earns opt-ins.
  MARKETING_EMAILS_OPTED_IN: 'marketing_emails_opted_in',
  MARKETING_EMAILS_OPTED_OUT: 'marketing_emails_opted_out',
  // Tips and updates by email (the lifecycle emails), saved on or off.
  // `enabled` true/false; `source` settings or signup. Fired from
  // lifecycleEmailsStore.js through the onLifecycleEmailsChange seam.
  LIFECYCLE_EMAILS_CHANGED: 'lifecycle_emails_changed',
  // RETIRED 2026-09-27, never emitted since DigestNudge was deleted in #465.
  // Kept for the same reason as FEED_POST_OPENED.
  DIGEST_PROMPT_VIEWED: 'digest_prompt_viewed',
  DIGEST_PROMPT_DISMISSED: 'digest_prompt_dismissed',
  // Settings / account actions
  FEEDBACK_SUBMITTED: 'feedback_submitted',
  ACCOUNT_DELETED: 'account_deleted',
  // The delete-account request was sent (before the response). Pairs with
  // account_deleted (success) and account_delete_failed (failure) so the
  // reliability gate can count 10-of-10 completions.
  ACCOUNT_DELETE_STARTED: 'account_delete_started',
  // The delete-account request failed. { reason: 'network' | 'auth' |
  // 'http_error', status? }. status is present for 'auth' (401/403) and
  // 'http_error'. The raw error message is never sent. action_failed with
  // action account_delete also fires on the same failure.
  ACCOUNT_DELETE_FAILED: 'account_delete_failed',
  DATA_EXPORTED: 'data_exported',
  CALENDAR_FEED_GENERATED: 'calendar_feed_generated',
  // The title panel's foot bar (Thoughts? / Watched it?) was folded or opened
  // from its head line. `folded`: the new state; `watched`: the title's state.
  TITLE_FOOT_BAR_FOLDED: 'title_foot_bar_folded',
  // The title panel's Episode alerts switch for one show (`on`: the new state).
  EPISODE_ALERTS_TOGGLED: 'episode_alerts_toggled',
  // Settings' Episode alerts switches for every show, after the write lands.
  // `setting`: in_app or phone; `on`: the new state.
  EPISODE_ALERT_SETTING_CHANGED: 'episode_alert_setting_changed',
  // Where to watch, when a film has no offer in the viewer's region and they
  // ask to be told. Fired after the watchlist save (if it was not already
  // there) and the mute clear both land. `added_to_watchlist` is true when
  // this tap is what saved it. TV never fires this: there is no TV alert.
  STREAMING_ARRIVAL_REQUESTED: 'streaming_arrival_requested',
  // Add to calendar from the title panel: `action` is subscribe (link copied),
  // subscribe_setup (sent to Settings), upgrade (Free) or download (.ics).
  TITLE_CALENDAR_ACTION: 'title_calendar_action',
  WATCHLIST_CLEARED: 'watchlist_cleared',
  HISTORY_CLEARED: 'history_cleared',
  PROFILE_VISIBILITY_CHANGED: 'profile_visibility_changed',
  // Which profile fields people actually fill in. Props carry the field names
  // that changed, never the values — bios and links are user content.
  PROFILE_UPDATED: 'profile_updated',
  // A user-initiated write that failed: save, edit, rate, review, list
  // create/rename/delete, follow, block, … One name for all of them; the
  // `action` prop (FAILED_ACTIONS in actionFailures.js) says which. Carries
  // `error_kind` and the SQLSTATE/PostgREST `error_code`, never the message.
  // Fired from core's canonical mutation sites via the onActionFailed seam, so
  // every surface on both apps is covered once. Not Tier 1 or Tier 2.
  ACTION_FAILED: 'action_failed',
  // A library read that failed (watchlist, history, custom lists, series
  // progress, favourites). `resource` says which. Separate from action_failed
  // so a failed page load never counts as a failed user action.
  LOAD_FAILED: 'load_failed',
  // The undo toast reversed a removal. `action` is an UNDO_ACTIONS value
  // (undo.js), plus `count` and `elapsed_ms`. The restore fires nothing else,
  // so it never counts as a save. Tier 1 at most, never Tier 2.
  ACTION_UNDONE: 'action_undone',
  // Integrations
  PLEX_CONNECTED: 'plex_connected',
  PLEX_SYNCED: 'plex_synced',
  // Clicking "connect" only opens Trakt's own authorize page — plenty of people
  // stop there. trakt_connect_started is that click; trakt_connected is fired
  // after the token exchange actually succeeds, so the two together give a real
  // connect funnel instead of one number that overstates connections.
  TRAKT_CONNECT_STARTED: 'trakt_connect_started',
  TRAKT_CONNECTED: 'trakt_connected',
  TRAKT_SYNCED: 'trakt_synced',
  SIMKL_CONNECT_STARTED: 'simkl_connect_started',
  SIMKL_CONNECTED: 'simkl_connected',
  SIMKL_SYNCED: 'simkl_synced',
  // One name for both providers, distinguished by a `provider` prop: churn off
  // an integration is the same question whichever one it was.
  INTEGRATION_DISCONNECTED: 'integration_disconnected',
  // Mobile only: a Keychain/Keystore read or write failed.
  // { operation: 'read' | 'write', code } where code is a short sanitized
  // slug (never the message text or the stored value). Wired into the
  // SecureStore catch blocks in apps/mobile/lib/secureStorage.ts.
  KEYCHAIN_ERROR: 'keychain_error',
});

// Shared so both apps attach identical PostHog person props after loading a
// profile. See setPersonProps in apps/web/src/lib/analytics.js and
// apps/mobile/lib/analytics.ts. premium_status mirrors is_premium directly,
// since premium genuinely does lapse.
/**
 * @param {{ is_premium?: boolean } | null | undefined} profile
 */
export function personPropsFromProfile(profile) {
  const premium = !!profile?.is_premium;
  return {
    is_premium: premium,
    premium_status: premium ? 'active' : 'inactive',
  };
}
