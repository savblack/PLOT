/* Reporting a write that failed.
 *
 * Every success seam in config.js (onWatchlistSave, onRating, …) fires from the
 * one canonical mutation site for its action. This is the other half: the same
 * sites call reportActionFailure() on their error branch, so a failed save,
 * edit or delete is counted once, from any surface, on either app.
 *
 * Until this existed a failed write was a console.error and, at most, an inline
 * "Could not save" message. Nothing reached PostHog, which is how marking a
 * title watched stayed broken from 2026-07-25 to 2026-08-03 (every `history`
 * write raised 42P10) without anything noticing. That outage would read here as
 * a wall of `action_failed` with action `mark_watched`, error_kind `schema`.
 *
 * One event with an `action` property rather than a `*_failed` name per action:
 * a single insight broken down by `action` answers "what is failing", and a new
 * action is a new constant below, not a new event to remember to chart.
 *
 * The payload never carries the error's message, details or hint. Postgres puts
 * row values in them ("Key (user_id, tmdb_id)=(…) already exists"), which makes
 * them user data. Only the SQLSTATE / PostgREST code and the HTTP status go
 * out, plus `error_kind`, a coarse bucket derived from them here.
 */
import { getConfig } from './config.js';
import { AUTH_TIMEOUT_MESSAGE } from './authTimeout.js';
import { emit, NOTICE_EVENT } from './events.js';
import { FREE_PLAN } from './copy/freePlan.js';

/** The actions a failure can be reported for. Add here, never inline. */
export const FAILED_ACTIONS = Object.freeze({
  WATCHLIST_SAVE:          'watchlist_save',
  WATCHLIST_REMOVE:        'watchlist_remove',
  WATCHLIST_CLEAR:         'watchlist_clear',
  MARK_WATCHED:            'mark_watched',
  RATING_SET:              'rating_set',
  REVIEW_SAVE:             'review_save',
  REVIEW_CLEAR:            'review_clear',
  PRIVATE_NOTE_SAVE:       'private_note_save',
  HISTORY_UPDATE:          'history_update',
  HISTORY_REMOVE:          'history_remove',
  HISTORY_CLEAR:           'history_clear',
  FAVOURITE_ADD:           'favourite_add',
  FAVOURITE_REMOVE:        'favourite_remove',
  CUSTOM_LIST_CREATE:      'custom_list_create',
  CUSTOM_LIST_RENAME:      'custom_list_rename',
  CUSTOM_LIST_DELETE:      'custom_list_delete',
  CUSTOM_LIST_VISIBILITY:  'custom_list_visibility',
  SMART_LIST_UPDATE:       'smart_list_update',
  LIST_ITEM_ADD:           'list_item_add',
  LIST_ITEM_REMOVE:        'list_item_remove',
  WATCH_PROGRESS:          'watch_progress',
  // Saving a book, audiobook or game to the library (mediaLibrary.js).
  MEDIA_ITEM_SAVE:         'media_item_save',
  // Changing its progress, rating or note, and taking it out of the library.
  MEDIA_ITEM_UPDATE:       'media_item_update',
  MEDIA_ITEM_REMOVE:       'media_item_remove',
  // Picking the one type to keep tracking for free (freeType.js).
  FREE_TYPE_CHOOSE:        'free_type_choose',
  PROFILE_UPDATE:          'profile_update',
  // "Turn on alerts" on Stage B Home's Get set up card (useHomeSetupAlerts.js).
  HOME_SETUP_ALERTS:       'home_setup_alerts',
  // Saving a news story to the reading list, and taking it off (useReadingList.js).
  NEWS_POST_SAVE:          'news_post_save',
  NEWS_POST_UNSAVE:        'news_post_unsave',
  FOLLOW:                  'follow',
  // Following or unfollowing an actor or director (usePeopleFollows.js).
  // The Premium refusal is not a failure: it opens the upgrade sheet.
  PERSON_FOLLOW:           'person_follow',
  PERSON_UNFOLLOW:         'person_unfollow',
  UNFOLLOW:                'unfollow',
  FOLLOW_REQUEST_DECISION: 'follow_request_decision',
  WATCHLIST_SHARE:         'watchlist_share',
  BLOCK:                   'block',
  UNBLOCK:                 'unblock',
  REPORT:                  'report',
  // A sentence typed into the search box that could not be turned into a
  // request (describeSearch.js). Not a write, but it is the person's action
  // failing: `error_kind` no_data, `platform`, and nothing about the sentence.
  TONIGHT_DESCRIBE:        'tonight_describe',
  // Counting a typed search on the account failed (record_search_request,
  // describeSearch.js). The search itself still ran. Carries `platform`.
  RECENT_SEARCH_OPEN:      'recent_search_open',
  SEARCH_REQUEST_RECORD:   'search_request_record',
  // Reverting an earlier removal from the undo toast (undo.js).
  UNDO:                    'undo',
  // Deleting the account failed (deleteAccount.js): the request never reached
  // the edge function (`network`), or the function answered with an error.
  ACCOUNT_DELETE:               'account_delete',
  // Auth emails that are not a sign-in or a signup, so they stay out of
  // login_submit_failed / signup_submit_failed and those funnels' rates.
  // The "Send reset link" request (success: password_reset_requested).
  PASSWORD_RESET_REQUEST:       'password_reset_request',
  // "resend" on the check-your-inbox screen after signup, through GoTrue or
  // signup-bypass (`source: 'signup_bypass'`).
  CONFIRMATION_RESEND:          'confirmation_resend',
  // The Confirm button on /newsletter/confirm (double opt-in for the digest).
  // Only unexpected failures: an unknown, used or expired link is a page state.
  NEWSLETTER_CONFIRM:           'newsletter_confirm',
  // "Sync now" on a connected account failed (traktSync.js). `source` names
  // the account (`trakt`); the success event is that account's *_synced.
  INTEGRATION_SYNC:             'integration_sync',
});

