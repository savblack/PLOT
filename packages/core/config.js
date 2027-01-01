// Platform-agnostic runtime config for the shared core.
//
// The core layer (api/, domain/, data hooks, utils) must never read
// `import.meta.env` (web/Vite) or `process.env` (mobile/Expo) directly — those
// are platform-specific and are the single biggest source of web↔mobile drift.
// Instead, each app calls `configure()` exactly once at startup with values
// pulled from its own environment, and core modules read them via `getConfig()`.
//
//   web    (src/main.jsx):      configure({ supabaseUrl: import.meta.env.VITE_SUPABASE_URL, ... })
//   mobile (app root layout):   configure({ supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL, ... })
//
// This file is intended to be shared byte-identically between both repos.

/**
 * @typedef {Object} PlotCoreConfig
 * @property {string} supabaseUrl
 * @property {string} supabaseAnonKey
 * @property {string} tmdbProxyUrl
 * @property {string} criticScoreUrl Server-side OMDb-backed critic score resolver.
 * @property {string} traktClientId
 * @property {boolean} [trackingJobsEnabled] Enable only after worker pilots and migrations.
 * @property {{ isVisible: () => boolean, subscribe: (listener: () => void) => (() => void) }} [appVisibility]
 *   Platform seam — whether the app is on screen, and a way to hear it change
 *   (see appVisibility.js). Web needs none: the browser's document is read when
 *   this is unset. React Native has no document, so mobile passes AppState here.
 * @property {() => { platform: 'web' | 'ios', deviceClass?: 'desktop' | 'phone' | 'tablet' | null, os?: string | null, browser?: string | null, appVersion?: string | null }} [clientInfo]
 *   Platform seam: which app this is and what kind of device it is on. Read
 *   when feedback or a report is sent (clientContext.js), so the owner can see
 *   where it came from without the person being asked. Family names only: no
 *   device model, no raw User-Agent.
 * @property {boolean} [importAnnotationsEnabled] Enable only after annotation storage and review are verified.
 * @property {boolean} [tvTimeImportEnabled] Both apps and the import-worker turn this on unless their
 *   own setting is 'false'. It also needs importEventsEnabled. Verified against sample files only.
 * @property {boolean} [importEventsEnabled] Enable only after the event import migrations are installed.
 * @property {boolean} [importActsForUser] Set only by the import-worker edge function, which is the
 *   service role and has no session: import saves then name the account explicitly (importRpc.js).
 *   Neither app sets it.
 * @property {string} simklClientId
 * @property {boolean} isDev
 * @property {Record<string, any>} [supabaseClientOptions] Optional createClient()
 *   options. Web leaves this undefined (default localStorage session); mobile
 *   injects `{ auth: { storage: AsyncStorage, … } }` so Supabase persists the
 *   session via AsyncStorage. This is the storage seam.
 * @property {{
 *   getItem: (key: string) => string | null | Promise<string | null>,
 *   setItem: (key: string, value: string) => unknown,
 *   removeItem: (key: string) => unknown,
 *   keys: () => string[] | Promise<string[]>,
 * }} [snapshotStorage] Where the last copy of a person's library is kept on
 *   their device, so a screen can draw before its fetch returns
 *   (deviceSnapshot.js). Web passes localStorage, which answers at once;
 *   mobile passes AsyncStorage and hydrates at start-up. `setItem` throws,
 *   rejects or returns false when the value could not be stored. Unset (tests,
 *   the import worker): nothing is kept. No entry in the defaults below, for
 *   the reason given at onAppHintUsed: absent reads as undefined.
 * @property {any} [supabaseClient] Optional pre-built client, used *instead of*
 *   calling createClient. Neither app sets this: it is the seam that lets tests
 *   drive core's data functions and hooks against an in-memory adapter
 *   (tests/support/inMemorySupabase.js) rather than a live Postgres. Before it
 *   existed, every module that touched the client was unreachable from a test,
 *   which is why ~1,400 lines of hook logic had no coverage.
 * @property {{amazonTags?: Record<string, string>, appleToken?: string}} [affiliate]
 *   Affiliate parameters for outbound watch links (core/watchLinks.js).
 *   amazonTags is keyed by region code (AU, US, GB, …). Absent values degrade
 *   links to plain search URLs — safe before any affiliate-program approval.
 * @property {(payload: { tmdb_id: number, media_type: string, source: string }) => void} [onWatchlistSave]
 *   Optional analytics hook fired once per genuinely new watchlist add, from any
 *   surface (in-app tap, /save deep link, …). This is the seam that lets the
 *   platform-agnostic core report a save without importing an analytics SDK — web
 *   wires it to PostHog (watchlist_saved + first_save activation) in main.jsx;
 *   mobile may leave it undefined until it wires its own analytics.
 * @property {(payload: { tmdb_id: number, media_type: string, source: string }) => void} [onWatchlistRemove]
 *   Analytics seam — fired when an item is removed from the watchlist. Same
 *   pattern / same rationale as onWatchlistSave.
 * @property {(payload: { tmdb_id: number, media_type: string }) => void} [onWatched]
 *   Analytics seam — fired when an item is logged as watched.
 * @property {(payload: { tmdb_id: number, media_type: string, value: number }) => void} [onRating]
 *   Analytics seam — fired when a rating is set on a title (on watched-log or edit).
 * @property {(payload: { target_user_id: string, following: boolean }) => void} [onFollow]
 *   Analytics seam — fired on follow (following:true) / unfollow (following:false).
 * @property {(payload: { tmdb_person_id: number }) => void} [onPersonFollow]
 *   Analytics seam — fired once an actor or director was followed (a new
 *   person_alerts row; not a repeat tap, not the Premium refusal). Unfollowing
 *   fires nothing; a failed follow or unfollow sends action_failed.
 * @property {(payload: { list_id: string, action: 'created' | 'deleted', smart?: { smart: true, source: string, media_type: string, genre_count: number, only_services: boolean } }) => void} [onCustomListChange]
 *   Analytics seam — fired when a custom list is created or deleted. `smart` is
 *   set when a smart list is created: the shape of its rules, no genre ids.
 * @property {(payload: { list_id: string, tmdb_id: number, media_type: string, action: 'added' | 'removed' }) => void} [onCustomListItemChange]
 *   Analytics seam — fired when a title is added to or removed from a custom list.
 * @property {(payload: { list_id: string, visibility: 'private' | 'followers' | 'public' | 'link', is_public: boolean }) => void} [onCustomListVisibility]
 *   Analytics seam — fired when a custom list's visibility changes. is_public is
 *   kept for dashboards built before visibility existed (true for public/link).
 * @property {(payload: { source_id: string, tmdb_id: number, media_type: string, saved: boolean }) => void} [onNewsSave]
 *   Analytics seam: fired when a news story is saved to the reading list (saved:true)
 *   or taken off it (false), after the server kept the change.
 * @property {(payload: { tmdb_id: number, media_type: string, favourited: boolean }) => void} [onFavourite]
 *   Analytics seam — fired on favourite (favourited:true) / unfavourite (false).
 * @property {(payload: { target_user_id: string, approved: boolean }) => void} [onFollowRequestDecision]
 *   Analytics seam — fired when an incoming follow request is approved or declined.
 * @property {(payload: { blocked: boolean }) => void} [onBlock]
 *   Analytics seam — fired on block (blocked:true) / unblock (blocked:false).
 *   Deliberately carries no user id: PostHog is not where a moderation trail
 *   belongs, and neither party consented to being counted there.
 * @property {(payload: { kind: string, status: string, source: string, via?: 'note' }) => void} [onMediaItemSave]
 * @property {(payload: { change: string, source: string, kind?: string, status?: string }) => void} [onMediaItemUpdate]
 *   Analytics seam — fired once when a book, audiobook or game is saved to the
 *   library for the first time (not when its status changes later).
 * @property {(payload: { from_kind: string, to_kind: string }) => void} [onAlsoAsOpen]
 *   Analytics seam — fired once when a person presses an "Also as" link.
 * @property {(payload: { hint: string, platform: 'web' | 'ios' }) => void} [onAppHintUsed]
 *   Analytics seam — fired once a Home hint's action has worked (appHints.js
 *   reportHintUsed): the screen it opens opened, or its save succeeded. No
 *   entry in the defaults below on purpose: they are bundled into the import
 *   engine (supabase/functions/_shared), so a key there would redeploy edge
 *   functions for a web and iPhone seam. Absent reads as undefined.
 * @property {(payload: { type: string, changed: boolean }) => void} [onFreeTypeChosen]
 *   Analytics seam — fired once the one free type a person picked has been
 *   saved (not when the same choice is confirmed again). `changed` is true
 *   when it replaced an earlier choice.
 * @property {(payload: { reason: string, surface: string }) => void} [onReport]
 *   Analytics seam — fired when a report is submitted. Reason and surface only,
 *   for the same reason: enough to see which surfaces need attention, not who.
 * @property {(payload: { tmdb_id: number, media_type: string }) => void} [onHistoryRemove]
 *   Analytics seam — fired when a logged watch is removed from history. The
 *   undo half of onWatched; without it, watched counts only ever go up.
 * @property {(payload: { tmdb_id: number, action: 'started' | 'stopped' | 'episode' | 'season' | 'completed' | 'episode_undone' | 'season_undone', season?: number, episode?: number, source?: string }) => void} [onWatchProgress]
 *   Analytics seam — fired as a user moves through a series: started/stopped
 *   tracking it, ticked off an episode, or bulk-marked a season or the whole
 *   run (the #545 actions), or moved the pointer BACKWARDS (the *_undone
 *   actions, i.e. un-ticking an episode or un-marking a season). Series only;
 *   movies go through onWatched.
 * @property {(payload: { fields: string[] }) => void} [onProfileUpdate]
 *   Analytics seam — fired when a profile is edited. Carries the *names* of the
 *   changed fields only, never the values: bios, links and display names are
 *   user content and must not reach analytics.
 * @property {(payload: { action: string, error_kind: string, error_code?: string, http_status?: number, tmdb_id?: number, media_type?: string, list_id?: string, fields?: string[], progress_action?: string }) => void} [onActionFailed]
 *   Analytics seam — fired when a user-initiated write fails (save, edit,
 *   rate, review, list create/delete, …), from the same canonical sites as the
 *   success seams above. Built by reportActionFailure in actionFailures.js,
 *   which carries the error's code and a coarse kind but never its message:
 *   Postgres puts row values there.
 * @property {(payload: { tmdb_id: number, media_type: string, has_rating: boolean, length: 'short' | 'medium' | 'long', edited: boolean }) => void} [onReview]
 *   Analytics seam — fired when a written review (a history note) is saved
 *   with new text, from useHistory's two write paths. Carries a length bucket,
 *   never the text: reviews are user content.
 * @property {(payload: { tmdb_id: number, media_type: string, action: 'saved' | 'deleted', length?: 'short' | 'medium' | 'long' }) => void} [onPrivateNote]
 *   Analytics seam — fired when a private note on a movie or show is saved or
 *   deleted, from usePrivateNotes' one write path. A length bucket, never the
 *   text: a private note is the most private thing an account holds.
 * @property {(payload: { action: 'drawn' | 'opened' | 'search_saved' | 'saved_search_opened' | 'described', fields?: string[], field_count?: number, used_model?: boolean, platform?: 'ios', searches_left?: number | null, mode?: string, media_type?: string, result_count?: number, reroll?: boolean, only_watchlist?: boolean, only_services?: boolean, genre_count?: number, min_score?: number|null, max_minutes?: number|null, era?: string, tmdb_id?: number, position?: number }) => void} [onTonightPicker]
 *   Analytics seam — the Tonight picker, from useTonightPicker: a draw (first
 *   spin or reroll; result_count 0 is an empty result), a pick opened, and
 *   saved searches. Picker settings are reported as shapes (counts, booleans),
 *   not the genre ids themselves.
 * @property {() => void} [onRecentSearchOpened]
 * @property {() => void} [onRecentSearchesCleared]
 * @property {(payload: { tmdb_id: number, media_type: string, position?: number, result_count: number, used_model: boolean }) => void} [onSearchMatchOpened]
 *   Analytics seam — a title was opened from the matches Search draws when
 *   the text reads as a request (searchMatches.js). `used_model`: the phone's model answered with a mood for it (iPhone only). Never the words typed.
 * @property {(payload: { tmdb_id: number | null, season: number, episode: number, position: number, result_count: number, query_length: number, total_seasons: number }) => void} [onEpisodeSearch]
 *   Analytics seam — fired from useEpisodeSearch when a person opens an
 *   episode they found by title. Carries the query's length, never its text.
 * @property {(payload: { tmdb_id: number | null, media_type: string | null, won: boolean, has_critic_score: boolean }) => void} [onAwardsShown]
 *   Analytics seam — fired from reportAwardsShown when a title panel shows
 *   the awards row. Shapes only, never the awards text.
 * @property {(payload: { stage: 'selected' | 'started' | 'completed' | 'failed' | 'export_opened' | 'abandoned', source: string, count?: number, failed_count?: number, reason?: string, entry?: string, error_kind?: string, error_code?: string, http_status?: number, job_id?: string }) => void} [onImport]
 *   Analytics seam — a history import's lifecycle, via reportImport in
 *   importPipeline.js. `reason` is an IMPORT_FAILURE_REASONS slug, never the
 *   parser's message (it can quote file contents).
 * @property {(payload: { action: string, count: number, elapsed_ms: number }) => void} [onUndo]
 *   Analytics seam — fired when the undo toast reverses a removal (undo.js).
 *   The revert writes tables directly and fires no success seam, so an undone
 *   removal never counts as a new save: this is the only event it produces.
 * @property {(payload: { resource: string, error_kind: string, error_code?: string, http_status?: number }) => void} [onLoadFailed]
 *   Analytics seam — fired when a library read (watchlist, history, custom
 *   lists, series progress, favourites) fails. Kept apart from onActionFailed
 *   so failed reads never skew a failed-write rate. See reportLoadFailure.
 * @property {(payload: { enabled: boolean, source: 'settings' | 'signup' }) => void} [onLifecycleEmailsChange]
 *   Analytics seam — fired from lifecycleEmailsStore.js once "Tips and updates by
 *   email" was saved on or off: the Settings switch, or a sign-up refusal made
 *   before Google or Apple sign-in. A refusal sent with an email sign-up is
 *   saved by the database, not the app, and fires nothing. No entry in the
 *   defaults below, for the same reason as onAppHintUsed.
 * @property {(payload: { action: 'chosen' | 'reset', kind: string, subject_type: string }) => void} [onArtworkChange]
 *   Analytics seam — fired from useUserArtwork.jsx after a custom artwork
 *   choice is saved or put back to the default. Never the file path.
 * @property {() => void} [onDeleteAccountStarted]
 *   Analytics seam — fired before the delete-account request is sent.
 * @property {(payload: { reason: string, status?: number }) => void} [onDeleteAccountFailed]
 *   Analytics seam — fired when the delete-account request fails.
 */