/**
 * The library reads a load failure can be reported for. Reads get their own
 * event (load_failed) rather than sharing action_failed: a page that fails to
 * load is not a failed user action, and mixing the two would skew any rate of
 * action_failed against its matching success event.
 */
export const FAILED_LOADS = Object.freeze({
  WATCHLIST:    'watchlist',
  CUSTOM_LISTS: 'custom_lists',
  HISTORY:      'history',
  WATCHING:     'watching',
  FAVOURITES:   'favourites',
  MEDIA_LIBRARY: 'media_library',
  // One book or game's own page (mediaLibrary.js, loadCatalogItem).
  MEDIA_ITEM: 'media_item',
  // The type a free account keeps (freeType.js, loadFreeType).
  FREE_TYPE: 'free_type',
  TONIGHT_PICKS: 'tonight_picks',
  SMART_LIST:   'smart_list',
  ONBOARDING_SERVICES: 'onboarding_services',
  // Step 1's trending grid and its search (onboardingSeed.js).
  ONBOARDING_TRENDING: 'onboarding_trending',
  ONBOARDING_SEARCH: 'onboarding_search',
  // Seasons the episode title search could not load (episodeSearch.js).
  EPISODE_SEARCH: 'episode_search',
  // What is coming out on one empty Home calendar day (releasesOnDate.js).
  CALENDAR_DAY: 'calendar_day',
  // The critic-score lookup (Rotten Tomatoes % and OMDb awards) failed
  // (reviews.js). The panel hides both rows rather than erroring.
  CRITIC_SCORE: 'critic_score',
  // The Settings "Tips and updates" switch could not be read
  // (lifecycleEmailsStore.js). The row stays hidden rather than guess.
  LIFECYCLE_EMAILS: 'lifecycle_emails',
});

/**
 * @typedef {'network' | 'auth' | 'permission' | 'conflict' | 'constraint' | 'not_found'
 *   | 'schema' | 'timeout' | 'server' | 'no_data' | 'client_state' | 'unknown'} FailureKind
 */

const SQLSTATE = /^[0-9A-Z]{5}$/;
const POSTGREST = /^PGRST\d+$/;

/**
 * Bucket a Supabase / PostgREST error into a coarse, PII-free kind.
 *
 * `null` means the call returned neither an error nor a row. That is a failure
 * in its own right: an update whose filter RLS narrowed to zero rows does
 * exactly this, and it is invisible to anything that only checks `error`.
 *
 * @param {any} error
 * @returns {FailureKind}
 */
export function classifyFailure(error) {
  if (!error) return 'no_data';
  const code = typeof error.code === 'string' ? error.code : '';
  const status = Number(error.status) || 0;
  // Read only to classify; the message itself is never sent (see above).
  const message = String(error.message || '');

  if (code === 'PGRST301' || code === 'PGRST302' || status === 401 || /jwt/i.test(message)) return 'auth';
  if (code === '42501' || status === 403) return 'permission';
  if (code === '23505' || status === 409) return 'conflict';
  if (code.startsWith('23')) return 'constraint';
  if (code === 'PGRST116' || status === 404) return 'not_found';
  if (code === '57014') return 'timeout';
  // withAuthTimeout gave up waiting (authTimeout.js).
  if (message === AUTH_TIMEOUT_MESSAGE) return 'timeout';
  // Undefined column/table/constraint and friends: the database and the client
  // disagree about the schema. The 42P10 outage was this class.
  if (code.startsWith('42') || code === 'PGRST204' || code === 'PGRST205') return 'schema';
  if (status >= 500 || code.startsWith('P0') || code.startsWith('XX')) return 'server';
  // supabase-js reports a failed fetch as an error whose message is the
  // TypeError's, with no code and no status.
  if (!code && !status && /fetch|network|load failed/i.test(message)) return 'network';
  return 'unknown';
}

/**
 * @param {any} error
 * @returns {{ error_code?: string, http_status?: number }}
 */
export function errorIdentity(error) {
  const out = {};
  const code = typeof error?.code === 'string' ? error.code : '';
  if (SQLSTATE.test(code) || POSTGREST.test(code)) out.error_code = code;
  const status = Number(error?.status);
  if (Number.isInteger(status) && status > 0) out.http_status = status;
  return out;
}

/**
 * Whether a failed save was the database refusing a read-only part of a free
 * plan ("one type is free", freeType.js): the movie and TV tables answer
 * `screen_read_only`, and the books and games library answers a row-security
 * refusal. Both carry Postgres code 42501. An import or a pull refused by an
 * edge function carries `code: 'screen_read_only'` in its answer instead, and
 * counts too.
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {boolean}
 */
export function isReadOnlyRefusal(error) {
  if (!error) return false;
  if (error.code === 'screen_read_only') return true;
  if (error.code !== '42501') return false;
  const message = String(error.message || '');
  return message.includes('screen_read_only') || /row-level security policy for table "media_library"/.test(message);
}

/**
 * The sentence to show for a refused save, or null when there is none to
 * show. Only the movie and TV tables say why they refused (`screen_read_only`).
 * The books and games library refuses a missing item with the same
 * row-security error as a read-only plan, so that one is not announced: its
 * pages hide the controls and say why themselves.
 * @param {any} error
 * @returns {string|null}
 */
export function readOnlyRefusalMessage(error) {
  if (!error) return null;
  const named = error.code === 'screen_read_only'
    || (error.code === '42501' && String(error.message || '').includes('screen_read_only'));
  return named ? FREE_PLAN.readOnly.screen : null;
}