/** @type {PlotCoreConfig} */
const defaults = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  tmdbProxyUrl: '',
  criticScoreUrl: '',
  traktClientId: '',
  simklClientId: '',
  isDev: false,
  importAnnotationsEnabled: false,
  tvTimeImportEnabled: false,
  importEventsEnabled: false,
  importActsForUser: false,
  trackingJobsEnabled: false,
  supabaseClientOptions: undefined,
  supabaseClient: undefined,
  affiliate: undefined,
  onWatchlistSave: undefined,
  onWatchlistRemove: undefined,
  onWatched: undefined,
  onRating: undefined,
  onFollow: undefined,
  onPersonFollow: undefined,
  onCustomListChange: undefined,
  onCustomListItemChange: undefined,
  onCustomListVisibility: undefined,
  onFavourite: undefined,
  onNewsSave: undefined,
  onFollowRequestDecision: undefined,
  onHistoryRemove: undefined,
  onWatchProgress: undefined,
  onProfileUpdate: undefined,
  onActionFailed: undefined,
  onMediaItemSave: undefined,
  onMediaItemUpdate: undefined,
  onAlsoAsOpen: undefined,
  onFreeTypeChosen: undefined,
  onLoadFailed: undefined,
  onReview: undefined,
  onPrivateNote: undefined,
  onTonightPicker: undefined,
  onRecentSearchOpened: undefined,
  onRecentSearchesCleared: undefined,
  onSearchMatchOpened: undefined,
  onEpisodeSearch: undefined,
  onAwardsShown: undefined,
  onImport: undefined,
  onUndo: undefined,
  onArtworkChange: undefined,
};

let config = { ...defaults };

/**
 * Merge platform config into the shared store. Call once at app startup,
 * before any core module makes a network/auth call.
 * @param {Partial<PlotCoreConfig>} next
 * @returns {PlotCoreConfig} the resolved config
 */
export function configure(next = {}) {
  config = { ...config, ...next };
  return config;
}

/**
 * Read the current resolved config.
 * @returns {PlotCoreConfig}
 */
export function getConfig() {
  return config;
}