/**
 * Report a failed write through the platform-injected onActionFailed seam.
 * Never throws: analytics must not be the thing that breaks a failure path.
 *
 * Every write to a movie or show reports its failure here, so this is also
 * where a save refused because movies and TV are read-only on the person's
 * plan says so, on both apps (the shared notice toast). It covers every
 * control on the older screens, an old tab and the other app.
 *
 * @param {string} action one of FAILED_ACTIONS
 * @param {any} error the Supabase error, or null when the call returned no row
 * @param {{ tmdb_id?: number, media_type?: string, list_id?: string, fields?: string[],
 *   progress_action?: string, undone_action?: string, source?: string, kind?: FailureKind, notice?: boolean }} [context] ids and field
 *   *names* only, the same props the matching success event carries. `kind`
 *   overrides classification for failures that never reached the server.
 *   `notice: false` skips the read-only toast, for a caller that already
 *   shows that sentence beside the button (it is not sent to analytics).
 */
export function reportActionFailure(action, error, context = {}) {
  const { notice = true, ...rest } = context;
  try {
    const { kind, ...props } = rest;
    getConfig().onActionFailed?.({
      action,
      error_kind: kind || classifyFailure(error),
      ...errorIdentity(error),
      ...props,
    });
  } catch { /* analytics is best-effort */ }
  if (!notice) return;
  try {
    const message = readOnlyRefusalMessage(error);
    if (message) emit(NOTICE_EVENT, { message });
  } catch { /* the notice is best-effort too */ }
}

/**
 * Name a failed `history` write by what the user was doing, so a failed star
 * tap and a failed write-up are separable. `updates` is the patch (or the
 * rating/note options passed to logWatched).
 *
 * @param {Record<string, any>} updates
 * @param {{ logging?: boolean }} [opts] true for logWatched, which is marking
 *   the title watched when it carries neither a rating nor a note.
 * @returns {string}
 */
export function historyFailureAction(updates, { logging = false } = {}) {
  const has = (key) => updates && key in updates && updates[key] !== undefined;
  if (has('note')) {
    return updates.note == null && updates.rating == null && !logging
      ? FAILED_ACTIONS.REVIEW_CLEAR
      : FAILED_ACTIONS.REVIEW_SAVE;
  }
  if (has('rating') && updates.rating != null) return FAILED_ACTIONS.RATING_SET;
  return logging ? FAILED_ACTIONS.MARK_WATCHED : FAILED_ACTIONS.HISTORY_UPDATE;
}

/**
 * Report a failed library read through the onLoadFailed seam. Same payload
 * rules as reportActionFailure: code and kind, never the message.
 *
 * @param {string} resource one of FAILED_LOADS
 * @param {any} error
 */
export function reportLoadFailure(resource, error) {
  try {
    getConfig().onLoadFailed?.({
      resource,
      error_kind: classifyFailure(error),
      ...errorIdentity(error),
    });
  } catch { /* analytics is best-effort */ }
}

// ── Account delete lifecycle (reliability gate) ─────────────────────────────
// Three events bracket the delete flow: account_delete_started (before the
// request), account_deleted (the app fires on success), and
// account_delete_failed (the request failed). The first and last fire from
// deleteAccount.js through these helpers; the middle fires from the app's
// settings screen as it always has.

/**
 * Report the start of an account-delete attempt.
 */
export function reportDeleteAccountStarted() {
  try { getConfig().onDeleteAccountStarted?.(); } catch { /* analytics is best-effort */ }
}

/**
 * Report a failed account-delete attempt. `reason` is a short slug, never
 * the raw error message. `status` is the HTTP status when available.
 *
 * @param {'network' | 'http_error' | 'cors_or_fetch' | 'auth' | 'unknown'} reason
 * @param {number} [status]
 */
export function reportDeleteAccountFailed(reason, status) {
  try { getConfig().onDeleteAccountFailed?.({ reason, ...(status ? { status } : {}) }); } catch { /* analytics is best-effort */ }
}
